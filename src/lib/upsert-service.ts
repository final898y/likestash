import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  categories,
  collectionItemContents,
  collectionItems,
  collectionItemTags,
  DEFAULT_CATEGORIES,
  tags,
  type AiStatus,
  type CollectionPrecision,
  type ContentArchetype,
  type ContentFormat,
  type ItemStatus,
  type PlatformMetadata,
  type TagOrigin,
  type ThumbnailStatus,
  type UnderstandingStatus,
  type VisibilityMode,
} from '@/db/schema';
import {
  extractDomain,
  mapPlatformToArchetype,
  normalizeCanonicalUrl,
  sanitizeExternalUrl,
} from './url-normalizer';

export interface NormalizedContentInput {
  contentFormat?: ContentFormat;
  rawText?: string;
  rootText?: string;
  caption?: string;
  mediaSummary?: string;
  transcript?: string;
  transcriptTruncated?: boolean;
  locationName?: string;
  onScreenText?: string[];
  savedCollections?: string[];
  hashtags?: string[];
  mentions?: string[];
  extractedUrls?: string[];
  extractedEntities?: string[];
  extraPayload?: Record<string, unknown>;
}

export interface NormalizedUpsertItemInput {
  platform: string;
  externalId: string;
  ingestSource?: string;
  contentArchetype?: ContentArchetype;
  url: string;
  title?: string;
  authorUsername?: string;
  authorName?: string;
  authorExternalId?: string;
  postType?: string;
  mediaType?: string;
  mediaCount?: number;
  postCreatedAt?: Date | null;
  sourceLiked?: boolean;
  sourceSaved?: boolean;
  likedMonth?: string | null;
  savedMonth?: string | null;
  collectionPrecision?: CollectionPrecision;
  collectedSortKey?: string;
  collectedAt?: Date | null;
  likeCount?: number | null;
  repostCount?: number | null;
  quoteCount?: number | null;
  threadParts?: number;
  threadChecked?: boolean;
  platformMetadata?: PlatformMetadata;
  understandingStatus?: UnderstandingStatus;
  aiStatus?: AiStatus;
  thumbnailStatus?: ThumbnailStatus;
  isRepresentativeOnly?: boolean;
  categorySlug?: string;
  categoryName?: string;
  categoryCustom?: boolean;
  tags?: string[];
  summary?: string;
  visibility?: VisibilityMode;
  status?: ItemStatus;
  isRead?: boolean;
  isStarred?: boolean;
  note?: string;
  upstreamUpdatedAt?: number | null;
  forceRebuildText?: boolean;
  content?: NormalizedContentInput;
}

export interface UpsertSingleItemResult {
  itemId: number;
  externalId: string;
  pushedItemUpdatedAt: number;
  needsThumbnailUpload: boolean;
}

const PRECISION_RANK: Record<CollectionPrecision, number> = {
  sequence_estimated: 1,
  month_estimated: 1,
  exact_observed: 2,
};

function mergePrecision(
  existing: CollectionPrecision,
  incoming: CollectionPrecision
): CollectionPrecision {
  return PRECISION_RANK[incoming] >= PRECISION_RANK[existing]
    ? incoming
    : existing;
}

export function buildPublicSearchText(parts: {
  title: string;
  authorUsername: string;
  authorName: string;
  domain: string;
  categoryName: string;
  tagNames: string[];
  summary: string;
}): string {
  return [
    parts.title,
    parts.authorUsername,
    parts.authorName,
    parts.domain,
    parts.categoryName,
    ...parts.tagNames,
    parts.summary,
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export function buildPrivateSearchText(parts: {
  publicSearchText: string;
  rawText: string;
  rootText: string;
  caption: string;
  mediaSummary: string;
  transcript: string;
  locationName: string;
  onScreenText: string[];
  extractedEntities: string[];
  userNote: string;
}): string {
  return [
    parts.publicSearchText,
    parts.rawText,
    parts.rootText,
    parts.caption,
    parts.mediaSummary,
    parts.transcript,
    parts.locationName,
    ...parts.onScreenText,
    ...parts.extractedEntities,
    parts.userNote,
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * 兼容 N1：將 string[]、JSON 字串 '[]' 或空字串 '' 統一正規化為乾淨的 string[]
 */
export function normalizeStringArray(input: unknown, maxItems = 50): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input
      .map((item) => (typeof item === 'string' ? item.trim() : String(item)))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return normalizeStringArray(parsed, maxItems);
        }
      } catch {
        // fallback as single string
      }
    }
    return [trimmed];
  }
  return [];
}

/**
 * 確保八大標準分類已存在，並以 category_slug 唯一對映（若為新自訂分類則自動新增）
 */
async function resolveCategoryBySlug(params: {
  slug?: string;
  name?: string;
}): Promise<{ id: number; name: string; isPublic: boolean }> {
  const db = getDb();
  const targetSlug = (params.slug?.trim() || 'life-entertainment').toLowerCase();

  const existing = await db.query.categories.findFirst({
    where: eq(categories.slug, targetSlug),
  });
  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      isPublic: existing.isPublic,
    };
  }

  // 若資料庫尚未初始化八大分類，先冪等補齊標準 Seed
  for (const seed of DEFAULT_CATEGORIES) {
    await db
      .insert(categories)
      .values({
        slug: seed.slug,
        name: seed.name,
        color: seed.color,
        description: seed.description,
        isPublic: seed.isPublic,
        sortOrder: seed.sortOrder,
      })
      .onConflictDoNothing({ target: categories.slug });
  }

  const afterSeed = await db.query.categories.findFirst({
    where: eq(categories.slug, targetSlug),
  });
  if (afterSeed) {
    return {
      id: afterSeed.id,
      name: afterSeed.name,
      isPublic: afterSeed.isPublic,
    };
  }

  // 動態新增上游自訂分類（如 Threads custom-*）
  const fallbackName = params.name?.trim() || targetSlug;
  const [inserted] = await db
    .insert(categories)
    .values({
      slug: targetSlug,
      name: fallbackName,
      color: '#78716c',
      isPublic: true,
      sortOrder: 100,
    })
    .onConflictDoUpdate({
      target: categories.slug,
      set: { name: fallbackName },
    })
    .returning();

  return {
    id: inserted!.id,
    name: inserted!.name,
    isPublic: inserted!.isPublic,
  };
}

async function syncItemTags(
  itemId: number,
  tagEntries: Array<{ name: string; origin: TagOrigin }>
): Promise<string[]> {
  const db = getDb();
  const deduped = new Map<string, TagOrigin>();

  for (const entry of tagEntries) {
    const clean = entry.name.trim().slice(0, 64);
    if (!clean) continue;
    if (!deduped.has(clean)) {
      deduped.set(clean, entry.origin);
    }
  }

  const tagNames = Array.from(deduped.keys());
  await db
    .delete(collectionItemTags)
    .where(eq(collectionItemTags.itemId, itemId));

  if (tagNames.length === 0) {
    return [];
  }

  for (const [name, origin] of deduped.entries()) {
    await db
      .insert(tags)
      .values({ name, origin })
      .onConflictDoNothing({ target: tags.name });
  }

  const tagRows = await db
    .select()
    .from(tags)
    .where(inArray(tags.name, tagNames));

  if (tagRows.length > 0) {
    await db
      .insert(collectionItemTags)
      .values(tagRows.map((t) => ({ itemId, tagId: t.id })))
      .onConflictDoNothing();
  }

  return tagRows.map((t) => t.name);
}

/**
 * 統一冪等 Upsert 核心服務（強制執行 AGENTS.md 五大資料保護不變量）
 */
export async function upsertCollectionItem(
  input: NormalizedUpsertItemInput
): Promise<UpsertSingleItemResult> {
  const db = getDb();
  const platform = input.platform.trim().toLowerCase();
  const externalId = input.externalId.trim();
  const safeUrl = sanitizeExternalUrl(input.url) ?? '';
  const canonicalUrl = safeUrl ? normalizeCanonicalUrl(safeUrl) : '';
  const domain = safeUrl ? extractDomain(safeUrl) : '';
  const archetype =
    input.contentArchetype ?? mapPlatformToArchetype(platform, input.postType);

  // 媒體語意正規化：確保 100% 符合 chk_media_semantics 約束
  let mediaType = (input.mediaType ?? '').trim();
  let mediaCount = input.mediaCount ?? (platform === 'instagram' ? 1 : 0);
  if (mediaType === 'TEXT_ONLY') {
    mediaCount = 0;
  } else if (mediaCount <= 0) {
    if (platform === 'instagram') {
      mediaCount = 1;
    } else {
      mediaType = 'TEXT_ONLY';
      mediaCount = 0;
    }
  }

  const existingItem = await db.query.collectionItems.findFirst({
    where: and(
      eq(collectionItems.platform, platform),
      eq(collectionItems.externalId, externalId)
    ),
  });

  const existingContent = existingItem
    ? await db.query.collectionItemContents.findFirst({
        where: eq(collectionItemContents.itemId, existingItem.id),
      })
    : undefined;

  // 不變量 5：跨庫分類唯一以 category_slug 對映
  const resolvedCategory = await resolveCategoryBySlug({
    slug: input.categorySlug,
    name: input.categoryName,
  });

  // 不變量 1：is_user_locked 人工鎖定防覆蓋保護
  const isLocked = existingItem?.isUserLocked ?? false;
  const nextIsLocked = isLocked || Boolean(input.categoryCustom);

  let finalCategoryId = resolvedCategory.id;
  let finalCategoryName = resolvedCategory.name;
  if (isLocked && existingItem?.categoryId) {
    finalCategoryId = existingItem.categoryId;
    const lockedCat = await db.query.categories.findFirst({
      where: eq(categories.id, existingItem.categoryId),
    });
    if (lockedCat) {
      finalCategoryName = lockedCat.name;
    }
  }

  const defaultVisibility: VisibilityMode = resolvedCategory.isPublic
    ? 'public'
    : 'private';
  const finalVisibility: VisibilityMode = isLocked && existingItem
    ? existingItem.visibility
    : (input.visibility ?? existingItem?.visibility ?? defaultVisibility);

  const finalStatus: ItemStatus = isLocked && existingItem
    ? existingItem.status
    : (input.status ?? existingItem?.status ?? 'inbox');
  const finalIsRead = isLocked && existingItem
    ? existingItem.isRead
    : (input.isRead ?? existingItem?.isRead ?? false);
  const finalIsStarred = isLocked && existingItem
    ? existingItem.isStarred
    : (input.isStarred ?? existingItem?.isStarred ?? false);
  const finalUserNote = isLocked && existingItem
    ? existingItem.userNote
    : (input.note ?? existingItem?.userNote ?? '');

  const finalTitle =
    isLocked && existingItem?.title
      ? existingItem.title
      : (input.title?.trim() ?? existingItem?.title ?? '');
  const finalSummary =
    isLocked && existingItem?.summary
      ? existingItem.summary
      : (input.summary?.trim() ?? existingItem?.summary ?? '');

  // 不變量 3：雙來源與時間精度單向升級不降級
  const finalSourceLiked =
    (existingItem?.sourceLiked ?? false) || (input.sourceLiked ?? true);
  const finalSourceSaved =
    (existingItem?.sourceSaved ?? false) || (input.sourceSaved ?? false);
  const finalLikedMonth =
    existingItem?.likedMonth || input.likedMonth || null;
  const finalSavedMonth =
    existingItem?.savedMonth || input.savedMonth || null;
  const incomingPrecision: CollectionPrecision =
    input.collectionPrecision ?? 'exact_observed';
  const finalPrecision: CollectionPrecision = existingItem
    ? mergePrecision(existingItem.collectionPrecision, incomingPrecision)
    : incomingPrecision;

  // 不變量 4：文字匯入與縮圖狀態脫鉤保護（絕不清空既有 GCS 縮圖路徑）
  const hasExistingGcsImage = Boolean(existingItem?.previewGcsPath);
  const incomingThumbStatus: ThumbnailStatus =
    input.thumbnailStatus ??
    (mediaType === 'TEXT_ONLY' ? 'missing' : 'pending');

  let finalThumbnailStatus: ThumbnailStatus;
  let needsThumbnailUpload = false;

  if (hasExistingGcsImage) {
    finalThumbnailStatus = 'done';
    needsThumbnailUpload = false;
  } else if (incomingThumbStatus === 'done') {
    // Muse 端已抓好縮圖，但網站 GCS 尚未收到圖檔 → 暫維持 pending 並通知 Muse 緊接著上傳圖檔
    finalThumbnailStatus = 'pending';
    needsThumbnailUpload = true;
  } else if (incomingThumbStatus === 'missing') {
    finalThumbnailStatus = 'missing';
    needsThumbnailUpload = false;
  } else {
    finalThumbnailStatus = incomingThumbStatus;
    needsThumbnailUpload = incomingThumbStatus === 'pending';
  }

  // 不變量 2：冷表 raw_text 合併串文／離線正文只增不減
  const incomingContent = input.content ?? {};
  const incomingRawText = (incomingContent.rawText ?? '').slice(0, 100_000);
  const existingRawText = existingContent?.rawText ?? '';
  const finalRawText =
    !input.forceRebuildText && incomingRawText.length < existingRawText.length
      ? existingRawText
      : incomingRawText;

  const finalRootText = (
    incomingContent.rootText ??
    existingContent?.rootText ??
    ''
  ).slice(0, 20_000);
  const finalCaption = (
    incomingContent.caption ??
    existingContent?.caption ??
    ''
  ).slice(0, 20_000);
  const finalMediaSummary = (
    incomingContent.mediaSummary ??
    existingContent?.mediaSummary ??
    ''
  ).slice(0, 6_000);
  const finalTranscript = (
    incomingContent.transcript ??
    existingContent?.transcript ??
    ''
  ).slice(0, 30_000);
  const finalLocationName = (
    incomingContent.locationName ??
    existingContent?.locationName ??
    ''
  ).slice(0, 255);
  const finalOnScreenText =
    incomingContent.onScreenText ?? existingContent?.onScreenText ?? [];
  const finalSavedCollections =
    incomingContent.savedCollections ?? existingContent?.savedCollections ?? [];
  const finalHashtags =
    incomingContent.hashtags ?? existingContent?.hashtags ?? [];
  const finalMentions =
    incomingContent.mentions ?? existingContent?.mentions ?? [];
  const finalExtractedUrls =
    incomingContent.extractedUrls ?? existingContent?.extractedUrls ?? [];
  const finalExtractedEntities =
    incomingContent.extractedEntities ??
    existingContent?.extractedEntities ??
    [];
  const finalContentFormat: ContentFormat =
    incomingContent.contentFormat ?? existingContent?.contentFormat ?? 'plain';
  const finalExtraPayload = {
    ...(existingContent?.extraPayload ?? {}),
    ...(incomingContent.extraPayload ?? {}),
  };

  // 先計算標籤清單（若已鎖定則保留既有標籤）
  let existingTagNames: string[] = [];
  if (existingItem && isLocked) {
    const existingTagRows = await db
      .select({ name: tags.name })
      .from(collectionItemTags)
      .innerJoin(tags, eq(collectionItemTags.tagId, tags.id))
      .where(eq(collectionItemTags.itemId, existingItem.id));
    existingTagNames = existingTagRows.map((r) => r.name);
  }

  const incomingTagEntries: Array<{ name: string; origin: TagOrigin }> = [
    ...(input.tags ?? []).map((name) => ({ name, origin: 'ai' as const })),
    ...finalSavedCollections.map((name) => ({
      name,
      origin: 'source_collection' as const,
    })),
  ];

  const effectiveTagNamesForSearch =
    isLocked && existingItem
      ? existingTagNames
      : Array.from(
          new Set(
            incomingTagEntries.map((t) => t.name.trim()).filter(Boolean)
          )
        );

  const publicSearchText = buildPublicSearchText({
    title: finalTitle,
    authorUsername:
      input.authorUsername?.trim() ?? existingItem?.authorUsername ?? '',
    authorName: input.authorName?.trim() ?? existingItem?.authorName ?? '',
    domain: domain || existingItem?.domain || '',
    categoryName: finalCategoryName,
    tagNames: effectiveTagNamesForSearch,
    summary: finalSummary,
  });

  const privateSearchText = buildPrivateSearchText({
    publicSearchText,
    rawText: finalRawText,
    rootText: finalRootText,
    caption: finalCaption,
    mediaSummary: finalMediaSummary,
    transcript: finalTranscript,
    locationName: finalLocationName,
    onScreenText: finalOnScreenText,
    extractedEntities: finalExtractedEntities,
    userNote: finalUserNote,
  });

  const now = new Date();
  const pushedWatermark = input.upstreamUpdatedAt ?? Date.now();

  const itemValues = {
    platform,
    externalId,
    ingestSource: input.ingestSource ?? existingItem?.ingestSource ?? 'muse',
    contentArchetype: archetype,
    url: safeUrl || existingItem?.url || '',
    canonicalUrl: canonicalUrl || existingItem?.canonicalUrl || '',
    domain: domain || existingItem?.domain || '',
    title: finalTitle,
    authorUsername:
      input.authorUsername?.trim() ?? existingItem?.authorUsername ?? '',
    authorName: input.authorName?.trim() ?? existingItem?.authorName ?? '',
    authorExternalId:
      input.authorExternalId?.trim() ?? existingItem?.authorExternalId ?? '',
    postType: input.postType?.trim() ?? existingItem?.postType ?? '',
    mediaType,
    mediaCount,
    postCreatedAt: input.postCreatedAt ?? existingItem?.postCreatedAt ?? null,
    sourceLiked: finalSourceLiked,
    sourceSaved: finalSourceSaved,
    likedMonth: finalLikedMonth,
    savedMonth: finalSavedMonth,
    collectionPrecision: finalPrecision,
    collectedSortKey:
      input.collectedSortKey?.trim() ||
      existingItem?.collectedSortKey ||
      now.toISOString(),
    collectedAt: input.collectedAt ?? existingItem?.collectedAt ?? null,
    likeCount: input.likeCount ?? existingItem?.likeCount ?? null,
    repostCount: input.repostCount ?? existingItem?.repostCount ?? null,
    quoteCount: input.quoteCount ?? existingItem?.quoteCount ?? null,
    threadParts: Math.max(
      input.threadParts ?? 1,
      existingItem?.threadParts ?? 1
    ),
    threadChecked:
      (input.threadChecked ?? false) || (existingItem?.threadChecked ?? false),
    platformMetadata: {
      ...(existingItem?.platformMetadata ?? {}),
      ...(input.platformMetadata ?? {}),
    },
    understandingStatus:
      input.understandingStatus ??
      existingItem?.understandingStatus ??
      'not_applicable',
    aiStatus: input.aiStatus ?? existingItem?.aiStatus ?? 'pending',
    thumbnailStatus: finalThumbnailStatus,
    isRepresentativeOnly:
      input.isRepresentativeOnly ??
      existingItem?.isRepresentativeOnly ??
      false,
    categoryId: finalCategoryId,
    summary: finalSummary,
    visibility: finalVisibility,
    status: finalStatus,
    isRead: finalIsRead,
    isStarred: finalIsStarred,
    userNote: finalUserNote,
    isUserLocked: nextIsLocked,
    publicSearchText,
    privateSearchText,
    upstreamUpdatedAt: pushedWatermark,
    updatedAt: now,
  };

  let itemId: number;
  if (existingItem) {
    const [updated] = await db
      .update(collectionItems)
      .set(itemValues)
      .where(eq(collectionItems.id, existingItem.id))
      .returning({ id: collectionItems.id });
    itemId = updated!.id;
  } else {
    const [inserted] = await db
      .insert(collectionItems)
      .values(itemValues)
      .returning({ id: collectionItems.id });
    itemId = inserted!.id;
  }

  // Upsert 1:1 冷資料表
  await db
    .insert(collectionItemContents)
    .values({
      itemId,
      contentFormat: finalContentFormat,
      rawText: finalRawText,
      rootText: finalRootText,
      caption: finalCaption,
      mediaSummary: finalMediaSummary,
      transcript: finalTranscript,
      transcriptTruncated:
        incomingContent.transcriptTruncated ??
        existingContent?.transcriptTruncated ??
        false,
      locationName: finalLocationName,
      onScreenText: finalOnScreenText,
      savedCollections: finalSavedCollections,
      hashtags: finalHashtags,
      mentions: finalMentions,
      extractedUrls: finalExtractedUrls,
      extractedEntities: finalExtractedEntities,
      extraPayload: finalExtraPayload,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: collectionItemContents.itemId,
      set: {
        contentFormat: finalContentFormat,
        rawText: finalRawText,
        rootText: finalRootText,
        caption: finalCaption,
        mediaSummary: finalMediaSummary,
        transcript: finalTranscript,
        transcriptTruncated:
          incomingContent.transcriptTruncated ??
          existingContent?.transcriptTruncated ??
          false,
        locationName: finalLocationName,
        onScreenText: finalOnScreenText,
        savedCollections: finalSavedCollections,
        hashtags: finalHashtags,
        mentions: finalMentions,
        extractedUrls: finalExtractedUrls,
        extractedEntities: finalExtractedEntities,
        extraPayload: finalExtraPayload,
        updatedAt: now,
      },
    });

  // 若未鎖定才更新標籤關聯
  if (!isLocked) {
    await syncItemTags(itemId, incomingTagEntries);
  }

  return {
    itemId,
    externalId,
    pushedItemUpdatedAt: pushedWatermark,
    needsThumbnailUpload,
  };
}
