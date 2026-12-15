---
id: "collection-website-architecture-spec"
title: "跨平台個人知識收藏網站 (LikeStash) — 完整架構與資料庫設計規格"
version: "1.2.1"
type: "spec"
category: "productivity"
tags:
  - nextjs
  - google-cloud-run
  - neon-postgresql
  - google-cloud-storage
  - firebase-auth
  - meta-muse
  - instagram
  - threads
  - x-twitter
  - youtube
  - web-bookmarks
target_platform: "general"
author: "AIArsenal"
created_at: "2026-12-13"
updated_at: "2026-12-15"
summary: "100% 相容 Meta Muse IG (v2.1) 與 Threads (v3.1) MVP 推送合約，同時於底層資料庫、權限可見度 (visibility)、內容原型 (content_archetype) 與通用收集 API 預留 X、YouTube、技術 Blog 與一般網頁書籤擴充能力。"
---

# 跨平台個人知識收藏網站 (`LikeStash`) — 完整架構與資料庫設計規格（v1.2.1）

> **摘要與用途說明**
> 本規格書為獨立專案建置藍圖，採 **「外部合約相容、內部模型通用（Adapter Pattern over Generic Core）」** 架構：
> 1. **MVP 首要目標（100% 原生相容 Meta Muse）**：逐欄對齊 Meta Muse 完成正規化重構與收尾驗證後的五份基準文件：
>    - [`ig-liked-space-design.md`](../upstream/ig-liked-space-design.md)（**v2.1 實作對齊版**）與 [`ig-schema.sql`](../upstream/ig-schema.sql)
>    - [`threads-liked-space-spec.md`](../upstream/threads-liked-space-spec.md)（**v3.1 實作對齊版**）與 [`threads-schema.sql`](../upstream/threads-schema.sql)
>    - [`db-schema-crosscheck.md`](../upstream/db-schema-crosscheck.md)（雙空間 D1–D11 收尾對齊後唯讀對帳報告）
> 2. **跨網站通用擴充預留（Multi-Site Extensibility）**：在零延遲接通 IG／Threads 的前提下，底層 Schema 與介面已解除硬編碼平台限制，預留未來無痛收納 **一般網頁書籤（Web Bookmarks）、技術 Blog、X (Twitter)、YouTube** 等多元來源，並支援**單筆／單分類公開展示與私密隱藏（Granular Visibility）**，方便對外展示與推廣系統架構設計。

---

## 0. 技術選型與核心定案總表 (Tech Stack & Decisions)

| 面向 | 選型定案 | 設計理由與對齊規範 |
| :--- | :--- | :--- |
| **全端框架** | **Next.js 15+ (App Router, TypeScript)** | 單一倉庫同時提供 React Server Components (RSC) 前端渲染、管理員操作 Server Actions 與接收 Muse 推送的 Route Handlers (`/api/v1/...`)；開啟 `output: 'standalone'` 容器化。 |
| **運算託管** | **Google Cloud Run** | 無伺服器容器託管，支援 `Scale-to-Zero`（無流量不計費）；單次 HTTP 請求上限 32 MB，足以接收 Muse 預壓縮後之代表縮圖（≤ 2.5 MB）。 |
| **資料庫** | **Neon (Serverless PostgreSQL) + Drizzle ORM** | 支援無伺服器自動休眠（Free Tier 足夠容納數萬筆貼文）、原生 `pg_trgm` 中英文模糊全文檢索；採用與 Muse 空間相同的 **Drizzle ORM**，型別與遷移維護一致。 |
| **圖片儲存** | **Google Cloud Storage (GCS 私有儲存桶)** | 設定 `Prevent public access`（完全私有）。後端使用 `sharp` 將 Muse 傳來的代表圖（長邊 ≤ 1600px, q82）額外切出列表小縮圖（寬 480px WebP），僅對已登入管理員簽發 **V4 Signed URL**。 |
| **身分驗證** | **Firebase Authentication (Google 登入)** | 前端透過 Firebase Google OAuth 登入後換發 `HttpOnly` Session Cookie；後端以 `firebase-admin` 驗證並比對 `ADMIN_EMAIL_ALLOWLIST` 白名單。 |
| **機密管理** | **Google Cloud Secret Manager** | 保管 `DATABASE_URL`、`MUSE_IMPORT_API_KEY`（及選填之 `MUSE_WEBHOOK_HMAC_SECRET`）與 Firebase 服務帳號憑證，以環境變數注入 Cloud Run。 |
| **跨庫分類對映** | **以 `category_slug` 唯一對映（對齊 D1）** | 兩空間本地 `categories.id`（4～8）對映不同且不重排；Muse 推送一律輸出 `category_slug` 與 `category_name`，網站以 `slug` Upsert 對映（支援動態自訂分類、分類描述 Prompt 與分類級公開／私密預設值）。 |
| **媒體與縮圖語意** | **通用媒體不變量（相容 D2／D3）與 9 欄縮圖狀態機** | 解除平台名稱硬編碼：`media_type = 'TEXT_ONLY'` 時 `media_count = 0`，其餘有媒體時 `media_count >= 1`（Muse IG Adapter 另於 Zod 層保底 `>= 1`）。縮圖四態統一為 `pending / done / missing / failed`。 |
| **多網站與收集管道解耦** | **`platform` + `ingest_source` + `content_archetype`** | 拆開「內容所屬網站（`instagram` / `threads` / `x` / `youtube` / `web`）」與「收集入口（`muse` / `quick_url` / `api_ingest`）」；以 `content_archetype` 驅動卡片渲染、以 `platform_metadata JSONB` 避免欄位爆炸。 |
| **同步水位閉環** | **對齊 `listExternalPushQueue` ↔ `recordExternalPush`** | 網站儲存上游 `upstream_updated_at`（毫秒）並在回應逐筆回傳，供 Muse 直接呼叫 `recordExternalPush` 推進 `external_push_state` 水位而不觸碰 `items.updated_at`。 |
| **公開展示／私人版權分流** | **DTO 冷熱隔離 + `visibility` 單筆／分類私密控制** | **未登入（公開展示模式）**：僅查詢 `visibility = 'public'` 且所屬分類 `is_public = true` 之熱表項目，顯示標題／分類色卡／AI 摘要／原文連結（方便對外展示推廣架構）；**本人登入（私人模式）**：解鎖私密收藏、GCS 私有真圖、完整長文／逐字稿與快速貼網址入庫。 |

---

## 1. 系統整體架構與資料流 (System Architecture)

```mermaid
flowchart TB
    subgraph Muse["Meta Muse 工作區 (雙空間獨立排程與 429 隔離)"]
        IG["IG 按愛心整理空間 (v2.1)<br/>listExternalPushQueue / recordExternalPush"]
        TH["Threads 按愛心整理空間 (v3.1)<br/>listExternalPushQueue / recordExternalPush"]
        BLOB["共用壓縮縮圖存檔 & thumbnailManifest<br/>長邊 ≤1600px WebP/JPEG q82 (≤2.5 MB)"]
        IG --> BLOB
        TH --> BLOB
    end

    subgraph Ext["未來擴充與多元收集管道 (預留架構)"]
        API["外部自動化 / 捷徑 / Web Clipper<br/>(Personal Access Token)"]
        QUICK["管理員後台快速貼網址 (Quick-Add URL)<br/>零 AI 先抓 OG/oEmbed → 選配 AI 摘要"]
    end

    subgraph GCP["Google Cloud Platform & Neon"]
        CR["Cloud Run: Next.js 全端應用<br/>(Muse Adapter + 通用 Ingest Core + sharp)"]
        SM["Secret Manager<br/>(API Key / HMAC / DB URL)"]
        GCS[("Cloud Storage (GCS)<br/>Private Bucket<br/>previews/ + thumbs/")]
        NEON[("Neon Serverless PostgreSQL<br/>collection_items (通用熱表)<br/>collection_item_contents (冷表)")]
        FA["Firebase Authentication<br/>(Google Sign-In + Email 白名單)"]
    end

    subgraph Users["瀏覽端"]
        PUB["未登入訪客 (公開展示模式)<br/>僅見 visibility=public：標題 + 分類色卡 + 摘要"]
        ADM["本人管理員 (私人完整模式)<br/>全範圍私密項目 + 真縮圖 + 全文/Markdown + 整理編輯"]
    end

    IG -- "1. POST /api/v1/collections/import<br/>(Muse MVP 原生合約)" --> CR
    TH -- "1. POST /api/v1/collections/import<br/>(Muse MVP 原生合約)" --> CR
    BLOB -- "2. POST /api/v1/collections/thumbnail<br/>(multipart/form-data)" --> CR
    CR -- "3. 回傳 per-item 水位供 recordExternalPush" --> IG
    CR -- "3. 回傳 per-item 水位供 recordExternalPush" --> TH

    API -. "預留: POST /api/v1/ingest<br/>(X / YouTube / 技術 Blog / Web)" .-> CR
    QUICK -. "預留: Server Action / OG 解析" .-> CR

    SM -. "注入環境變數" .-> CR
    CR -- "sharp 切雙尺寸 WebP 寫入" --> GCS
    CR -- "Drizzle ORM 冪等 Upsert" --> NEON
    FA -- "驗證 ID Token / Session Cookie" --> CR

    PUB -- "HTTPS (僅讀熱表公開欄位)" --> CR
    ADM -- "HTTPS (讀寫全表 + GCS V4 Signed URL)" --> CR
```

---

## 2. 公開展示／私人權限與版權分流矩陣 (Access, Visibility & Copyright Tiering)

完全對齊 IG v2.1 第 8.6 節與 Threads v3.1 第 13.5 節之版權保護規範，並加入**單筆與分類級別的公開／私密開關（`visibility` & `categories.is_public`）**，使網站能安全作為對外展示與推廣系統架構的作品，同時徹底保護私人書籤與第三方版權素材。權限切分於**後端資料查詢層（Server-Side）**強制執行：

| 資料項目 / 操作 | 未登入訪客（公開展示模式 Public Showcase） | 管理員本人（私人完整模式 Admin） | 實作防護機制 |
| :--- | :--- | :--- | :--- |
| **可見資料列過濾（Visibility Filter）** | 僅限 `visibility = 'public'` 且分類 `is_public = true` 且 `status <> 'archived'` | ✅ 全部可見（含 `private` 與 `archived`） | 公開 SQL 強制附加 `WHERE visibility = 'public' AND c.is_public = TRUE AND status <> 'archived'`（含分類計數與標籤雲統計） |
| 基本資訊（平台、網域 `domain`、標題 `title`、作者、時間、原文 URL） | ✅ 可見（僅限公開列） | ✅ 可見 | 查詢 `collection_items` 熱表 |
| 公開主分類（名稱／slug／色票）、標籤、AI 繁中摘要 (`summary`) | ✅ 可見（私密分類整組隱藏） | ✅ 可見 | 查詢 `collection_items`、`categories`、`tags` |
| 擴充徽章資訊（串文則數 `thread_parts`、媒體數、影片長度、閱讀分鐘數） | ✅ 可見（結構統計數字） | ✅ 可見 | 讀取熱表計數欄與 `platform_metadata` 白名單統計鍵 |
| **代表縮圖 (`thumb` / `preview`)** | ❌ **隱藏（一律渲染分類色卡）** | ✅ **載入 GCS 私有真圖** | 未登入時 API 回傳 `thumbnailUrl: null`；登入後當 `thumbnail_status = 'done'` 簽發 1 小時效期 GCS V4 Signed URL |
| **長文與媒體理解（`raw_text`／離線 Markdown、`caption`、`transcript`、`on_screen_text`）** | ❌ **完全不查詢、不回傳** | ✅ **可展開懶載入與全文搜尋** | 公開 API **禁止 `JOIN` `collection_item_contents` 冷資料表** |
| **個人筆記 (`user_note`)、星號、行動狀態 (`inbox`/`actionable`)、私密狀態切換** | ❌ **隱藏** | ✅ **完整顯示與篩選** | 後端 DTO 依 `isAdmin` 過濾欄位 |
| **全文搜尋範圍** | 僅檢索**公開列**之：標題、作者、網域、分類、標籤、AI 摘要 | 檢索全範圍（含私密列、全文、caption、逐字稿、OCR、筆記、實體） | 物理分離 `public_search_text` 與 `private_search_text` + `visibility` 條件過濾 |
| **單則編輯、批次整理、快速貼網址入庫、匯出 Markdown** | ❌ 禁止（`401/403`） | ✅ 允許（修改分類／標籤／可見度自動設 `is_user_locked = true`） | Session Cookie 驗證 + Server Action 雙重防護 |

---

## 3. 跨平台統一資料庫設計 — Neon PostgreSQL (Database Schema)

完整收納 `ig-schema.sql`（77 應用欄位）與 `threads-schema.sql`（79 應用欄位）的所有業務欄位，收斂為 **6 張核心 PostgreSQL 資料表**。

### 3.1 實體關聯圖 (ER Diagram)

```mermaid
erDiagram
    categories ||--o{ collection_items : "1:N (以 slug 跨庫對映)"
    collection_items ||--|| collection_item_contents : "1:1 冷熱與版權分離 (14欄全對齊)"
    collection_items ||--o{ collection_item_tags : "M:N"
    tags ||--o{ collection_item_tags : "M:N"

    categories {
        serial id PK
        varchar slug UK "八大固定 slug + custom-*"
        varchar name UK
        varchar color
        varchar icon "分類圖示識別"
        text description "AI 自動歸類參考定義"
        boolean is_public "是否對未登入訪客公開"
        int sort_order
    }

    collection_items {
        bigserial id PK
        varchar platform "instagram | threads | x | youtube | web ... (UQ)"
        varchar external_id "media_id / tweet_id / video_id / url_hash (UQ)"
        varchar ingest_source "muse | quick_url | api_ingest | web_clipper"
        varchar content_archetype "visual | microblog | video | article | repo"
        text url
        text canonical_url "去追蹤參數標準化網址"
        varchar domain "來源網域 (如 youtube.com)"
        text title "文章/影片/書籤標題 (IG/Threads 為空字串)"
        varchar author_username
        varchar author_name
        varchar author_external_id "Threads author_id / Channel ID"
        varchar post_type "text | image | carousel | video | reel | post | article"
        varchar media_type "TEXT_ONLY | IMAGE | VIDEO | CAROUSEL | ''"
        int media_count "純文字=0, 有媒體>=1"
        timestamptz post_created_at "ISO 8601 Z / +08:00"
        boolean source_liked
        boolean source_saved
        varchar liked_month "YYYY-MM"
        varchar saved_month "YYYY-MM"
        varchar collection_precision "exact_observed | month_estimated | sequence_estimated"
        varchar collected_sort_key
        timestamptz collected_at
        int like_count
        int repost_count
        int quote_count
        int thread_parts
        boolean thread_checked
        jsonb platform_metadata "各網站專屬擴充徽章 (影片秒數/閱讀時間/星數)"
        varchar understanding_status "pending | completed | empty | failed | not_applicable"
        varchar ai_status "pending | basic_done | enriched_done | failed"
        varchar thumbnail_status "pending | done | missing | failed"
        int thumbnail_attempts
        text thumbnail_gcs_path "480w WebP 列表小圖"
        text preview_gcs_path "≤1600px WebP 預覽大圖"
        int thumbnail_width
        int thumbnail_height
        int thumbnail_bytes
        varchar thumbnail_content_type
        boolean is_representative_only "輪播/多圖代表圖標記"
        timestamptz thumbnail_fetched_at
        int category_id FK
        text summary
        varchar visibility "public | private (公開展示或僅本人可見)"
        varchar status "inbox | actionable | reference | archived"
        boolean is_read
        boolean is_starred
        text user_note
        boolean is_user_locked "網站或 Muse 手動鎖定保護"
        text public_search_text
        text private_search_text
        bigint upstream_updated_at "Muse items.updated_at (ms) 水位回傳基準"
        timestamptz last_reviewed_at
        timestamptz imported_at
        timestamptz updated_at
    }

    collection_item_contents {
        bigint item_id PK,FK
        varchar content_format "plain | markdown (支援離線文章閱讀)"
        text raw_text "Threads 合併全文 / 網頁離線 Markdown 正文"
        text root_text "Threads 首篇原文"
        text caption "IG Caption / 首篇摘要段落"
        text media_summary "媒體敘事摘要"
        text transcript "IG Reels / YouTube 逐字稿"
        boolean transcript_truncated
        varchar location_name
        jsonb on_screen_text "預設 [] (對齊 N1 DB 實況)"
        jsonb saved_collections "上游收藏夾/播放清單清單"
        jsonb hashtags
        jsonb mentions
        jsonb extracted_urls
        jsonb extracted_entities
        jsonb extra_payload "各網站深層結構 (YouTube 章節/引用原貼文等)"
    }

    tags {
        serial id PK
        varchar name UK
        varchar origin "ai | user | source_collection"
    }

    collection_item_tags {
        bigint item_id PK,FK
        int tag_id PK,FK
    }

    sync_import_logs {
        bigserial id PK
        varchar endpoint
        varchar platform
        int received_count
        int upserted_count
        varchar status
        text error_detail
        timestamptz created_at
    }
```

### 3.2 PostgreSQL 初始化 DDL（含 D1–D11 約束與 `pg_trgm` 索引）

```sql
-- 啟用 Trigram 擴充套件，加速中英文模糊與子字串檢索
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. 統一主分類表（對齊 D1：以固定英文 slug 作為跨庫唯一識別鍵；新增 description 供 AI 歸類參考、is_public 控管分類級公開展示）
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL UNIQUE,
    color VARCHAR(16) NOT NULL DEFAULT '#78716c',
    icon VARCHAR(32) NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',              -- 供未來新增網站自動 AI 分類時動態組裝 Prompt，免改程式碼擴充分類
    is_public BOOLEAN NOT NULL DEFAULT TRUE,           -- FALSE 時整個分類對未登入訪客完全隱藏
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 八大主分類標準 Seed（與 IG v2.1 §6.1 及 Threads v3.1 §6.1 的 slug/name/color/sort_order 100% 一致）
INSERT INTO categories (slug, name, color, description, is_public, sort_order) VALUES
    ('ai-agent-devtools',  'AI／Agent／開發工具',   '#7c3aed', 'AI 模型、Agent 架構、程式開發工具、技術 Blog、開源專案與軟體工程實踐', TRUE, 0),
    ('language-learning',  '語言學習',             '#0d9488', '英文、日文、韓文等外語單字、文法、口說技巧與學習資源', TRUE, 1),
    ('karina-aespa',       'Karina／aespa',        '#e11d48', 'Karina、aespa 舞台、直拍、訪談、美圖與相關粉絲動態', TRUE, 2),
    ('fitness-sports',     '健身運動',             '#65a30d', '重訓動作、體態訓練、跑步有氧、運動科學與飲食營養', TRUE, 3),
    ('hairstyle-fashion',  '髮型／造型',           '#c026d3', '男女髮型設計、穿搭造型、保養與審美靈感', TRUE, 4),
    ('taipei-food-travel', '台北活動／美食／旅遊', '#d97706', '台北與各地餐廳美食、咖啡廳、展覽活動與國內外旅遊攻略', TRUE, 5),
    ('finance-learning',   '金融與其他學習',       '#0284c7', '投資理財、總體經濟、商業思維、職場成長與跨領域知識', TRUE, 6),
    ('life-entertainment', '娛樂／生活／其他',     '#78716c', '日常趣聞、影視音樂娛樂、生活小技巧與未歸入其他類別之收藏', TRUE, 7)
ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    color = EXCLUDED.color,
    sort_order = EXCLUDED.sort_order;

-- 2. 跨平台通用收藏主表（熱資料：100% 相容 Muse 雙空間 38 欄，並解耦支援 X、YouTube、技術 Blog 與一般網頁書籤）
CREATE TABLE collection_items (
    id BIGSERIAL PRIMARY KEY,
    platform VARCHAR(32) NOT NULL CHECK (platform ~ '^[a-z0-9_-]+$'), -- 如 instagram, threads, x, youtube, web, github
    external_id VARCHAR(128) NOT NULL,                 -- IG/Threads media_id、YouTube video_id、X tweet_id 或 Web canonical_url hash
    ingest_source VARCHAR(32) NOT NULL DEFAULT 'muse', -- muse | quick_url | api_ingest | web_clipper
    content_archetype VARCHAR(24) NOT NULL DEFAULT 'microblog'
        CHECK (content_archetype IN ('visual', 'microblog', 'video', 'article', 'repo')),
    url TEXT NOT NULL DEFAULT '',
    canonical_url TEXT NOT NULL DEFAULT '',            -- 去除 utm_*/fbclid/igsh 等追蹤參數後之正規化網址，供跨來源去重與引用關聯
    domain VARCHAR(128) NOT NULL DEFAULT '',           -- 正規化網域（如 instagram.com, threads.net, youtube.com, vercel.com）
    title TEXT NOT NULL DEFAULT '',                    -- 網頁書籤 / 技術 Blog / YouTube 標題（IG/Threads 無標題時為 ''，前端自動以 summary 呈現）

    -- 作者與貼文媒體屬性（對齊 D2 / D3 媒體語意定案）
    author_username VARCHAR(128) NOT NULL DEFAULT '',
    author_name VARCHAR(255) NOT NULL DEFAULT '',
    author_external_id VARCHAR(128) NOT NULL DEFAULT '', -- Threads items.author_id / YouTube channel_id（缺省為空字串）
    post_type VARCHAR(32) NOT NULL DEFAULT '',         -- text / image / carousel / video / reel / post / article / ''
    media_type VARCHAR(32) NOT NULL DEFAULT '',        -- 純文字無媒體為 'TEXT_ONLY'；有媒體為 IMAGE / VIDEO / CAROUSEL / ''
    media_count INT NOT NULL DEFAULT 0,                -- 純文字=0、有媒體>=1
    post_created_at TIMESTAMPTZ,                       -- 原生解析 IG 'Z' 與 Threads '+08:00' ISO 8601

    -- 收藏來源與時間精度（涵蓋 IG month_estimated、Threads sequence_estimated 與共用 exact_observed）
    source_liked BOOLEAN NOT NULL DEFAULT TRUE,
    source_saved BOOLEAN NOT NULL DEFAULT FALSE,
    liked_month VARCHAR(7),                            -- YYYY-MM（IG 回溯專屬）
    saved_month VARCHAR(7),                            -- YYYY-MM（IG 回溯專屬）
    collection_precision VARCHAR(24) NOT NULL DEFAULT 'exact_observed'
        CHECK (collection_precision IN ('exact_observed', 'month_estimated', 'sequence_estimated')),
    collected_sort_key VARCHAR(80) NOT NULL DEFAULT '', -- 支援 ISO 時間、YYYY-MM-00T...#NNNNNN、seq#%010d
    collected_at TIMESTAMPTZ,

    -- 互動指標、平台擴充徽章與 AI／媒體理解管線狀態
    like_count INT,                                    -- 按讚數（不提供時為 NULL）
    repost_count INT,                                  -- 轉發數
    quote_count INT,                                   -- 引用數
    thread_parts INT NOT NULL DEFAULT 1,               -- 合併串文總則數（Threads / X Thread）
    thread_checked BOOLEAN NOT NULL DEFAULT FALSE,     -- 是否已檢查回覆串
    platform_metadata JSONB NOT NULL DEFAULT '{}'::jsonb, -- 各網站輕量擴充屬性（如 {"duration_sec":754}, {"reading_time_min":6}, {"stars":4200,"lang":"TypeScript"}）
    understanding_status VARCHAR(24) NOT NULL DEFAULT 'not_applicable'
        CHECK (understanding_status IN ('pending', 'completed', 'empty', 'failed', 'not_applicable')),
    ai_status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (ai_status IN ('pending', 'basic_done', 'enriched_done', 'failed')),

    -- 9 個代表縮圖欄位 + GCS 雙尺寸路徑（對齊 IG v2.1 §7.3 & Threads v3.1 §7.3，完成態統一為 'done'）
    thumbnail_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (thumbnail_status IN ('pending', 'done', 'missing', 'failed')),
    thumbnail_gcs_path TEXT,                           -- thumbs/{platform}/{safe_key}_480w.webp
    preview_gcs_path TEXT,                             -- previews/{platform}/{safe_key}.webp (≤1600px)
    thumbnail_width INT,                               -- 壓縮圖實際寬度 px（防前端 CLS 版面跳動）
    thumbnail_height INT,                              -- 壓縮圖實際高度 px
    thumbnail_bytes INT,                               -- 壓縮原圖位元組數
    thumbnail_content_type VARCHAR(64) NOT NULL DEFAULT '', -- image/webp 或 image/jpeg
    is_representative_only BOOLEAN NOT NULL DEFAULT FALSE,  -- 對應 thumbnail_is_representative_only
    thumbnail_attempts INT NOT NULL DEFAULT 0,
    thumbnail_fetched_at TIMESTAMPTZ,

    -- 分類、AI 摘要、公開展示權限與個人整理狀態
    category_id INT REFERENCES categories(id),
    summary TEXT NOT NULL DEFAULT '',
    visibility VARCHAR(16) NOT NULL DEFAULT 'public'
        CHECK (visibility IN ('public', 'private')),   -- 'public'=未登入展示色卡與摘要；'private'=未登入完全隱藏
    status VARCHAR(24) NOT NULL DEFAULT 'inbox'
        CHECK (status IN ('inbox', 'actionable', 'reference', 'archived')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    user_note TEXT NOT NULL DEFAULT '',                -- 對應 Muse items.note
    is_user_locked BOOLEAN NOT NULL DEFAULT FALSE,     -- 對應 category_custom 或網站手動編輯鎖定

    -- 雙軌搜尋索引文字（公開 vs 私人徹底隔離）
    public_search_text TEXT NOT NULL DEFAULT '',       -- title + 作者 + domain + 分類 + 標籤 + summary
    private_search_text TEXT NOT NULL DEFAULT '',      -- public + raw_text + caption + transcript + OCR + note

    -- 上游同步水位與時間戳
    upstream_updated_at BIGINT,                        -- 記錄 Muse items.updated_at (ms)，供回傳 recordExternalPush
    last_reviewed_at TIMESTAMPTZ,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- 冪等唯一鍵與跨平台通用媒體語意約束（相容 D2/D3 且不綁死特定網站名稱）
    CONSTRAINT uq_collection_platform_external UNIQUE (platform, external_id),
    CONSTRAINT chk_media_semantics CHECK (
        (media_type = 'TEXT_ONLY' AND media_count = 0)
        OR (media_type <> 'TEXT_ONLY' AND media_count >= 1)
    )
);

-- 3. 長內文、離線閱讀快照與媒體理解冷資料表（對齊 Threads v3.1 14 欄並擴充 Markdown 與深層結構，僅管理員可 JOIN）
CREATE TABLE collection_item_contents (
    item_id BIGINT PRIMARY KEY REFERENCES collection_items(id) ON DELETE CASCADE,
    content_format VARCHAR(16) NOT NULL DEFAULT 'plain'
        CHECK (content_format IN ('plain', 'markdown')), -- 技術 Blog / 網頁書籤可存淨化 Markdown 供離線閱讀防死鏈 (Link Rot)
    raw_text TEXT NOT NULL DEFAULT '',                 -- Threads/X 合併後全文 或 網頁離線正文（上限 100,000 字）
    root_text TEXT NOT NULL DEFAULT '',                -- 首篇原文（上限 20,000 字）
    caption TEXT NOT NULL DEFAULT '',                  -- IG Caption / 網頁原始 Meta Description（上限 20,000 字）
    media_summary TEXT NOT NULL DEFAULT '',            -- 媒體敘事摘要（上限 6,000 字）
    transcript TEXT NOT NULL DEFAULT '',               -- IG Reels / YouTube 逐字稿（上限 30,000 字）
    transcript_truncated BOOLEAN NOT NULL DEFAULT FALSE,
    location_name VARCHAR(255) NOT NULL DEFAULT '',
    on_screen_text JSONB NOT NULL DEFAULT '[]'::jsonb, -- 對齊 N1 DB 實際型別：JSON 字串陣列（最多 50 條）
    saved_collections JSONB NOT NULL DEFAULT '[]'::jsonb, -- 上游收藏夾清單（IG 珍藏夾 / YouTube 播放清單 / 書籤資料夾）
    hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
    mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
    extracted_urls JSONB NOT NULL DEFAULT '[]'::jsonb, -- 內文引用外部連結陣列（供跨收藏知識關聯）
    extracted_entities JSONB NOT NULL DEFAULT '[]'::jsonb, -- 關鍵實體陣列
    extra_payload JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 各平台深層結構（如 YouTube 時間軸章節 Chapters、X 引用原推文物件）
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. 標籤與多對多關聯表（origin 通用化為 source_collection 以涵蓋 IG 珍藏夾、書籤資料夾與播放清單）
CREATE TABLE tags (
    id SERIAL PRIMARY KEY,
    name VARCHAR(64) NOT NULL UNIQUE,
    origin VARCHAR(24) NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai', 'user', 'source_collection'))
);

CREATE TABLE collection_item_tags (
    item_id BIGINT NOT NULL REFERENCES collection_items(id) ON DELETE CASCADE,
    tag_id INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, tag_id)
);

-- 5. 網站設定與每日回顧快取表
CREATE TABLE app_settings (
    key VARCHAR(64) PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. 外部推送與收集匯入稽核日誌表
CREATE TABLE sync_import_logs (
    id BIGSERIAL PRIMARY KEY,
    endpoint VARCHAR(64) NOT NULL,                     -- import / thumbnail / ingest / quick_url
    platform VARCHAR(32),
    ingest_source VARCHAR(32) NOT NULL DEFAULT 'muse',
    received_count INT NOT NULL DEFAULT 0,
    upserted_count INT NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL,                       -- success / partial / failed
    error_detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 效能、公開權限過濾、跨來源去重與雙軌搜尋索引
CREATE INDEX idx_items_platform_status ON collection_items (platform, status);
CREATE INDEX idx_items_visibility_status ON collection_items (visibility, status);
CREATE INDEX idx_items_category ON collection_items (category_id);
CREATE INDEX idx_items_canonical_url ON collection_items (canonical_url) WHERE canonical_url <> '';
CREATE INDEX idx_items_thumbnail_pending ON collection_items (platform, thumbnail_status)
    WHERE thumbnail_status IN ('pending', 'failed');
CREATE INDEX idx_items_ai_pending ON collection_items (ai_status, imported_at)
    WHERE ai_status = 'pending';
CREATE INDEX idx_items_sort_collected ON collection_items (platform, collected_sort_key DESC, id DESC);
CREATE INDEX idx_items_sort_posted ON collection_items (post_created_at DESC NULLS LAST, id DESC);
CREATE INDEX idx_items_public_trgm ON collection_items USING GIN (public_search_text gin_trgm_ops);
CREATE INDEX idx_items_private_trgm ON collection_items USING GIN (private_search_text gin_trgm_ops);
```

### 3.3 Muse SQLite (`v2.1` / `v3.1`) → Neon PostgreSQL 欄位差異與轉換對照表

為確保開發 API 時零歧義，以下明列所有跨庫轉型細節（完全對應 [`db-schema-crosscheck.md`](../upstream/db-schema-crosscheck.md) 結論）：

| Muse SQLite 欄位 / 項目 | IG `v2.1` 現況 | Threads `v3.1` 現況 | Neon PostgreSQL 入庫轉換規則 |
| :--- | :--- | :--- | :--- |
| `categories` 對映 (**D1**) | 本地 `id` 4–8 為台北／金融／娛樂／健身／髮型 | 本地 `id` 4–8 為健身／髮型／台北／金融／娛樂 | **禁止傳遞或使用本地 `category_id`**。API 依 `category_slug` 查 `categories.id`；若遇 Threads 自訂分類（如 `custom-*`）不存在，自動 `INSERT` 新分類列（`sort_order = 100`）。 |
| `items.media_id` | `TEXT UNIQUE` | `TEXT UNIQUE` | 映射至 `collection_items.external_id`，與 `platform` 組成複合唯一鍵。 |
| `items.author_id` | 無此欄 | `TEXT DEFAULT ''` | 映射至 `collection_items.author_external_id`（IG 缺省時填 `''`）。 |
| `media_type` / `media_count` (**D2/D3**) | 預設 `''` / `1`（恆 `>= 1`） | 預設 `'TEXT_ONLY'` / `0`（非純文字 `>= 1`） | 原值保留並通過 `chk_media_semantics` 約束檢查。 |
| `collection_precision` | `'month_estimated'` / `'exact_observed'` | `'sequence_estimated'` / `'exact_observed'` | 三值皆合法寫入；注意跨平台混排時可優先以 `COALESCE(collected_at, post_created_at)` 排序，單平台分頁內則可直接使用 `collected_sort_key DESC` 精確重現收藏順序。 |
| `post_created_at` | ISO 8601 `...Z` | ISO 8601 `...+08:00` | PostgreSQL `TIMESTAMPTZ` 原生同時支援 `Z` 與 `+08:00` 解析為統一 UTC 時間點（空字串則轉為 `NULL`）。 |
| `items.retry_count` (**D5**) | `INTEGER DEFAULT 0` | 無此欄（IG 專屬） | 屬 Muse 內部媒體理解重試計數，外部網站不需儲存（API Schema 設為選填忽略）。 |
| `thumbnail_status` | `pending / done / missing / failed` | `pending / done / missing / failed` | 四態同名對齊；注意當只有文字先推而圖片檔案尚未上傳至 GCS 時，若 Muse 傳來 `done` 但網站 `preview_gcs_path IS NULL`，網站暫維持 `pending` 直到 `/thumbnail` 圖檔實際入桶後才標為 `done`。 |
| `item_contents.on_screen_text` (**N1**) | DB 為 `'[]'`（規格文字誤植 `''`） | DB 與規格皆為 `'[]'` | API Zod Schema 同時兼容接收 `string[]`、`JSON 字串 '[]'` 或空字串 `''`（空字串自動正規化為 `[]` 存入 `JSONB`）。 |
| 毫秒時間戳 (`updated_at` 等) | `INTEGER` (Epoch ms) | `INTEGER` (Epoch ms) | `new Date(ms)` 轉 `TIMESTAMPTZ`；另將 `items.updated_at` 原整數存於 `upstream_updated_at` 供水位對帳回傳。 |

### 3.4 冪等合併與防覆蓋規則 (Idempotent Upsert Rules)

後端收到 Muse `POST` 更新已存在之 `(platform, external_id)` 時，**必須**遵守以下四條資料保護不變量：

1. **人工鎖定保護 (`is_user_locked`)**：
   - 若網站資料庫中 `existing.is_user_locked === true`，則**忽略**上游傳來的 `category_slug`、`tags`、`visibility`、`status`、`is_read`、`is_starred`、`note`（以及手動編輯過的 `title`／`summary`）；若網站尚未鎖定且 Muse 傳來 `category_custom === true`（或 `1`），則同步寫入並將網站設為 `is_user_locked = true`。
   - **新項目預設可見度繼承**：首次匯入若未顯式指定 `visibility`，自動繼承目標分類之 `categories.is_public`（分類為私密時預設 `visibility = 'private'`，分類為公開時預設 `'public'`）。
2. **全文只增不減保護（對齊 Threads v3.1 第 7.2 節）**：
   - 更新 `collection_item_contents.raw_text` 時，若 `LENGTH(incoming.raw_text) < LENGTH(existing.raw_text)` 且非強制重建旗標（`force_rebuild_text = true`），保留既有較長之完整串文或離線正文，防止單次抓取殘缺截斷長文。
3. **雙來源與排序鍵單向升級（對齊 IG v2.1 第 7.7 節）**：
   - `source_liked` 與 `source_saved` 採邏輯 `OR` 合併（只增不減）；`liked_month`／`saved_month` 首次寫入後不覆寫；`collection_precision` 可由 `month_estimated`／`sequence_estimated` 升級為 `exact_observed`，絕不反向降級。
4. **文字與縮圖脫鉤保護**：
   - 文字批次匯入 `/import` 絕不清空已入桶的 `thumbnail_gcs_path` 與 `preview_gcs_path`；僅當上游回報 `thumbnail_status = 'missing'` 且網站無圖時同步更新為 `missing`（對應 Threads 本地純文字預篩成果）。
5. **通用欄位自動推導（Auto-Derivation for Muse & External Sources）**：
   - 當 Muse 推送未帶 `v1.2.0` 新增之通用欄位時，Adapter 自動無損補齊：`ingest_source = 'muse'`、`canonical_url = normalizeUrl(url)`、`domain = extractDomain(url)`、`title = ''`，並依 `platform` 自動對應 `content_archetype`（`instagram` → `'visual'`、`threads` / `x` → `'microblog'`、`youtube` → `'video'`、`web` → `'article'`、`github` → `'repo'`）。

---

## 4. 圖片處理與 GCS 私有儲存管線 (Image Storage Pipeline)

對齊 IG v2.1 第 8.6 節與 Threads v3.1 第 13.5 節「一次抓取、雙邊共用」規範：

1. **Muse 端前置規格**：
   - Muse 透過備援路徑抓下簽名圖片後，在共用存檔（`ig-collection-thumbnails/`、`threads-collection-thumbnails/`）已壓縮至 **長邊 ≤ 1600px、WebP（或 JPEG）品質 82**、單檔 **≤ 2.5 MB**，且 Threads 已在本地預篩掉純文字無連結貼文（直接標 `missing`，不傳圖）。
2. **Cloud Run (`sharp`) 雙尺寸入庫與安全物件鍵規範**：
   - **步驟 0（GCS Object Key 安全正規化）**：若 `external_id` 符合純英數安全字元 `^[A-Za-z0-9_-]{1,80}$`（如 IG / Threads `media_id`、YouTube `video_id`、X `tweet_id`），直接作為 `safe_key`；若含斜線或特殊字元（如 GitHub `owner/repo` 或長 URI），自動轉換為 `sha256(external_id).slice(0, 24)`，杜絕路徑穿越或目錄層級錯亂，並一律以資料庫記錄之 `thumbnail_gcs_path`／`preview_gcs_path` 為讀取依據。
   - **步驟 1（檔頭校驗）**：使用 `sharp(buffer).metadata()` 讀取真實二進位寬高與格式（僅允許 `webp`、`jpeg`、`png`），拒絕超過 2.5 MB 或長邊 > 1600px 之違規檔案，並以實測 `width`、`height` 寫入資料庫。
   - **步驟 2（寫入預覽大圖 `preview`）**：統一存為私有 GCS `previews/{platform}/{safe_key}.webp`（若傳入為 JPEG 則以 WebP quality 82 轉存）。
   - **步驟 3（切出列表卡片小圖 `thumb`）**：以 `sharp(buffer).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 80 })` 產生約 **35–60 KB** 的輕量縮圖，上傳至 `thumbs/{platform}/{safe_key}_480w.webp`。
   - **步驟 4（更新狀態）**：更新 `collection_items` 之 `thumbnail_status = 'done'`、`thumbnail_width`、`thumbnail_height`、`thumbnail_bytes`、`thumbnail_content_type = 'image/webp'`、`is_representative_only`、`thumbnail_fetched_at`。
3. **GCS 私有讀取與瀏覽器快取最佳化**：
   - Bucket 權限：開啟 **Uniform bucket-level access** 與 **Prevent public access**。
   - Cloud Run 服務帳號具備 `roles/storage.objectAdmin` 與 `roles/iam.serviceAccountTokenCreator`。
   - 當管理員本人登入瀏覽列表時，伺服器批次產生 `thumbs/...` 的 **GCS V4 Signed URL**（有效期限 `3600` 秒，並將簽章基準時間對齊 30 分鐘時間窗 `floor(now / 1800s) * 1800s`，讓同一張圖在 30 分鐘內重整頁面時網址完全相同，直接命中瀏覽器本地快取 `Browser Cache`！）。

---

## 5. Meta Muse 推送 API 合約規格 (Push API Contract)

完美銜接 Muse 雙空間已實作的 `listExternalPushQueue`、`thumbnailManifest` 與 `recordExternalPush` 三支 Actions。

所有 `/api/v1/collections/*` 端點均採用**預設單一 Bearer API Key 驗證（相容 Meta Muse 單金鑰安全儲存 Secret Store）**，並向下相容選填之 HMAC-SHA256 簽章：
- **[必填]** `Authorization: Bearer <MUSE_IMPORT_API_KEY>`（採 `crypto.timingSafeEqual` 常數時間比對）
- **[選填]** `X-Muse-Timestamp: <Unix 秒數>`（與伺服器時間誤差超過 ±300 秒即拒絕，防重放攻擊 Replay Attack）
- **[選填]** `X-Muse-Signature: sha256=<HMAC_SHA256(MUSE_WEBHOOK_HMAC_SECRET, timestamp + "." + rawBody)>`（`multipart` 請求簽署 `timestamp + "." + metadataJsonString`；`GET` 請求簽署 `timestamp + "."`）
  > 註：預設不強制要求 HMAC Header（即使環境變數仍留有舊 `MUSE_WEBHOOK_HMAC_SECRET` 亦直接放行合法 Bearer 請求）；僅當請求主動附帶簽章 Header 且伺服器設有 `MUSE_WEBHOOK_HMAC_SECRET`，或顯式設定 `MUSE_REQUIRE_HMAC=true` 時才執行 HMAC 校驗。

### 5.1 批次文字與中繼資料推送：`POST /api/v1/collections/import`

直接接收 `listExternalPushQueue` 撈出的增量列（建議每批 `50–100` 則 JSON）：

```json
{
  "platform": "threads",
  "sync_batch_id": "threads-20261213-2230",
  "items": [
    {
      "media_id": "180394827162534",
      "url": "https://www.threads.net/@example/post/DDx123",
      "author_username": "example",
      "author_name": "Example Author",
      "author_id": "592837461",
      "post_type": "text",
      "media_type": "TEXT_ONLY",
      "media_count": 0,
      "post_created_at": "2026-12-12T21:15:00+08:00",
      "collected_sort_key": "seq#0000001520",
      "collection_precision": "sequence_estimated",
      "category_name": "AI／Agent／開發工具",
      "category_slug": "ai-agent-devtools",
      "category_custom": 0,
      "tags": ["Agent架構", "Drizzle"],
      "summary": "解析多空間 SQLite 正規化與外部 PostgreSQL 水位同步設計要點。",
      "status": "reference",
      "is_read": 0,
      "is_starred": 0,
      "note": "",
      "ai_status": "enriched_done",
      "like_count": 128,
      "repost_count": 14,
      "quote_count": 3,
      "thread_parts": 4,
      "thread_checked": 1,
      "thumbnail_status": "missing",
      "is_representative_only": 0,
      "updated_at": 1797258600000,
      "content": {
        "raw_text": "首篇段落...\n\n---\n\n作者續文第 2 則...",
        "root_text": "首篇段落...",
        "caption": "首篇段落...",
        "hashtags": [],
        "mentions": [],
        "location_name": "",
        "media_summary": "",
        "transcript": "",
        "transcript_truncated": 0,
        "on_screen_text": [],
        "saved_collections": [],
        "extracted_urls": [],
        "extracted_entities": ["SQLite", "PostgreSQL", "Drizzle ORM"]
      }
    }
  ]
}
```

**成功回應 (`200 OK`) — 直接供 Muse 回餵 `recordExternalPush({ results })`**：
```json
{
  "ok": true,
  "received": 1,
  "upserted": 1,
  "results": [
    {
      "media_id": "180394827162534",
      "ok": true,
      "pushed_item_updated_at": 1797258600000,
      "needs_thumbnail_upload": false
    }
  ]
}
```
> 註：若某則在 Muse 端 `thumbnail_status === 'done'`，但網站端 `preview_gcs_path` 尚為空，回應中 `needs_thumbnail_upload` 會回傳 `true`，提示 Muse 緊接著呼叫 `5.2` 上傳該張縮圖並寫入 `thumbnail_pushed_at`！

### 5.2 單則代表縮圖推送：`POST /api/v1/collections/thumbnail`

供 Muse 針對 `needsThumbnailPush === true` 的項目逐張上傳已壓縮圖檔，採用 `Content-Type: multipart/form-data`：

- 表單欄位 `metadata`（JSON 字串，對齊 `thumbnailManifest` 輸出）：
  ```json
  {
    "platform": "instagram",
    "media_id": "DeTCucdFARv",
    "category_slug": "karina-aespa",
    "thumbnail_status": "done",
    "width": 1200,
    "height": 1600,
    "bytes": 626688,
    "content_type": "image/webp",
    "is_representative_only": true,
    "fetched_at": 1797255000000
  }
  ```
- 表單欄位 `file`：二進位圖檔（`image/webp` 或 `image/jpeg`，≤ 2.5 MB，長邊 ≤ 1600px）。
- 成功回應 (`200 OK`)：`{ "ok": true, "media_id": "DeTCucdFARv", "thumbnail_pushed_at": 1797258650000 }`（可直接寫回 `recordExternalPush`）。

### 5.3 待補縮圖清單查詢：`GET /api/v1/collections/pending-thumbnails?platform=instagram&limit=100`

供對帳或斷點續傳查詢網站端目前哪些 `media_id` 尚未擁有 GCS 縮圖檔（`thumbnail_status IN ('pending', 'failed')`），避免重傳已 `done` 的圖檔。

### 5.4 多網站通用收集 API 與「快速貼網址」漸進豐富化預留設計（Universal Ingest & Quick-Add URL）

為支援未來納入 **一般網頁書籤、技術 Blog、X (Twitter)、YouTube**，同時兼顧「外部 API 自動打入」與「管理員在後台直接貼一個 URL 就能輕鬆收藏（不必手動填一堆欄位，也不強迫 MVP 綁死付費 AI）」：

1. **預留通用收集端點：`POST /api/v1/ingest`**
   - **驗證方式（分級授權）**：支援已登入管理員 `HttpOnly` Session Cookie（供站內「快速貼網址 Quick-Add Bar」呼叫）或獨立環境變數 `INGEST_API_TOKEN` Bearer Token（供 iOS 捷徑、瀏覽器書籤小工具 Web Clipper 或外部爬蟲呼叫，免算複雜 HMAC，但權限嚴格限制僅能新增／補充未鎖定項目）。
   - **極簡最小請求（僅需一個 `url` 即可入庫）**：
     ```json
     {
       "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
       "visibility": "public",
       "category_slug": "ai-agent-devtools",
       "tags": ["Next.js"],
       "note": "選填個人筆記"
     }
     ```
   - **URL 自動識別與正規化（`url-normalizer.ts`）**：
     - 自動剝除 `utm_*`、`fbclid`、`igsh`、`si` 等追蹤參數產出 `canonical_url` 與 `domain`。
     - 自動辨識已知網站提取 `(platform, external_id, content_archetype)`：
       - `youtube.com` / `youtu.be` → `platform = 'youtube'`, `external_id = videoId`, `content_archetype = 'video'`
       - `x.com` / `twitter.com` → `platform = 'x'`, `external_id = statusId`, `content_archetype = 'microblog'`
       - `instagram.com` → `platform = 'instagram'`, `external_id = shortcode`, `content_archetype = 'visual'`
       - `threads.net` / `threads.com` → `platform = 'threads'`, `external_id = postCode`, `content_archetype = 'microblog'`
       - `github.com/{owner}/{repo}` → `platform = 'github'`, `external_id = owner/repo`, `content_archetype = 'repo'`
       - 其餘技術 Blog 與一般網頁 → `platform = 'web'`, `external_id = sha256(canonical_url).slice(0, 24)`, `content_archetype = 'article'`

2. **三段式漸進豐富化（3-Tier Progressive Enrichment — 解決「直接貼網址很麻煩 vs. 是否導入 AI」的兩難）**
   - **Tier 0（MVP 零 AI 成本保底 — HTML OpenGraph / oEmbed 自動解析）**：
     - 貼上網址當下，後端無須任何 LLM API Key，直接透過輕量 HTTP `fetch` 解析目標網頁的 **OpenGraph (`og:title`, `og:description`, `og:image`, `og:site_name`)** 或 **YouTube / X 官方免費 `oEmbed` 端點**。
     - 0.5 秒內自動填妥 `title`、`author_name`、基礎簡介（暫存於 `caption` / `summary`）並下載 `og:image` 經 `sharp` 轉存私有 GCS，標記 `status = 'inbox'`、`ai_status = 'pending'`——**使用者只需貼網址按 Enter，完全不必手動輸入標題與摘要**。
   - **Tier 1（外部算力／Muse 佇列補齊 — 零額外 API 帳單）**：
     - 預留 `idx_items_ai_pending` 索引（`WHERE ai_status = 'pending'`），可由外部排程或 Meta Muse 定期拉取待處理佇列，跑完深度繁中摘要與分類後寫回 `ai_status = 'enriched_done'`。
   - **Tier 2（選配站內輕量 AI 自動摘要與歸類 — 按需啟用）**：
     - 若環境變數配置選填之 `GEMINI_API_KEY`（如 Gemini Flash 極低成本模型），貼上網址入庫後可在背景自動抽取網頁正文（儲存乾淨 Markdown 至冷表防死鏈），並讀取 `categories.description` 自動完成繁中重點摘要、主分類歸類與標籤建議。

---

## 6. Next.js 專案目錄規劃與前端介面設計 (Next.js App Architecture & UI)

### 6.1 建議新建專案目錄結構

```text
likestash/
├── docs/                               # 架構規格書與上游 SQLite 對帳基準文件
│   ├── architecture/                   # 網站主架構與資料庫規格書
│   └── upstream/                       # Meta Muse 雙空間規格、對帳報告與 SQLite DDL
├── Dockerfile                          # Multi-stage build (支援 sharp 與 Next.js standalone)
├── drizzle.config.ts                   # Drizzle Kit 連線 Neon 設定
├── next.config.ts                      # 設定 output: 'standalone'
├── package.json
├── drizzle/                            # SQL Migration 歷史檔
└── src/
    ├── app/
    │   ├── layout.tsx                  # 全域深淺色主題、Firebase Auth Provider
    │   ├── page.tsx                    # 首頁：跨平台收藏總覽（依登入態決定 SSR 熱表欄位）
    │   ├── login/page.tsx              # 管理員 Google 登入頁
    │   └── api/
    │       ├── auth/session/route.ts   # Firebase ID Token 換發 HttpOnly Session Cookie
    │       ├── items/[id]/content/route.ts # 管理員展開單則時 Lazy Load 冷資料表 (對齊 getItemContent)
    │       └── v1/
    │           ├── collections/        # Meta Muse MVP 專用推送合約 (Bearer Key + 選填 HMAC)
    │           │   ├── import/route.ts # 接收 Muse listExternalPushQueue 批次文字 Upsert
    │           │   ├── thumbnail/route.ts # 接收 Muse 圖檔 + sharp 雙尺寸轉存 GCS
    │           │   └── pending-thumbnails/route.ts
    │           └── ingest/             # 預留：多網站通用收集端點 (X / YouTube / 技術 Blog / Web)
    │               └── route.ts
    ├── actions/
    │   └── collection-actions.ts       # 管理員單則更新 (含公開/私密切換)、批次整理、快速貼網址、匯出 Markdown
    ├── components/
    │   ├── CollectionWorkspace.tsx     # 首頁互動狀態與篩選路由協調容器
    │   ├── LoginForm.tsx               # 管理員 Google OAuth 登入卡片 (接收 SSR 執行期 Firebase 組態)
    │   ├── PlatformTabs.tsx            # 平台與內容形態切換列 (全部 / IG / Threads + 來源與版型篩選)
    │   ├── FilterBar.tsx               # 主分類膠囊 (依登入態過濾 is_public) + Top 標籤 + 可見度/狀態篩選 + 搜尋框
    │   ├── QuickAddUrlModal.tsx        # 管理員一鍵貼網址入庫彈窗 (自動抓 OG/oEmbed 預覽)
    │   ├── DailyReviewBanner.tsx       # 每日歷史回顧精選 2 則（僅管理員登入顯示）
    │   ├── CardWallView.tsx            # 視覺卡片牆（visual / video 原型，利用 thumbnail_width/height 零 CLS）
    │   ├── ListView.tsx                # 高密度知識清單（microblog / article / repo 原型，支援標題+網域+摘要）
    │   ├── ItemDetailDrawer.tsx        # 側邊抽屜：登入懶載入 1600px 大圖、完整串文/離線 Markdown、逐字稿與筆記編輯
    │   └── BulkActionBar.tsx           # 底部浮動批次操作列（批次分類、批次設為公開/私密、預設略過星號、匯出 .md）
    ├── db/
    │   ├── index.ts                    # @neondatabase/serverless + drizzle 延遲初始化實例
    │   └── schema.ts                   # 第 3.2 節對應之 Drizzle Schema 定義
    └── lib/
        ├── auth.ts                     # Server-side 驗證 Session Cookie、ADMIN_EMAIL_ALLOWLIST 與 INGEST_API_TOKEN
        ├── muse-verify.ts              # Bearer Key 驗證器 (向下相容選填 HMAC-SHA256 時間戳簽章)
        ├── upsert-service.ts           # 統一冪等 Upsert 核心服務（強制五大資料保護不變量）
        ├── url-normalizer.ts           # URL 去追蹤參數、canonical_url 提取、SSRF 防護與平台/原型自動識別
        ├── og-parser.ts                # Tier 0 零 AI OpenGraph / oEmbed 輕量解析器
        ├── gcs.ts                      # GCS 安全鍵正規化、雙尺寸寫入與 30 分鐘時間窗 V4 Signed URL 簽發
        └── search.ts                   # PostgreSQL pg_trgm + ILIKE 多關鍵詞交集查詢與公開/私人 DTO 建構器
```

### 6.2 跨平台內容原型視覺與排序設計要點 (Archetype-Driven Adaptive UI)

1. **以 `content_archetype` 驅動檢視版型（免除每加新網站重寫 UI）**：
   - **`visual`（IG 圖文／Reels 等）**：支援一鍵切換**真封面卡片牆 (Card Wall)** 與清單模式；利用 `thumbnail_width` 與 `thumbnail_height` 預先撐開比例框（Zero CLS），無圖或未登入時顯示分類色卡。
   - **`microblog`（Threads、X 等）**：預設採用**文字摘要主視覺清單 (Text-First Rich List)**。當 `thumbnail_status === 'done'` 時於側邊呈現代表縮圖；純文字無媒體時滿版顯示摘要與 `thread_parts > 1` 的「串文共 N 則」徽章。
   - **`video`（YouTube 等）**：呈現 `title` 主標題、頻道名稱、16:9 比例預覽框（未登入顯示分類色卡與影片時長徽章 `platform_metadata.duration_sec`），展開抽屜可檢視逐字稿或時間軸章節。
   - **`article` / `repo`（技術 Blog、一般網頁書籤、GitHub 等）**：醒目呈現 `title` 主標題、`domain` 來源網域膠囊與 AI `summary`（附閱讀分鐘數或 Repo 星數徽章），管理員展開抽屜可直接以 `markdown` 渲染離線正文快照。
2. **「代表縮圖」誠實標示**：
   - 凡 `is_representative_only === true`（IG 輪播或 Threads 多圖），縮圖右下角固定顯示半透明膠囊 **`代表縮圖 · 1/{media_count}`**；展開詳情抽屜時附註：「多圖／輪播貼文僅收錄單張代表縮圖，完整內容請點擊開啟原貼文」。
3. **跨平台排序策略**：
   - **單一平台分頁（僅看 IG 或僅看 Threads）**：預設依 `collected_sort_key DESC, id DESC` 排序，100% 忠實重現該平台的收藏先後順序。
   - **跨平台合併分頁（全部平台）**：因 IG 回溯鍵為 `YYYY-MM-00T...` 而 Threads 回溯鍵為 `seq#0000001520` 字首格式不同，跨平台混排時預設以 `COALESCE(collected_at, post_created_at, imported_at) DESC` 時間軸呈現，並支援切換「依貼文發布日排序」。

---

## 7. Google Cloud + Neon + Firebase 部署檢核表 (Deployment Checklist)

完整手把手圖文欄位對照請參閱獨立部署指南 [`docs/DEPLOYMENT.md`](../DEPLOYMENT.md)；核心上線順序如下（採用「先建專屬服務帳號」以消除新建專案尚未開通 Cloud Run 時找不到預設 `-compute@` 服務帳號的順序死結）：

1. **建立 Neon PostgreSQL 資料庫**：
   - 於 Neon 建立專案（建議選擇 `ap-southeast-1`），複製 Pooled `DATABASE_URL`，執行 `pnpm db:migrate` 建立第 3.2 節資料表、`chk_media_semantics` 約束與 `pg_trgm` 索引。
2. **設定 Firebase Authentication**：
   - 建立 Firebase／GCP 專案 → 開啟 **Google 登入提供者 (Google Sign-In Provider)**，取得 Web App 公開組態 JSON。
3. **先自建專屬服務帳號 `likestash-runner`、私有 GCS Bucket 與 Secret Manager**：
   - 於 **IAM → Service Accounts** 建立 `likestash-runner`，一次授予 `Storage Object Admin`（讀寫縮圖）、`Service Account Token Creator`（簽發 V4 Signed URL）與 `Secret Manager Secret Accessor`（讀取機密）三項角色。
   - 建立 `asia-east1`（台灣）私有 GCS Bucket（勾選 **Enforce public access prevention** 與 **Uniform**）。
   - 於 **Secret Manager** 建立必填之 `DATABASE_URL` 與 `MUSE_IMPORT_API_KEY`（`MUSE_WEBHOOK_HMAC_SECRET` 為選填）。
4. **部署至 Cloud Run（對齊新版 Console UI 選項）**：
   - 來源連接 GitHub `main` 分支 `Dockerfile`，區域選 `asia-east1`。
   - 外層設定：**`Authentication`** 選 **`Allow public access`**、**`Billing`** 選 **`Request-based`**（僅請求期間計費）、**`Service scaling`** 選 **`Auto scaling`（Min `0` / Max `3`）**、**`Ingress`** 選 **`All`**。
   - 展開 **`Containers, Networking, Security`**：`Containers` 分頁設定 `512 MiB` 記憶體、填入一般環境變數（`GCS_BUCKET_NAME`、`ADMIN_EMAIL_ALLOWLIST`、`NEXT_PUBLIC_FIREBASE_CONFIG`）並掛載 2 把必填 Secrets（`DATABASE_URL`、`MUSE_IMPORT_API_KEY`）；`Security` 分頁指定 `Service account` 為 `likestash-runner`。
5. **網域白名單與上游對接**：
   - 將 Cloud Run 產生的 `*.run.app` 網域加入 Firebase Auth **Authorized domains**，並將網址與單一 `MUSE_IMPORT_API_KEY` 填回上游 Meta Muse 雙空間安全儲存。

---

## 8. 版本歷史與變更記錄 (Changelog & Diff History)

| 版本 | 日期 | 修改重點 | 調整動機 / 對照說明 |
| :--- | :--- | :--- | :--- |
| `1.2.1` | 2026-12-15 | Meta Muse 推送驗證調整為預設單一 Bearer API Key（HMAC 改為選填 Optional） | 對齊 Meta Muse 安全儲存（Secret Store）單一金鑰託管注入機制：強制驗證 `Authorization: Bearer <MUSE_IMPORT_API_KEY>`，將 `MUSE_WEBHOOK_HMAC_SECRET`（`X-Muse-Timestamp` + `X-Muse-Signature`）改為選填向下相容（另支援 `MUSE_REQUIRE_HMAC=true` 強制模式），直接支援雲端自動排程同步。 |
| `1.2.0` | 2026-12-14 | 跨網站通用核心解耦、公開展示私密開關 (`visibility`) 與雙軌收集預留（100% 向下相容 Muse MVP） | ① 解除 `platform`、`chk_media_semantics`、`tags.origin` 硬編碼限制，無痛支援 X、YouTube、技術 Blog 與一般網頁書籤；② 熱表新增 `title`、`canonical_url`、`domain`、`ingest_source`、`content_archetype`、`platform_metadata JSONB`；③ 新增單筆 `visibility ('public' \| 'private')` 與分類 `categories.is_public`／`description`，兼顧對外公開展示架構與私人收藏隱私；④ 冷表新增 `content_format ('plain' \| 'markdown')` 與 `extra_payload JSONB` 支援網頁離線閱讀防死鏈；⑤ GCS 路徑加入 `safe_key` 正規化；⑥ 新增第 5.4 節 `/api/v1/ingest` 與「快速貼網址」三段式漸進豐富化（零 AI OG/oEmbed 保底 → 選配外部佇列或站內 AI） |
| `1.1.0` | 2026-12-13 | 全面對齊 IG `v2.1`、Threads `v3.1` 與 `db-schema-crosscheck.md` (`D1–D11`) | ① 跨庫分類對映改強制走 `category_slug` (`D1`)；② 補齊 `chk_media_semantics` 約束支援 Threads `TEXT_ONLY` + `media_count = 0` (`D2/D3`)；③ `collection_precision` 對齊 `'sequence_estimated'`；④ `thumbnail_status` 對齊 `'done'` 並補齊 9 欄縮圖 metadata 與 `ai_status`；⑤ 冷表補齊 `caption` 達 14 欄完全鏡像並兼容 `N1` `on_screen_text`；⑥ API 合約新增 `upstream_updated_at` 水位回傳，無縫接軌 Muse `listExternalPushQueue` 與 `recordExternalPush` |
| `1.0.0` | 2026-12-13 | 初版建立 | 對齊舊版 `ig-liked-space-design.md` (v1.8) 與 `threads-liked-space-spec.md` (v2.4)，確立 Next.js + Cloud Run + Neon PostgreSQL + GCS 私有桶 + Firebase Auth 全端架構 |
