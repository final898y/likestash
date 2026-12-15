import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import { collectionItems, syncImportLogs } from '@/db/schema';
import {
  ImageValidationError,
  processAndUploadDualThumbnails,
} from '@/lib/gcs';
import { verifyMuseRequest } from '@/lib/muse-verify';
import { upsertCollectionItem } from '@/lib/upsert-service';

const ThumbnailMetadataSchema = z.object({
  platform: z.string().regex(/^[a-z0-9_-]+$/),
  media_id: z.string().min(1).max(128),
  category_slug: z.string().optional(),
  thumbnail_status: z
    .enum(['pending', 'done', 'missing', 'failed'])
    .optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  bytes: z.number().int().positive().optional(),
  content_type: z.string().optional(),
  is_representative_only: z
    .union([z.boolean(), z.number().int()])
    .optional()
    .transform((v) => (v === undefined ? false : Boolean(v))),
  fetched_at: z.number().int().optional(),
});

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Expected multipart/form-data payload' },
      { status: 400 }
    );
  }

  const metadataRaw = formData.get('metadata');
  const fileEntry = formData.get('file');

  if (typeof metadataRaw !== 'string') {
    return NextResponse.json(
      { ok: false, error: 'Missing metadata JSON string field' },
      { status: 400 }
    );
  }

  // Multipart 驗證（Spec §5）：預設驗 Bearer API Key；若附帶選填 HMAC 則簽署 timestamp + "." + metadataJsonString
  const verification = verifyMuseRequest(request.headers, metadataRaw);
  if (!verification.ok) {
    return NextResponse.json(
      { ok: false, error: verification.error },
      { status: verification.status }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'DATABASE_URL is not configured' },
      { status: 503 }
    );
  }

  if (!(fileEntry instanceof Blob)) {
    return NextResponse.json(
      { ok: false, error: 'Missing binary file field' },
      { status: 400 }
    );
  }

  let parsedMetaJson: unknown;
  try {
    parsedMetaJson = JSON.parse(metadataRaw);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid metadata JSON' },
      { status: 400 }
    );
  }

  const parsedMeta = ThumbnailMetadataSchema.safeParse(parsedMetaJson);
  if (!parsedMeta.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Metadata validation failed',
        details: parsedMeta.error.flatten(),
      },
      { status: 400 }
    );
  }

  const meta = parsedMeta.data;
  const db = getDb();

  try {
    const fileBuffer = Buffer.from(await fileEntry.arrayBuffer());
    const uploadResult = await processAndUploadDualThumbnails({
      platform: meta.platform,
      externalId: meta.media_id,
      fileBuffer,
      strictMaxDimension: true,
    });

    // 確保主表資料列已存在（若縮圖早於文字推送抵達，先建立最小占位列）
    const existing = await db.query.collectionItems.findFirst({
      where: and(
        eq(collectionItems.platform, meta.platform),
        eq(collectionItems.externalId, meta.media_id)
      ),
    });

    if (!existing) {
      await upsertCollectionItem({
        platform: meta.platform,
        externalId: meta.media_id,
        ingestSource: 'muse',
        url: '',
        mediaType: 'IMAGE',
        mediaCount: 1,
        categorySlug: meta.category_slug,
        isRepresentativeOnly: meta.is_representative_only,
      });
    }

    const fetchedAt = meta.fetched_at ? new Date(meta.fetched_at) : new Date();
    await db
      .update(collectionItems)
      .set({
        thumbnailStatus: 'done',
        previewGcsPath: uploadResult.previewGcsPath,
        thumbnailGcsPath: uploadResult.thumbnailGcsPath,
        thumbnailWidth: uploadResult.width,
        thumbnailHeight: uploadResult.height,
        thumbnailBytes: uploadResult.bytes,
        thumbnailContentType: uploadResult.contentType,
        isRepresentativeOnly: meta.is_representative_only,
        thumbnailFetchedAt: fetchedAt,
        thumbnailAttempts: sql`${collectionItems.thumbnailAttempts} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(collectionItems.platform, meta.platform),
          eq(collectionItems.externalId, meta.media_id)
        )
      );

    await db
      .insert(syncImportLogs)
      .values({
        endpoint: 'thumbnail',
        platform: meta.platform,
        ingestSource: 'muse',
        receivedCount: 1,
        upsertedCount: 1,
        status: 'success',
      })
      .catch(() => undefined);

    return NextResponse.json({
      ok: true,
      media_id: meta.media_id,
      thumbnail_pushed_at: Date.now(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Thumbnail upload failed';
    const isClientError = err instanceof ImageValidationError;

    await db
      .update(collectionItems)
      .set({
        thumbnailStatus: 'failed',
        thumbnailAttempts: sql`${collectionItems.thumbnailAttempts} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(collectionItems.platform, meta.platform),
          eq(collectionItems.externalId, meta.media_id)
        )
      )
      .catch(() => undefined);

    await db
      .insert(syncImportLogs)
      .values({
        endpoint: 'thumbnail',
        platform: meta.platform,
        ingestSource: 'muse',
        receivedCount: 1,
        upsertedCount: 0,
        status: 'failed',
        errorDetail: `${meta.media_id}: ${message}`,
      })
      .catch(() => undefined);

    return NextResponse.json(
      { ok: false, error: message },
      { status: isClientError ? 400 : 500 }
    );
  }
}
