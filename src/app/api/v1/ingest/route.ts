import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import { collectionItems, syncImportLogs } from '@/db/schema';
import { verifyIngestAuth } from '@/lib/auth';
import { isGcsConfigured, processAndUploadDualThumbnails } from '@/lib/gcs';
import {
  downloadRemoteImageBuffer,
  fetchZeroAiWebMetadata,
} from '@/lib/og-parser';
import { upsertCollectionItem } from '@/lib/upsert-service';
import { inferUrlIdentity, sanitizeExternalUrl } from '@/lib/url-normalizer';

const UniversalIngestSchema = z.object({
  url: z.string().min(4),
  title: z.string().optional(),
  summary: z.string().optional(),
  category_slug: z.string().optional(),
  visibility: z.enum(['public', 'private']).optional(),
  tags: z.array(z.string()).max(20).optional(),
  note: z.string().optional(),
  ingest_source: z.string().max(32).optional(),
});

export async function POST(request: Request) {
  const auth = await verifyIngestAuth(request.headers);
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized ingest request' },
      { status: 401 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'DATABASE_URL is not configured' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON payload' },
      { status: 400 }
    );
  }

  const parsed = UniversalIngestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Validation failed',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const safeUrl = sanitizeExternalUrl(parsed.data.url);
  if (!safeUrl) {
    return NextResponse.json(
      { ok: false, error: '僅允許有效之 http:// 或 https:// 網址' },
      { status: 400 }
    );
  }

  const identity = inferUrlIdentity(safeUrl);

  // Tier 0 零 AI 保底：自動抓取 OpenGraph / oEmbed 標題、作者與預覽圖
  const og = await fetchZeroAiWebMetadata(safeUrl, identity.platform);
  const resolvedTitle = parsed.data.title?.trim() || og.title;
  const resolvedSummary =
    parsed.data.summary?.trim() || og.description || resolvedTitle;

  const hasImage = Boolean(og.imageUrl);
  const db = getDb();

  const upsertRes = await upsertCollectionItem({
    platform: identity.platform,
    externalId: identity.externalId,
    ingestSource:
      parsed.data.ingest_source ??
      (auth.source === 'admin_session' ? 'quick_url' : 'api_ingest'),
    contentArchetype: identity.contentArchetype,
    url: safeUrl,
    title: resolvedTitle,
    authorName: og.authorName || og.siteName,
    mediaType: hasImage ? 'IMAGE' : 'TEXT_ONLY',
    mediaCount: hasImage ? 1 : 0,
    collectedAt: new Date(),
    collectedSortKey: new Date().toISOString(),
    collectionPrecision: 'exact_observed',
    platformMetadata: og.siteName ? { site_name: og.siteName } : {},
    aiStatus: parsed.data.summary ? 'basic_done' : 'pending',
    thumbnailStatus: hasImage ? 'pending' : 'missing',
    categorySlug: parsed.data.category_slug,
    tags: parsed.data.tags,
    summary: resolvedSummary,
    visibility: parsed.data.visibility,
    status: 'inbox',
    note: parsed.data.note,
    content: {
      caption: og.description,
    },
  });

  // 若有 OG 縮圖且已設定 GCS，順手切雙尺寸存入私有儲存桶
  if (og.imageUrl && isGcsConfigured()) {
    const imgBuf = await downloadRemoteImageBuffer(og.imageUrl);
    if (imgBuf) {
      try {
        const uploaded = await processAndUploadDualThumbnails({
          platform: identity.platform,
          externalId: identity.externalId,
          fileBuffer: imgBuf,
          strictMaxDimension: false,
        });
        await db
          .update(collectionItems)
          .set({
            thumbnailStatus: 'done',
            previewGcsPath: uploaded.previewGcsPath,
            thumbnailGcsPath: uploaded.thumbnailGcsPath,
            thumbnailWidth: uploaded.width,
            thumbnailHeight: uploaded.height,
            thumbnailBytes: uploaded.bytes,
            thumbnailContentType: uploaded.contentType,
            thumbnailFetchedAt: new Date(),
          })
          .where(
            and(
              eq(collectionItems.platform, identity.platform),
              eq(collectionItems.externalId, identity.externalId)
            )
          );
      } catch {
        // 縮圖抓取失敗不影響網址主資料入庫
      }
    }
  }

  await db
    .insert(syncImportLogs)
    .values({
      endpoint: 'ingest',
      platform: identity.platform,
      ingestSource:
        parsed.data.ingest_source ??
        (auth.source === 'admin_session' ? 'quick_url' : 'api_ingest'),
      receivedCount: 1,
      upsertedCount: 1,
      status: 'success',
    })
    .catch(() => undefined);

  return NextResponse.json({
    ok: true,
    item_id: upsertRes.itemId,
    platform: identity.platform,
    external_id: identity.externalId,
    content_archetype: identity.contentArchetype,
    canonical_url: identity.canonicalUrl,
    title: resolvedTitle,
  });
}
