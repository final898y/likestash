import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core';

export type ContentArchetype = 'visual' | 'microblog' | 'video' | 'article' | 'repo';
export type VisibilityMode = 'public' | 'private';
export type ItemStatus = 'inbox' | 'actionable' | 'reference' | 'archived';
export type ThumbnailStatus = 'pending' | 'done' | 'missing' | 'failed';
export type AiStatus = 'pending' | 'basic_done' | 'enriched_done' | 'failed';
export type UnderstandingStatus =
  | 'pending'
  | 'completed'
  | 'empty'
  | 'failed'
  | 'not_applicable';
export type CollectionPrecision =
  | 'exact_observed'
  | 'month_estimated'
  | 'sequence_estimated';
export type ContentFormat = 'plain' | 'markdown';
export type TagOrigin = 'ai' | 'user' | 'source_collection';

export interface PlatformMetadata {
  duration_sec?: number;
  reading_time_min?: number;
  site_name?: string;
  stars?: number;
  language?: string;
  bookmark_folder?: string;
  [key: string]: unknown;
}

export const DEFAULT_CATEGORIES = [
  {
    slug: 'ai-agent-devtools',
    name: 'AI／Agent／開發工具',
    color: '#7c3aed',
    description:
      'AI 模型、Agent 架構、程式開發工具、技術 Blog、開源專案與軟體工程實踐',
    isPublic: true,
    sortOrder: 0,
  },
  {
    slug: 'language-learning',
    name: '語言學習',
    color: '#0d9488',
    description: '英文、日文、韓文等外語單字、文法、口說技巧與學習資源',
    isPublic: true,
    sortOrder: 1,
  },
  {
    slug: 'karina-aespa',
    name: 'Karina／aespa',
    color: '#e11d48',
    description: 'Karina、aespa 舞台、直拍、訪談、美圖與相關粉絲動態',
    isPublic: true,
    sortOrder: 2,
  },
  {
    slug: 'fitness-sports',
    name: '健身運動',
    color: '#65a30d',
    description: '重訓動作、體態訓練、跑步有氧、運動科學與飲食營養',
    isPublic: true,
    sortOrder: 3,
  },
  {
    slug: 'hairstyle-fashion',
    name: '髮型／造型',
    color: '#c026d3',
    description: '男女髮型設計、穿搭造型、保養與審美靈感',
    isPublic: true,
    sortOrder: 4,
  },
  {
    slug: 'taipei-food-travel',
    name: '台北活動／美食／旅遊',
    color: '#d97706',
    description: '台北與各地餐廳美食、咖啡廳、展覽活動與國內外旅遊攻略',
    isPublic: true,
    sortOrder: 5,
  },
  {
    slug: 'finance-learning',
    name: '金融與其他學習',
    color: '#0284c7',
    description: '投資理財、總體經濟、商業思維、職場成長與跨領域知識',
    isPublic: true,
    sortOrder: 6,
  },
  {
    slug: 'life-entertainment',
    name: '娛樂／生活／其他',
    color: '#78716c',
    description: '日常趣聞、影視音樂娛樂、生活小技巧與未歸入其他類別之收藏',
    isPublic: true,
    sortOrder: 7,
  },
] as const;

// 1. 統一主分類表（對齊 D1：以固定英文 slug 跨庫唯一識別）
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull().unique(),
  color: varchar('color', { length: 16 }).notNull().default('#78716c'),
  icon: varchar('icon', { length: 32 }).notNull().default(''),
  description: text('description').notNull().default(''),
  isPublic: boolean('is_public').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 2. 跨平台通用收藏主表（熱資料表 Hot Table）
export const collectionItems = pgTable(
  'collection_items',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    platform: varchar('platform', { length: 32 }).notNull(),
    externalId: varchar('external_id', { length: 128 }).notNull(),
    ingestSource: varchar('ingest_source', { length: 32 })
      .notNull()
      .default('muse'),
    contentArchetype: varchar('content_archetype', { length: 24 })
      .$type<ContentArchetype>()
      .notNull()
      .default('microblog'),
    url: text('url').notNull().default(''),
    canonicalUrl: text('canonical_url').notNull().default(''),
    domain: varchar('domain', { length: 128 }).notNull().default(''),
    title: text('title').notNull().default(''),

    // 作者與貼文媒體屬性
    authorUsername: varchar('author_username', { length: 128 })
      .notNull()
      .default(''),
    authorName: varchar('author_name', { length: 255 }).notNull().default(''),
    authorExternalId: varchar('author_external_id', { length: 128 })
      .notNull()
      .default(''),
    postType: varchar('post_type', { length: 32 }).notNull().default(''),
    mediaType: varchar('media_type', { length: 32 }).notNull().default(''),
    mediaCount: integer('media_count').notNull().default(0),
    postCreatedAt: timestamp('post_created_at', { withTimezone: true }),

    // 收藏來源與時間精度
    sourceLiked: boolean('source_liked').notNull().default(true),
    sourceSaved: boolean('source_saved').notNull().default(false),
    likedMonth: varchar('liked_month', { length: 7 }),
    savedMonth: varchar('saved_month', { length: 7 }),
    collectionPrecision: varchar('collection_precision', { length: 24 })
      .$type<CollectionPrecision>()
      .notNull()
      .default('exact_observed'),
    collectedSortKey: varchar('collected_sort_key', { length: 80 })
      .notNull()
      .default(''),
    collectedAt: timestamp('collected_at', { withTimezone: true }),

    // 互動指標、平台擴充徽章與 AI／媒體理解狀態
    likeCount: integer('like_count'),
    repostCount: integer('repost_count'),
    quoteCount: integer('quote_count'),
    threadParts: integer('thread_parts').notNull().default(1),
    threadChecked: boolean('thread_checked').notNull().default(false),
    platformMetadata: jsonb('platform_metadata')
      .$type<PlatformMetadata>()
      .notNull()
      .default({}),
    understandingStatus: varchar('understanding_status', { length: 24 })
      .$type<UnderstandingStatus>()
      .notNull()
      .default('not_applicable'),
    aiStatus: varchar('ai_status', { length: 24 })
      .$type<AiStatus>()
      .notNull()
      .default('pending'),

    // 9 欄縮圖狀態機 + GCS 雙尺寸路徑
    thumbnailStatus: varchar('thumbnail_status', { length: 20 })
      .$type<ThumbnailStatus>()
      .notNull()
      .default('pending'),
    thumbnailGcsPath: text('thumbnail_gcs_path'),
    previewGcsPath: text('preview_gcs_path'),
    thumbnailWidth: integer('thumbnail_width'),
    thumbnailHeight: integer('thumbnail_height'),
    thumbnailBytes: integer('thumbnail_bytes'),
    thumbnailContentType: varchar('thumbnail_content_type', { length: 64 })
      .notNull()
      .default(''),
    isRepresentativeOnly: boolean('is_representative_only')
      .notNull()
      .default(false),
    thumbnailAttempts: integer('thumbnail_attempts').notNull().default(0),
    thumbnailFetchedAt: timestamp('thumbnail_fetched_at', {
      withTimezone: true,
    }),

    // 分類、AI 摘要、公開展示權限與個人整理狀態
    categoryId: integer('category_id').references(() => categories.id),
    summary: text('summary').notNull().default(''),
    visibility: varchar('visibility', { length: 16 })
      .$type<VisibilityMode>()
      .notNull()
      .default('public'),
    status: varchar('status', { length: 24 })
      .$type<ItemStatus>()
      .notNull()
      .default('inbox'),
    isRead: boolean('is_read').notNull().default(false),
    isStarred: boolean('is_starred').notNull().default(false),
    userNote: text('user_note').notNull().default(''),
    isUserLocked: boolean('is_user_locked').notNull().default(false),

    // 雙軌搜尋索引文字
    publicSearchText: text('public_search_text').notNull().default(''),
    privateSearchText: text('private_search_text').notNull().default(''),

    // 上游同步水位與時間戳
    upstreamUpdatedAt: bigint('upstream_updated_at', { mode: 'number' }),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    importedAt: timestamp('imported_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('uq_collection_platform_external').on(
      table.platform,
      table.externalId
    ),
    check('chk_platform_format', sql`${table.platform} ~ '^[a-z0-9_-]+$'`),
    check(
      'chk_content_archetype',
      sql`${table.contentArchetype} IN ('visual', 'microblog', 'video', 'article', 'repo')`
    ),
    check(
      'chk_collection_precision',
      sql`${table.collectionPrecision} IN ('exact_observed', 'month_estimated', 'sequence_estimated')`
    ),
    check(
      'chk_understanding_status',
      sql`${table.understandingStatus} IN ('pending', 'completed', 'empty', 'failed', 'not_applicable')`
    ),
    check(
      'chk_ai_status',
      sql`${table.aiStatus} IN ('pending', 'basic_done', 'enriched_done', 'failed')`
    ),
    check(
      'chk_thumbnail_status',
      sql`${table.thumbnailStatus} IN ('pending', 'done', 'missing', 'failed')`
    ),
    check(
      'chk_visibility',
      sql`${table.visibility} IN ('public', 'private')`
    ),
    check(
      'chk_status',
      sql`${table.status} IN ('inbox', 'actionable', 'reference', 'archived')`
    ),
    check(
      'chk_media_semantics',
      sql`(${table.mediaType} = 'TEXT_ONLY' AND ${table.mediaCount} = 0) OR (${table.mediaType} <> 'TEXT_ONLY' AND ${table.mediaCount} >= 1)`
    ),
    index('idx_items_platform_status').on(table.platform, table.status),
    index('idx_items_visibility_status').on(table.visibility, table.status),
    index('idx_items_category').on(table.categoryId),
    index('idx_items_canonical_url')
      .on(table.canonicalUrl)
      .where(sql`${table.canonicalUrl} <> ''`),
    index('idx_items_thumbnail_pending')
      .on(table.platform, table.thumbnailStatus)
      .where(sql`${table.thumbnailStatus} IN ('pending', 'failed')`),
    index('idx_items_ai_pending')
      .on(table.aiStatus, table.importedAt)
      .where(sql`${table.aiStatus} = 'pending'`),
    index('idx_items_sort_collected').on(
      table.platform,
      table.collectedSortKey.desc(),
      table.id.desc()
    ),
    index('idx_items_sort_posted').on(
      table.postCreatedAt.desc(),
      table.id.desc()
    ),
    index('idx_items_public_trgm').using(
      'gin',
      sql`${table.publicSearchText} gin_trgm_ops`
    ),
    index('idx_items_private_trgm').using(
      'gin',
      sql`${table.privateSearchText} gin_trgm_ops`
    ),
  ]
);

// 3. 長內文、離線閱讀快照與媒體理解冷資料表（Cold Table，公開查詢嚴禁 JOIN）
export const collectionItemContents = pgTable(
  'collection_item_contents',
  {
    itemId: bigint('item_id', { mode: 'number' })
      .primaryKey()
      .references(() => collectionItems.id, { onDelete: 'cascade' }),
    contentFormat: varchar('content_format', { length: 16 })
      .$type<ContentFormat>()
      .notNull()
      .default('plain'),
    rawText: text('raw_text').notNull().default(''),
    rootText: text('root_text').notNull().default(''),
    caption: text('caption').notNull().default(''),
    mediaSummary: text('media_summary').notNull().default(''),
    transcript: text('transcript').notNull().default(''),
    transcriptTruncated: boolean('transcript_truncated')
      .notNull()
      .default(false),
    locationName: varchar('location_name', { length: 255 })
      .notNull()
      .default(''),
    onScreenText: jsonb('on_screen_text')
      .$type<string[]>()
      .notNull()
      .default([]),
    savedCollections: jsonb('saved_collections')
      .$type<string[]>()
      .notNull()
      .default([]),
    hashtags: jsonb('hashtags').$type<string[]>().notNull().default([]),
    mentions: jsonb('mentions').$type<string[]>().notNull().default([]),
    extractedUrls: jsonb('extracted_urls')
      .$type<string[]>()
      .notNull()
      .default([]),
    extractedEntities: jsonb('extracted_entities')
      .$type<string[]>()
      .notNull()
      .default([]),
    extraPayload: jsonb('extra_payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'chk_content_format',
      sql`${table.contentFormat} IN ('plain', 'markdown')`
    ),
  ]
);

// 4. 標籤與多對多關聯表
export const tags = pgTable(
  'tags',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 64 }).notNull().unique(),
    origin: varchar('origin', { length: 24 })
      .$type<TagOrigin>()
      .notNull()
      .default('ai'),
  },
  (table) => [
    check(
      'chk_tag_origin',
      sql`${table.origin} IN ('ai', 'user', 'source_collection')`
    ),
  ]
);

export const collectionItemTags = pgTable(
  'collection_item_tags',
  {
    itemId: bigint('item_id', { mode: 'number' })
      .notNull()
      .references(() => collectionItems.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.tagId] })]
);

// 5. 網站設定與每日回顧快取表
export const appSettings = pgTable('app_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 6. 外部推送與收集匯入稽核日誌表
export const syncImportLogs = pgTable('sync_import_logs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  endpoint: varchar('endpoint', { length: 64 }).notNull(),
  platform: varchar('platform', { length: 32 }),
  ingestSource: varchar('ingest_source', { length: 32 })
    .notNull()
    .default('muse'),
  receivedCount: integer('received_count').notNull().default(0),
  upsertedCount: integer('upserted_count').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull(),
  errorDetail: text('error_detail'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
