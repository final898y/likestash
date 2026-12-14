CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(100) NOT NULL,
	"color" varchar(16) DEFAULT '#78716c' NOT NULL,
	"icon" varchar(32) DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug"),
	CONSTRAINT "categories_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "collection_item_contents" (
	"item_id" bigint PRIMARY KEY NOT NULL,
	"content_format" varchar(16) DEFAULT 'plain' NOT NULL,
	"raw_text" text DEFAULT '' NOT NULL,
	"root_text" text DEFAULT '' NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"media_summary" text DEFAULT '' NOT NULL,
	"transcript" text DEFAULT '' NOT NULL,
	"transcript_truncated" boolean DEFAULT false NOT NULL,
	"location_name" varchar(255) DEFAULT '' NOT NULL,
	"on_screen_text" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"saved_collections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hashtags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mentions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extracted_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extracted_entities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extra_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_content_format" CHECK ("collection_item_contents"."content_format" IN ('plain', 'markdown'))
);
--> statement-breakpoint
CREATE TABLE "collection_item_tags" (
	"item_id" bigint NOT NULL,
	"tag_id" integer NOT NULL,
	CONSTRAINT "collection_item_tags_item_id_tag_id_pk" PRIMARY KEY("item_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "collection_items" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"platform" varchar(32) NOT NULL,
	"external_id" varchar(128) NOT NULL,
	"ingest_source" varchar(32) DEFAULT 'muse' NOT NULL,
	"content_archetype" varchar(24) DEFAULT 'microblog' NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"canonical_url" text DEFAULT '' NOT NULL,
	"domain" varchar(128) DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"author_username" varchar(128) DEFAULT '' NOT NULL,
	"author_name" varchar(255) DEFAULT '' NOT NULL,
	"author_external_id" varchar(128) DEFAULT '' NOT NULL,
	"post_type" varchar(32) DEFAULT '' NOT NULL,
	"media_type" varchar(32) DEFAULT '' NOT NULL,
	"media_count" integer DEFAULT 0 NOT NULL,
	"post_created_at" timestamp with time zone,
	"source_liked" boolean DEFAULT true NOT NULL,
	"source_saved" boolean DEFAULT false NOT NULL,
	"liked_month" varchar(7),
	"saved_month" varchar(7),
	"collection_precision" varchar(24) DEFAULT 'exact_observed' NOT NULL,
	"collected_sort_key" varchar(80) DEFAULT '' NOT NULL,
	"collected_at" timestamp with time zone,
	"like_count" integer,
	"repost_count" integer,
	"quote_count" integer,
	"thread_parts" integer DEFAULT 1 NOT NULL,
	"thread_checked" boolean DEFAULT false NOT NULL,
	"platform_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"understanding_status" varchar(24) DEFAULT 'not_applicable' NOT NULL,
	"ai_status" varchar(24) DEFAULT 'pending' NOT NULL,
	"thumbnail_status" varchar(20) DEFAULT 'pending' NOT NULL,
	"thumbnail_gcs_path" text,
	"preview_gcs_path" text,
	"thumbnail_width" integer,
	"thumbnail_height" integer,
	"thumbnail_bytes" integer,
	"thumbnail_content_type" varchar(64) DEFAULT '' NOT NULL,
	"is_representative_only" boolean DEFAULT false NOT NULL,
	"thumbnail_attempts" integer DEFAULT 0 NOT NULL,
	"thumbnail_fetched_at" timestamp with time zone,
	"category_id" integer,
	"summary" text DEFAULT '' NOT NULL,
	"visibility" varchar(16) DEFAULT 'public' NOT NULL,
	"status" varchar(24) DEFAULT 'inbox' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"is_starred" boolean DEFAULT false NOT NULL,
	"user_note" text DEFAULT '' NOT NULL,
	"is_user_locked" boolean DEFAULT false NOT NULL,
	"public_search_text" text DEFAULT '' NOT NULL,
	"private_search_text" text DEFAULT '' NOT NULL,
	"upstream_updated_at" bigint,
	"last_reviewed_at" timestamp with time zone,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_collection_platform_external" UNIQUE("platform","external_id"),
	CONSTRAINT "chk_platform_format" CHECK ("collection_items"."platform" ~ '^[a-z0-9_-]+$'),
	CONSTRAINT "chk_content_archetype" CHECK ("collection_items"."content_archetype" IN ('visual', 'microblog', 'video', 'article', 'repo')),
	CONSTRAINT "chk_collection_precision" CHECK ("collection_items"."collection_precision" IN ('exact_observed', 'month_estimated', 'sequence_estimated')),
	CONSTRAINT "chk_understanding_status" CHECK ("collection_items"."understanding_status" IN ('pending', 'completed', 'empty', 'failed', 'not_applicable')),
	CONSTRAINT "chk_ai_status" CHECK ("collection_items"."ai_status" IN ('pending', 'basic_done', 'enriched_done', 'failed')),
	CONSTRAINT "chk_thumbnail_status" CHECK ("collection_items"."thumbnail_status" IN ('pending', 'done', 'missing', 'failed')),
	CONSTRAINT "chk_visibility" CHECK ("collection_items"."visibility" IN ('public', 'private')),
	CONSTRAINT "chk_status" CHECK ("collection_items"."status" IN ('inbox', 'actionable', 'reference', 'archived')),
	CONSTRAINT "chk_media_semantics" CHECK (("collection_items"."media_type" = 'TEXT_ONLY' AND "collection_items"."media_count" = 0) OR ("collection_items"."media_type" <> 'TEXT_ONLY' AND "collection_items"."media_count" >= 1))
);
--> statement-breakpoint
CREATE TABLE "sync_import_logs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"endpoint" varchar(64) NOT NULL,
	"platform" varchar(32),
	"ingest_source" varchar(32) DEFAULT 'muse' NOT NULL,
	"received_count" integer DEFAULT 0 NOT NULL,
	"upserted_count" integer DEFAULT 0 NOT NULL,
	"status" varchar(20) NOT NULL,
	"error_detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(64) NOT NULL,
	"origin" varchar(24) DEFAULT 'ai' NOT NULL,
	CONSTRAINT "tags_name_unique" UNIQUE("name"),
	CONSTRAINT "chk_tag_origin" CHECK ("tags"."origin" IN ('ai', 'user', 'source_collection'))
);
--> statement-breakpoint
ALTER TABLE "collection_item_contents" ADD CONSTRAINT "collection_item_contents_item_id_collection_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."collection_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_item_tags" ADD CONSTRAINT "collection_item_tags_item_id_collection_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."collection_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_item_tags" ADD CONSTRAINT "collection_item_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_items_platform_status" ON "collection_items" USING btree ("platform","status");--> statement-breakpoint
CREATE INDEX "idx_items_visibility_status" ON "collection_items" USING btree ("visibility","status");--> statement-breakpoint
CREATE INDEX "idx_items_category" ON "collection_items" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "idx_items_canonical_url" ON "collection_items" USING btree ("canonical_url") WHERE "collection_items"."canonical_url" <> '';--> statement-breakpoint
CREATE INDEX "idx_items_thumbnail_pending" ON "collection_items" USING btree ("platform","thumbnail_status") WHERE "collection_items"."thumbnail_status" IN ('pending', 'failed');--> statement-breakpoint
CREATE INDEX "idx_items_ai_pending" ON "collection_items" USING btree ("ai_status","imported_at") WHERE "collection_items"."ai_status" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_items_sort_collected" ON "collection_items" USING btree ("platform","collected_sort_key" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_items_sort_posted" ON "collection_items" USING btree ("post_created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_items_public_trgm" ON "collection_items" USING gin ("public_search_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_items_private_trgm" ON "collection_items" USING gin ("private_search_text" gin_trgm_ops);--> statement-breakpoint
INSERT INTO "categories" ("slug", "name", "color", "description", "is_public", "sort_order") VALUES
	('ai-agent-devtools',  'AI／Agent／開發工具',   '#7c3aed', 'AI 模型、Agent 架構、程式開發工具、技術 Blog、開源專案與軟體工程實踐', TRUE, 0),
	('language-learning',  '語言學習',             '#0d9488', '英文、日文、韓文等外語單字、文法、口說技巧與學習資源', TRUE, 1),
	('karina-aespa',       'Karina／aespa',        '#e11d48', 'Karina、aespa 舞台、直拍、訪談、美圖與相關粉絲動態', TRUE, 2),
	('fitness-sports',     '健身運動',             '#65a30d', '重訓動作、體態訓練、跑步有氧、運動科學與飲食營養', TRUE, 3),
	('hairstyle-fashion',  '髮型／造型',           '#c026d3', '男女髮型設計、穿搭造型、保養與審美靈感', TRUE, 4),
	('taipei-food-travel', '台北活動／美食／旅遊', '#d97706', '台北與各地餐廳美食、咖啡廳、展覽活動與國內外旅遊攻略', TRUE, 5),
	('finance-learning',   '金融與其他學習',       '#0284c7', '投資理財、總體經濟、商業思維、職場成長與跨領域知識', TRUE, 6),
	('life-entertainment', '娛樂／生活／其他',     '#78716c', '日常趣聞、影視音樂娛樂、生活小技巧與未歸入其他類別之收藏', TRUE, 7)
ON CONFLICT ("slug") DO UPDATE SET
	"name" = EXCLUDED."name",
	"color" = EXCLUDED."color",
	"sort_order" = EXCLUDED."sort_order";
