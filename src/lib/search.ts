import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, isDatabaseConfigured } from '@/db';
import {
  appSettings,
  categories,
  collectionItems,
  collectionItemTags,
  DEFAULT_CATEGORIES,
  tags,
  type AiStatus,
  type ContentArchetype,
  type ItemStatus,
  type PlatformMetadata,
  type ThumbnailStatus,
  type VisibilityMode,
} from '@/db/schema';
import { batchSignPrivateGcsUrls } from './gcs';
import { sanitizeExternalUrl } from './url-normalizer';

export interface CategorySummaryDto {
  id: number;
  slug: string;
  name: string;
  color: string;
  description: string;
  isPublic: boolean;
  count: number;
}

export interface TagSummaryDto {
  name: string;
  count: number;
}

/**
 * 公開展示模式 DTO：嚴禁包含原圖網址、冷表長文、個人筆記或私密狀態欄位
 */
export interface PublicCollectionItemDto {
  mode: 'public';
  id: number;
  platform: string;
  contentArchetype: ContentArchetype;
  url: string | null;
  domain: string;
  title: string;
  authorUsername: string;
  authorName: string;
  postType: string;
  mediaType: string;
  mediaCount: number;
  threadParts: number;
  postCreatedAt: string | null;
  collectedAt: string | null;
  categorySlug: string;
  categoryName: string;
  categoryColor: string;
  summary: string;
  tags: string[];
  thumbnailStatus: ThumbnailStatus;
  thumbnailWidth: number | null;
  thumbnailHeight: number | null;
  isRepresentativeOnly: boolean;
  thumbnailUrl: null;
  platformBadges: {
    durationSec?: number;
    readingTimeMin?: number;
    stars?: number;
    language?: string;
  };
}

/**
 * 管理員私人完整模式 DTO：包含 GCS V4 簽署縮圖、可見度、行動狀態與個人筆記
 */
export interface AdminCollectionItemDto
  extends Omit<PublicCollectionItemDto, 'mode' | 'thumbnailUrl'> {
  mode: 'admin';
  externalId: string;
  ingestSource: string;
  visibility: VisibilityMode;
  status: ItemStatus;
  aiStatus: AiStatus;
  isRead: boolean;
  isStarred: boolean;
  isUserLocked: boolean;
  userNote: string;
  thumbnailUrl: string | null;
}

export type CollectionItemDto =
  | PublicCollectionItemDto
  | AdminCollectionItemDto;

export type ArchetypeFilter = ContentArchetype | 'bookmark' | 'all';

export interface CollectionFeedFilters {
  q?: string;
  platform?: string;
  archetype?: ArchetypeFilter;
  categorySlug?: string;
  tag?: string;
  status?: ItemStatus | 'all';
  visibility?: VisibilityMode | 'all';
  starredOnly?: boolean;
  sortBy?: 'collected' | 'posted';
  viewMode?: 'wall' | 'list';
  page?: number;
  pageSize?: number;
}

export interface CollectionFeedResult {
  dbReady: boolean;
  isAdmin: boolean;
  items: CollectionItemDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  categories: CategorySummaryDto[];
  topTags: TagSummaryDto[];
  platforms: Array<{ platform: string; count: number }>;
  dailyReviewItems: AdminCollectionItemDto[];
}

function extractSafeBadges(
  meta: PlatformMetadata | null | undefined
): PublicCollectionItemDto['platformBadges'] {
  if (!meta) return {};
  return {
    durationSec:
      typeof meta.duration_sec === 'number' ? meta.duration_sec : undefined,
    readingTimeMin:
      typeof meta.reading_time_min === 'number'
        ? meta.reading_time_min
        : undefined,
    stars: typeof meta.stars === 'number' ? meta.stars : undefined,
    language: typeof meta.language === 'string' ? meta.language : undefined,
  };
}

/**
 * 建立多關鍵詞交集搜尋條件（搭配 pg_trgm GIN 索引加速 ILIKE '%keyword%'）
 * 公開模式強制只查 public_search_text；管理員模式查 private_search_text。
 */
export function buildKeywordConditions(
  rawQuery: string | undefined,
  isAdmin: boolean
): SQL[] {
  if (!rawQuery) return [];
  const tokens = rawQuery
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);

  if (tokens.length === 0) return [];
  const targetColumn = isAdmin
    ? collectionItems.privateSearchText
    : collectionItems.publicSearchText;

  return tokens.map((token) => {
    const escaped = token.replace(/[%_\\]/g, '\\$&');
    return ilike(targetColumn, `%${escaped}%`);
  });
}

/**
 * 伺服器端公開／私人雙軌硬隔離查詢（AGENTS.md 紅線 #2：公開模式嚴禁 JOIN 冷表、嚴禁簽發 GCS URL、強制過濾 visibility）
 */
export async function queryCollectionFeed(
  filters: CollectionFeedFilters,
  isAdmin: boolean
): Promise<CollectionFeedResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(60, Math.max(12, filters.pageSize ?? 24));

  if (!isDatabaseConfigured()) {
    return {
      dbReady: false,
      isAdmin,
      items: [],
      totalCount: 0,
      page,
      pageSize,
      categories: DEFAULT_CATEGORIES.map((c, idx) => ({
        id: idx + 1,
        slug: c.slug,
        name: c.name,
        color: c.color,
        description: c.description,
        isPublic: c.isPublic,
        count: 0,
      })),
      topTags: [],
      platforms: [],
      dailyReviewItems: [],
    };
  }

  const db = getDb();

  // 基礎公開／私人硬隔離條件
  const baseVisibilityConditions: SQL[] = [];
  if (!isAdmin) {
    baseVisibilityConditions.push(eq(collectionItems.visibility, 'public'));
    baseVisibilityConditions.push(eq(categories.isPublic, true));
    baseVisibilityConditions.push(ne(collectionItems.status, 'archived'));
  }

  // 使用者篩選條件
  const filterConditions: SQL[] = [...baseVisibilityConditions];

  if (filters.platform && filters.platform !== 'all') {
    filterConditions.push(
      eq(collectionItems.platform, filters.platform.toLowerCase())
    );
  }
  if (filters.archetype && filters.archetype !== 'all') {
    if (filters.archetype === 'bookmark') {
      filterConditions.push(
        inArray(collectionItems.contentArchetype, ['article', 'video', 'repo'])
      );
    } else {
      filterConditions.push(
        eq(collectionItems.contentArchetype, filters.archetype)
      );
    }
  }
  if (filters.categorySlug && filters.categorySlug !== 'all') {
    filterConditions.push(eq(categories.slug, filters.categorySlug));
  }

  if (isAdmin) {
    if (filters.status && filters.status !== 'all') {
      filterConditions.push(eq(collectionItems.status, filters.status));
    } else if (!filters.status) {
      // 管理員預設不混入已封存項目，除非切換至 archived 或 all
      filterConditions.push(ne(collectionItems.status, 'archived'));
    }
    if (filters.visibility && filters.visibility !== 'all') {
      filterConditions.push(eq(collectionItems.visibility, filters.visibility));
    }
    if (filters.starredOnly) {
      filterConditions.push(eq(collectionItems.isStarred, true));
    }
  }

  if (filters.tag) {
    const tagSubquery = db
      .select({ itemId: collectionItemTags.itemId })
      .from(collectionItemTags)
      .innerJoin(tags, eq(collectionItemTags.tagId, tags.id))
      .where(eq(tags.name, filters.tag));
    filterConditions.push(inArray(collectionItems.id, tagSubquery));
  }

  filterConditions.push(...buildKeywordConditions(filters.q, isAdmin));

  const whereClause =
    filterConditions.length > 0 ? and(...filterConditions) : undefined;

  // 跨平台排序策略（Spec §6.2 第 3 點）
  const isSinglePlatform = Boolean(
    filters.platform && filters.platform !== 'all'
  );
  const orderByClauses =
    filters.sortBy === 'posted'
      ? [
          sql`${collectionItems.postCreatedAt} DESC NULLS LAST`,
          desc(collectionItems.id),
        ]
      : isSinglePlatform
        ? [
            desc(collectionItems.collectedSortKey),
            desc(collectionItems.id),
          ]
        : [
            sql`COALESCE(${collectionItems.collectedAt}, ${collectionItems.postCreatedAt}, ${collectionItems.importedAt}) DESC`,
            desc(collectionItems.id),
          ];

  // 注意：公開與列表查詢一律只讀 collection_items + categories，絕不 JOIN collection_item_contents 冷資料表！
  const [countResult, rows, categoryRows, platformRows, topTagRows] =
    await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(collectionItems)
        .leftJoin(categories, eq(collectionItems.categoryId, categories.id))
        .where(whereClause),

      db
        .select({
          item: collectionItems,
          categorySlug: categories.slug,
          categoryName: categories.name,
          categoryColor: categories.color,
        })
        .from(collectionItems)
        .leftJoin(categories, eq(collectionItems.categoryId, categories.id))
        .where(whereClause)
        .orderBy(...orderByClauses)
        .limit(pageSize)
        .offset((page - 1) * pageSize),

      db
        .select({
          id: categories.id,
          slug: categories.slug,
          name: categories.name,
          color: categories.color,
          description: categories.description,
          isPublic: categories.isPublic,
          sortOrder: categories.sortOrder,
          count: sql<number>`count(${collectionItems.id})::int`,
        })
        .from(categories)
        .leftJoin(
          collectionItems,
          and(
            eq(collectionItems.categoryId, categories.id),
            ...(isAdmin
              ? [ne(collectionItems.status, 'archived')]
              : [
                  eq(collectionItems.visibility, 'public'),
                  ne(collectionItems.status, 'archived'),
                ])
          )
        )
        .where(isAdmin ? undefined : eq(categories.isPublic, true))
        .groupBy(categories.id)
        .orderBy(categories.sortOrder, categories.id),

      db
        .select({
          platform: collectionItems.platform,
          count: sql<number>`count(*)::int`,
        })
        .from(collectionItems)
        .leftJoin(categories, eq(collectionItems.categoryId, categories.id))
        .where(
          baseVisibilityConditions.length > 0
            ? and(...baseVisibilityConditions)
            : ne(collectionItems.status, 'archived')
        )
        .groupBy(collectionItems.platform)
        .orderBy(sql`count(*) DESC`),

      db
        .select({
          name: tags.name,
          count: sql<number>`count(${collectionItemTags.itemId})::int`,
        })
        .from(collectionItemTags)
        .innerJoin(tags, eq(collectionItemTags.tagId, tags.id))
        .innerJoin(
          collectionItems,
          eq(collectionItemTags.itemId, collectionItems.id)
        )
        .leftJoin(categories, eq(collectionItems.categoryId, categories.id))
        .where(
          baseVisibilityConditions.length > 0
            ? and(...baseVisibilityConditions)
            : ne(collectionItems.status, 'archived')
        )
        .groupBy(tags.id, tags.name)
        .orderBy(sql`count(${collectionItemTags.itemId}) DESC`)
        .limit(18),
    ]);

  const itemIds = rows.map((r) => r.item.id);
  const tagsByItemId = new Map<number, string[]>();

  if (itemIds.length > 0) {
    const tagLinks = await db
      .select({
        itemId: collectionItemTags.itemId,
        tagName: tags.name,
      })
      .from(collectionItemTags)
      .innerJoin(tags, eq(collectionItemTags.tagId, tags.id))
      .where(inArray(collectionItemTags.itemId, itemIds));

    for (const link of tagLinks) {
      const list = tagsByItemId.get(link.itemId) ?? [];
      list.push(link.tagName);
      tagsByItemId.set(link.itemId, list);
    }
  }

  // 嚴格版權紅線：僅當 isAdmin === true 時才簽發 GCS 30 分鐘時間窗 V4 Signed URL！
  const signedThumbsMap = isAdmin
    ? await batchSignPrivateGcsUrls(
        rows.map((r) =>
          r.item.thumbnailStatus === 'done' ? r.item.thumbnailGcsPath : null
        )
      )
    : new Map<string, string>();

  const dtoItems: CollectionItemDto[] = rows.map((r) => {
    const it = r.item;
    const baseFields = {
      id: it.id,
      platform: it.platform,
      contentArchetype: it.contentArchetype,
      url: sanitizeExternalUrl(it.url),
      domain: it.domain,
      title: it.title,
      authorUsername: it.authorUsername,
      authorName: it.authorName,
      postType: it.postType,
      mediaType: it.mediaType,
      mediaCount: it.mediaCount,
      threadParts: it.threadParts,
      postCreatedAt: it.postCreatedAt ? it.postCreatedAt.toISOString() : null,
      collectedAt: it.collectedAt ? it.collectedAt.toISOString() : null,
      categorySlug: r.categorySlug ?? 'life-entertainment',
      categoryName: r.categoryName ?? '娛樂／生活／其他',
      categoryColor: r.categoryColor ?? '#78716c',
      summary: it.summary,
      tags: tagsByItemId.get(it.id) ?? [],
      thumbnailStatus: it.thumbnailStatus,
      thumbnailWidth: it.thumbnailWidth,
      thumbnailHeight: it.thumbnailHeight,
      isRepresentativeOnly: it.isRepresentativeOnly,
      platformBadges: extractSafeBadges(it.platformMetadata),
    };

    if (!isAdmin) {
      const pubDto: PublicCollectionItemDto = {
        ...baseFields,
        mode: 'public',
        thumbnailUrl: null,
      };
      return pubDto;
    }

    const signedThumb =
      it.thumbnailStatus === 'done' && it.thumbnailGcsPath
        ? (signedThumbsMap.get(it.thumbnailGcsPath) ?? null)
        : null;

    const adminDto: AdminCollectionItemDto = {
      ...baseFields,
      mode: 'admin',
      externalId: it.externalId,
      ingestSource: it.ingestSource,
      visibility: it.visibility,
      status: it.status,
      aiStatus: it.aiStatus,
      isRead: it.isRead,
      isStarred: it.isStarred,
      isUserLocked: it.isUserLocked,
      userNote: it.userNote,
      thumbnailUrl: signedThumb,
    };
    return adminDto;
  });

  const dailyReviewItems = isAdmin ? await getDailyReviewItems() : [];

  return {
    dbReady: true,
    isAdmin,
    items: dtoItems,
    totalCount: countResult[0]?.count ?? 0,
    page,
    pageSize,
    categories:
      categoryRows.length > 0
        ? categoryRows.map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
            color: c.color,
            description: c.description,
            isPublic: c.isPublic,
            count: c.count,
          }))
        : DEFAULT_CATEGORIES.map((c, idx) => ({
            id: idx + 1,
            slug: c.slug,
            name: c.name,
            color: c.color,
            description: c.description,
            isPublic: c.isPublic,
            count: 0,
          })),
    topTags: topTagRows,
    platforms: platformRows,
    dailyReviewItems,
  };
}

/**
 * 每日歷史回顧精選 2 則（僅管理員登入顯示，結果以日期快取於 app_settings）
 */
async function getDailyReviewItems(): Promise<AdminCollectionItemDto[]> {
  try {
    const db = getDb();
    const todayKey = new Date().toISOString().slice(0, 10);
    const cacheSetting = await db.query.appSettings.findFirst({
      where: eq(appSettings.key, 'daily_review_cache'),
    });

    let cachedIds: number[] = [];
    if (
      cacheSetting &&
      cacheSetting.value.date === todayKey &&
      Array.isArray(cacheSetting.value.itemIds)
    ) {
      cachedIds = cacheSetting.value.itemIds.filter(
        (id): id is number => typeof id === 'number'
      );
    }

    if (cachedIds.length === 0) {
      const picked = await db
        .select({ id: collectionItems.id })
        .from(collectionItems)
        .where(ne(collectionItems.status, 'archived'))
        .orderBy(sql`RANDOM()`)
        .limit(2);
      cachedIds = picked.map((p) => p.id);

      if (cachedIds.length > 0) {
        await db
          .insert(appSettings)
          .values({
            key: 'daily_review_cache',
            value: { date: todayKey, itemIds: cachedIds },
          })
          .onConflictDoUpdate({
            target: appSettings.key,
            set: {
              value: { date: todayKey, itemIds: cachedIds },
              updatedAt: new Date(),
            },
          });
      }
    }

    if (cachedIds.length === 0) return [];

    const rows = await db
      .select({
        item: collectionItems,
        categorySlug: categories.slug,
        categoryName: categories.name,
        categoryColor: categories.color,
      })
      .from(collectionItems)
      .leftJoin(categories, eq(collectionItems.categoryId, categories.id))
      .where(inArray(collectionItems.id, cachedIds));

    const signedMap = await batchSignPrivateGcsUrls(
      rows.map((r) =>
        r.item.thumbnailStatus === 'done' ? r.item.thumbnailGcsPath : null
      )
    );

    return rows.map((r) => {
      const it = r.item;
      return {
        mode: 'admin',
        id: it.id,
        externalId: it.externalId,
        ingestSource: it.ingestSource,
        platform: it.platform,
        contentArchetype: it.contentArchetype,
        url: sanitizeExternalUrl(it.url),
        domain: it.domain,
        title: it.title,
        authorUsername: it.authorUsername,
        authorName: it.authorName,
        postType: it.postType,
        mediaType: it.mediaType,
        mediaCount: it.mediaCount,
        threadParts: it.threadParts,
        postCreatedAt: it.postCreatedAt ? it.postCreatedAt.toISOString() : null,
        collectedAt: it.collectedAt ? it.collectedAt.toISOString() : null,
        categorySlug: r.categorySlug ?? 'life-entertainment',
        categoryName: r.categoryName ?? '娛樂／生活／其他',
        categoryColor: r.categoryColor ?? '#78716c',
        summary: it.summary,
        tags: [],
        visibility: it.visibility,
        status: it.status,
        aiStatus: it.aiStatus,
        isRead: it.isRead,
        isStarred: it.isStarred,
        isUserLocked: it.isUserLocked,
        userNote: it.userNote,
        thumbnailStatus: it.thumbnailStatus,
        thumbnailWidth: it.thumbnailWidth,
        thumbnailHeight: it.thumbnailHeight,
        isRepresentativeOnly: it.isRepresentativeOnly,
        thumbnailUrl:
          it.thumbnailStatus === 'done' && it.thumbnailGcsPath
            ? (signedMap.get(it.thumbnailGcsPath) ?? null)
            : null,
        platformBadges: extractSafeBadges(it.platformMetadata),
      };
    });
  } catch {
    return [];
  }
}
