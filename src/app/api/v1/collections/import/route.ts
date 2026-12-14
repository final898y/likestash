import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  syncImportLogs,
  type AiStatus,
  type CollectionPrecision,
  type ItemStatus,
  type ThumbnailStatus,
  type UnderstandingStatus,
  type VisibilityMode,
} from '@/db/schema';
import { verifyMuseRequest } from '@/lib/muse-verify';
import {
  normalizeStringArray,
  upsertCollectionItem,
} from '@/lib/upsert-service';

const FlexibleBool = z
  .union([z.boolean(), z.number().int()])
  .optional()
  .transform((val) => (val === undefined ? undefined : Boolean(val)));

function parseOptionalDate(val: unknown): Date | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return new Date(val);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      return new Date(Number(trimmed));
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

const MuseContentSchema = z
  .object({
    content_format: z.enum(['plain', 'markdown']).optional(),
    raw_text: z.string().optional(),
    root_text: z.string().optional(),
    caption: z.string().optional(),
    media_summary: z.string().optional(),
    transcript: z.string().optional(),
    transcript_truncated: FlexibleBool,
    location_name: z.string().optional(),
    on_screen_text: z.unknown().optional(),
    saved_collections: z.unknown().optional(),
    hashtags: z.unknown().optional(),
    mentions: z.unknown().optional(),
    extracted_urls: z.unknown().optional(),
    extracted_entities: z.unknown().optional(),
    extra_payload: z.record(z.unknown()).optional(),
  })
  .optional();

const MuseImportItemSchema = z.object({
  media_id: z.string().min(1).max(128),
  url: z.string().default(''),
  title: z.string().optional(),
  author_username: z.string().optional(),
  author_name: z.string().optional(),
  author_id: z.string().optional(),
  post_type: z.string().optional(),
  media_type: z.string().optional(),
  media_count: z.number().int().min(0).optional(),
  post_created_at: z.union([z.string(), z.number(), z.null()]).optional(),
  source_liked: FlexibleBool,
  source_saved: FlexibleBool,
  liked_month: z.string().nullable().optional(),
  saved_month: z.string().nullable().optional(),
  collected_sort_key: z.string().optional(),
  collected_at: z.union([z.string(), z.number(), z.null()]).optional(),
  collection_precision: z
    .enum(['exact_observed', 'month_estimated', 'sequence_estimated'])
    .optional(),
  category_name: z.string().optional(),
  category_slug: z.string().optional(),
  category_custom: FlexibleBool,
  tags: z.unknown().optional(),
  summary: z.string().optional(),
  visibility: z.enum(['public', 'private']).optional(),
  status: z.enum(['inbox', 'actionable', 'reference', 'archived']).optional(),
  is_read: FlexibleBool,
  is_starred: FlexibleBool,
  note: z.string().optional(),
  understanding_status: z
    .enum(['pending', 'completed', 'empty', 'failed', 'not_applicable'])
    .optional(),
  ai_status: z
    .enum(['pending', 'basic_done', 'enriched_done', 'failed'])
    .optional(),
  like_count: z.number().int().nullable().optional(),
  repost_count: z.number().int().nullable().optional(),
  quote_count: z.number().int().nullable().optional(),
  thread_parts: z.number().int().min(1).optional(),
  thread_checked: FlexibleBool,
  platform_metadata: z.record(z.unknown()).optional(),
  thumbnail_status: z
    .enum(['pending', 'done', 'missing', 'failed'])
    .optional(),
  is_representative_only: FlexibleBool,
  thumbnail_is_representative_only: FlexibleBool,
  retry_count: z.number().int().optional(), // D5: IG 內部媒體理解重試計數，選填兼容忽略
  force_rebuild_text: FlexibleBool,
  updated_at: z.number().int().optional(),
  content: MuseContentSchema,
});

const MuseImportBatchSchema = z.object({
  platform: z.string().regex(/^[a-z0-9_-]+$/),
  sync_batch_id: z.string().optional(),
  items: z.array(MuseImportItemSchema).min(1).max(250),
});

export async function POST(request: Request) {
  const rawBody = await request.text();
  const verification = verifyMuseRequest(request.headers, rawBody);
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

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON payload' },
      { status: 400 }
    );
  }

  const parsedBatch = MuseImportBatchSchema.safeParse(parsedJson);
  if (!parsedBatch.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Validation failed',
        details: parsedBatch.error.flatten(),
      },
      { status: 400 }
    );
  }

  const { platform, items } = parsedBatch.data;
  const db = getDb();

  // IG Adapter 層保底檢查（D2/D3：IG 恆有媒體 media_count >= 1）
  if (platform === 'instagram') {
    const invalidIg = items.find(
      (it) =>
        it.media_type === 'TEXT_ONLY' ||
        (it.media_count !== undefined && it.media_count < 1)
    );
    if (invalidIg) {
      return NextResponse.json(
        {
          ok: false,
          error: `Instagram item ${invalidIg.media_id} violates IG media_count >= 1 rule`,
        },
        { status: 400 }
      );
    }
  }

  const results: Array<{
    media_id: string;
    ok: boolean;
    pushed_item_updated_at?: number;
    needs_thumbnail_upload?: boolean;
    error?: string;
  }> = [];
  let upsertedCount = 0;
  const errors: string[] = [];

  for (const item of items) {
    try {
      const repOnly =
        item.is_representative_only ??
        item.thumbnail_is_representative_only ??
        false;

      const res = await upsertCollectionItem({
        platform,
        externalId: item.media_id,
        ingestSource: 'muse',
        url: item.url,
        title: item.title,
        authorUsername: item.author_username,
        authorName: item.author_name,
        authorExternalId: item.author_id,
        postType: item.post_type,
        mediaType: item.media_type,
        mediaCount:
          item.media_count ?? (platform === 'instagram' ? 1 : undefined),
        postCreatedAt: parseOptionalDate(item.post_created_at),
        sourceLiked: item.source_liked,
        sourceSaved: item.source_saved,
        likedMonth: item.liked_month ?? null,
        savedMonth: item.saved_month ?? null,
        collectionPrecision: item.collection_precision as
          | CollectionPrecision
          | undefined,
        collectedSortKey: item.collected_sort_key,
        collectedAt: parseOptionalDate(item.collected_at),
        likeCount: item.like_count ?? null,
        repostCount: item.repost_count ?? null,
        quoteCount: item.quote_count ?? null,
        threadParts: item.thread_parts,
        threadChecked: item.thread_checked,
        platformMetadata: item.platform_metadata,
        understandingStatus: item.understanding_status as
          | UnderstandingStatus
          | undefined,
        aiStatus: item.ai_status as AiStatus | undefined,
        thumbnailStatus: item.thumbnail_status as ThumbnailStatus | undefined,
        isRepresentativeOnly: repOnly,
        categorySlug: item.category_slug,
        categoryName: item.category_name,
        categoryCustom: item.category_custom,
        tags: normalizeStringArray(item.tags, 30),
        summary: item.summary,
        visibility: item.visibility as VisibilityMode | undefined,
        status: item.status as ItemStatus | undefined,
        isRead: item.is_read,
        isStarred: item.is_starred,
        note: item.note,
        upstreamUpdatedAt: item.updated_at ?? Date.now(),
        forceRebuildText: item.force_rebuild_text,
        content: item.content
          ? {
              contentFormat: item.content.content_format,
              rawText: item.content.raw_text,
              rootText: item.content.root_text,
              caption: item.content.caption,
              mediaSummary: item.content.media_summary,
              transcript: item.content.transcript,
              transcriptTruncated: item.content.transcript_truncated,
              locationName: item.content.location_name,
              onScreenText: normalizeStringArray(
                item.content.on_screen_text,
                50
              ),
              savedCollections: normalizeStringArray(
                item.content.saved_collections,
                30
              ),
              hashtags: normalizeStringArray(item.content.hashtags, 50),
              mentions: normalizeStringArray(item.content.mentions, 50),
              extractedUrls: normalizeStringArray(
                item.content.extracted_urls,
                20
              ),
              extractedEntities: normalizeStringArray(
                item.content.extracted_entities,
                20
              ),
              extraPayload: item.content.extra_payload,
            }
          : undefined,
      });

      upsertedCount++;
      results.push({
        media_id: res.externalId,
        ok: true,
        pushed_item_updated_at: res.pushedItemUpdatedAt,
        needs_thumbnail_upload: res.needsThumbnailUpload,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      errors.push(`${item.media_id}: ${message}`);
      results.push({
        media_id: item.media_id,
        ok: false,
        error: message,
      });
    }
  }

  const logStatus =
    upsertedCount === items.length
      ? 'success'
      : upsertedCount > 0
        ? 'partial'
        : 'failed';

  await db
    .insert(syncImportLogs)
    .values({
      endpoint: 'import',
      platform,
      ingestSource: 'muse',
      receivedCount: items.length,
      upsertedCount,
      status: logStatus,
      errorDetail: errors.length > 0 ? errors.join('\n').slice(0, 4000) : null,
    })
    .catch(() => undefined);

  return NextResponse.json({
    ok: errors.length === 0,
    received: items.length,
    upserted: upsertedCount,
    results,
  });
}
