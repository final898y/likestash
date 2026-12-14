import { createHash } from 'node:crypto';
import { Storage } from '@google-cloud/storage';
import sharp from 'sharp';

const MAX_UPLOAD_BYTES = Math.floor(2.5 * 1024 * 1024); // 2.5 MB
const MAX_PREVIEW_DIMENSION = 1600;
const THUMB_WIDTH = 480;
const ALLOWED_FORMATS = new Set(['webp', 'jpeg', 'png']);
const SAFE_KEY_REGEX = /^[A-Za-z0-9_-]{1,80}$/;

const SIGNED_URL_BUCKET_WINDOW_MS = 30 * 60 * 1000; // 30 分鐘時間窗對齊
const SIGNED_URL_TTL_MS = 60 * 60 * 1000; // 1 小時有效期限

let cachedStorage: Storage | null = null;

function getStorageClient(): Storage {
  if (!cachedStorage) {
    cachedStorage = new Storage();
  }
  return cachedStorage;
}

export function isGcsConfigured(): boolean {
  return Boolean(process.env.GCS_BUCKET_NAME?.trim());
}

/**
 * GCS 物件鍵安全正規化（Spec §4.2 步驟 0）：
 * 純英數短 ID（如 IG/Threads media_id）原樣保留；含斜線或特殊字元（如 GitHub owner/repo）轉 SHA-256 短雜湊。
 */
export function toSafeGcsKey(externalId: string): string {
  if (SAFE_KEY_REGEX.test(externalId)) {
    return externalId;
  }
  return createHash('sha256').update(externalId).digest('hex').slice(0, 24);
}

export interface DualThumbnailUploadResult {
  previewGcsPath: string;
  thumbnailGcsPath: string;
  width: number;
  height: number;
  bytes: number;
  contentType: 'image/webp';
}

export class ImageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageValidationError';
  }
}

/**
 * 校驗二進位檔頭、切出雙尺寸 WebP（≤1600px preview + 480w thumb）並上傳至私有 GCS Bucket
 */
export async function processAndUploadDualThumbnails(params: {
  platform: string;
  externalId: string;
  fileBuffer: Buffer;
  strictMaxDimension?: boolean;
}): Promise<DualThumbnailUploadResult> {
  const {
    platform,
    externalId,
    fileBuffer,
    strictMaxDimension = true,
  } = params;

  if (fileBuffer.byteLength === 0) {
    throw new ImageValidationError('上傳的圖檔內容為空');
  }
  if (fileBuffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new ImageValidationError(
      `圖檔大小 (${fileBuffer.byteLength} bytes) 超過 2.5 MB 上限`
    );
  }

  const bucketName = process.env.GCS_BUCKET_NAME?.trim();
  if (!bucketName) {
    throw new Error('GCS_BUCKET_NAME 環境變數尚未設定');
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(fileBuffer).metadata();
  } catch {
    throw new ImageValidationError('無法解析圖檔二進位檔頭');
  }

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new ImageValidationError(
      `不支援的圖檔格式：${metadata.format ?? 'unknown'}（僅允許 webp、jpeg、png）`
    );
  }
  if (!metadata.width || !metadata.height) {
    throw new ImageValidationError('無法讀取圖檔實際寬高');
  }

  const longestSide = Math.max(metadata.width, metadata.height);
  if (strictMaxDimension && longestSide > MAX_PREVIEW_DIMENSION) {
    throw new ImageValidationError(
      `圖檔長邊 (${longestSide}px) 超過 ${MAX_PREVIEW_DIMENSION}px 規格上限`
    );
  }

  // 1. 產生 ≤1600px WebP 預覽大圖
  const previewPipeline = sharp(fileBuffer).rotate();
  if (!strictMaxDimension && longestSide > MAX_PREVIEW_DIMENSION) {
    previewPipeline.resize({
      width: MAX_PREVIEW_DIMENSION,
      height: MAX_PREVIEW_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }
  const { data: previewBuffer, info: previewInfo } = await previewPipeline
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  // 2. 產生 480w 輕量列表小縮圖（約 35–60 KB）
  const thumbBuffer = await sharp(fileBuffer)
    .rotate()
    .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const safePlatform = platform.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const safeKey = toSafeGcsKey(externalId);
  const previewGcsPath = `previews/${safePlatform}/${safeKey}.webp`;
  const thumbnailGcsPath = `thumbs/${safePlatform}/${safeKey}_480w.webp`;

  const bucket = getStorageClient().bucket(bucketName);
  await Promise.all([
    bucket.file(previewGcsPath).save(previewBuffer, {
      resumable: false,
      contentType: 'image/webp',
      metadata: {
        cacheControl: 'private, max-age=3600',
      },
    }),
    bucket.file(thumbnailGcsPath).save(thumbBuffer, {
      resumable: false,
      contentType: 'image/webp',
      metadata: {
        cacheControl: 'private, max-age=3600',
      },
    }),
  ]);

  return {
    previewGcsPath,
    thumbnailGcsPath,
    width: previewInfo.width,
    height: previewInfo.height,
    bytes: fileBuffer.byteLength,
    contentType: 'image/webp',
  };
}

/**
 * 簽發 30 分鐘時間窗對齊之 GCS V4 Signed URL（僅供已驗證管理員呼叫！）
 * 在同一個 30 分鐘區間內重整頁面會得到完全一致的 URL，直接命中瀏覽器本地快取。
 */
export async function signPrivateGcsUrl(
  gcsPath: string | null | undefined,
  nowMs: number = Date.now()
): Promise<string | null> {
  if (!gcsPath) return null;
  const bucketName = process.env.GCS_BUCKET_NAME?.trim();
  if (!bucketName) return null;

  try {
    const bucketStartMs =
      Math.floor(nowMs / SIGNED_URL_BUCKET_WINDOW_MS) *
      SIGNED_URL_BUCKET_WINDOW_MS;
    const expiresMs = bucketStartMs + SIGNED_URL_TTL_MS;

    const [signedUrl] = await getStorageClient()
      .bucket(bucketName)
      .file(gcsPath)
      .getSignedUrl({
        version: 'v4',
        action: 'read',
        accessibleAt: new Date(bucketStartMs),
        expires: expiresMs,
      });

    return signedUrl;
  } catch {
    return null;
  }
}

export async function batchSignPrivateGcsUrls(
  paths: Array<string | null | undefined>,
  nowMs: number = Date.now()
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p)))
  );
  const resultMap = new Map<string, string>();
  if (uniquePaths.length === 0 || !isGcsConfigured()) {
    return resultMap;
  }

  await Promise.all(
    uniquePaths.map(async (path) => {
      const signed = await signPrivateGcsUrl(path, nowMs);
      if (signed) {
        resultMap.set(path, signed);
      }
    })
  );

  return resultMap;
}
