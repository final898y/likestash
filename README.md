# 💖 LikeStash (`likestash`) — 跨平台個人知識收藏與策展網站
**(Cross-Platform Personal Knowledge Stash & Public Curation Showcase)**

![Next.js](https://img.shields.io/badge/Next.js-15%2B_App_Router-000000?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![Google Cloud Run](https://img.shields.io/badge/Google_Cloud_Run-Serverless-4285F4?logo=googlecloud&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/Neon-Serverless_PostgreSQL-00E599?logo=postgresql&logoColor=black)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-Type--Safe-C5F74F?logo=drizzle&logoColor=black)
![Google Cloud Storage](https://img.shields.io/badge/GCS-Private_Bucket-4285F4?logo=googlecloud&logoColor=white)
![Firebase Auth](https://img.shields.io/badge/Firebase_Auth-Google_OAuth-FFCA28?logo=firebase&logoColor=black)

> **LikeStash** 是一個採 **「外部合約相容、內部模型通用（Adapter Pattern over Generic Core）」** 設計的全端個人知識收藏與公開策展網站（Full-Stack Personal Knowledge Stash）。  
> **MVP 首階段**由上游 **Meta Muse** 雙空間定時主動推送（Active Push）**Instagram** 與 **Threads** 結構化中繼資料、AI 繁體中文摘要與預壓縮代表縮圖；底層資料庫與介面已同時預留無痛擴充 **一般網頁書籤（Web Bookmarks）、技術 Blog、X (Twitter)、YouTube** 等多元來源，並在後端查詢層嚴格實作**公開展示／私人版權雙軌分流（Server-Side Visibility & Copyright Tiering）**，方便對外公開展示系統架構與精選知識，同時完整保護個人私密收藏與版權素材。

---

## ✨ 核心特色 (Key Features)

- **🔄 跨平台正規化同步與多來源擴充核心 (Cross-Platform Sync & Extensible Core)**
  - **MVP 100% 原生相容** Meta Muse **IG 空間 (`v2.1`)** 與 **Threads 空間 (`v3.1`)** 正規化結構，以固定英文 `category_slug` 跨庫唯一對映主題分類與自訂分類（`custom-*`），並逐筆回傳毫秒級水位（`upstream_updated_at`）。
  - 底層解耦「內容平台 (`platform`)」、「收集管道 (`ingest_source`)」與「內容原型 (`content_archetype`)」，搭配 `title`、`canonical_url` 與 `platform_metadata JSONB`，無須改表即可擴充 **技術 Blog、一般網頁書籤、X (Twitter)、YouTube**。
- **🛡️ 伺服器端公開展示／私人版權雙重隔離 (Server-Side Visibility & Copyright Tiering)**
  - **未登入訪客（公開展示模式 Public Showcase Mode）**：僅讀取 `visibility = 'public'` 且所屬分類 `is_public = true` 之熱資料表（Hot Table），渲染標題、**主題分類色卡（Category Color Cards）**、AI 繁中摘要、標籤、來源網域與原文連結；嚴禁 `JOIN` 冷資料表，不外洩任何私密書籤、私有原圖或版權長文，適合對外展示個人知識庫架構設計。
  - **管理員本人（私人完整模式 Admin Mode）**：透過 Firebase Google OAuth 換發 `HttpOnly` Session Cookie 並比對 `ADMIN_EMAIL_ALLOWLIST` 白名單，解鎖全部私密收藏、GCS 私有代表縮圖、合併完整串文／網頁離線 Markdown、逐字稿（Transcript）、畫面文字（OCR）與一鍵貼網址入庫功能。
- **🖼️ 私有雙尺寸圖片管線與快取最佳化 (Dual-Size Private Image Pipeline)**
  - 圖檔儲存於強制關閉公開存取（`Prevent public access`）的私有 GCS 儲存桶（Private Bucket），物件鍵經 `safe_key` 安全正規化。
  - 後端透過 `sharp` 校驗二進位檔頭，自動轉存 `≤ 1600px` 預覽大圖（Preview）與 `480w` 輕量列表縮圖（Thumbnail WebP，約 35–60 KB）。
  - 簽發 **GCS V4 簽署網址（V4 Signed URL）** 時採用 **30 分鐘時間窗對齊（Time-Bucketed Signing）**，確保重整頁面時直接命中瀏覽器本地快取（Browser Cache），並透過實測寬高預留容器比例實現**零版面跳動（Zero CLS, Cumulative Layout Shift）**。
- **📱 內容原型驅動的自適應介面 (Archetype-Driven Adaptive UI)**
  - 以 `content_archetype`（`visual` / `microblog` / `video` / `article` / `repo`）驅動卡片版型，免除每新增一個網站就重寫前端頁面的成本。
  - **視覺圖影（如 IG）** 支援 4:5 真封面卡片牆切換；**微網誌（如 Threads / X）** 採用文字摘要主視覺清單與串文徽章；**影音／技術文章（如 YouTube / Blog / Web）** 醒目呈現主標題、網域／頻道與時長／閱讀時間徽章。
- **⚡ 雙軌收集管道與三段式漸進豐富化預留 (Dual Ingestion & Progressive Enrichment)**
  - 除 Muse 主動推送 API 外，預留通用收集端點 `POST /api/v1/ingest` 與站內「快速貼網址（Quick-Add URL）」。
  - 採**零 AI 保底漸進設計**：貼上網址當下先以免費 HTML OpenGraph / `oEmbed` 秒抓標題與縮圖入庫（免手動填寫、免綁死付費 AI），後續可彈性由外部 Muse／佇列或選配站內輕量 LLM 補齊深度摘要與自動歸類。
- **🔍 雙軌全文檢索與防覆蓋冪等保護 (Dual-Track Trigram Search & Idempotent Upsert)**
  - 基於 PostgreSQL `pg_trgm` GIN 索引分離 `public_search_text` 與 `private_search_text`（嚴格搭配 `visibility` 過濾）。
  - 內建五大資料不變量保護：**人工鎖定防覆蓋（含 `visibility` 鎖定）**、**合併串文／離線正文只增不減**、**收藏來源與時間精度單向升級**、**文字與縮圖狀態脫鉤保護**、**通用欄位無損自動推導**。

---

## 🏗️ 系統架構與資料流 (System Architecture)

```mermaid
flowchart TB
    subgraph Muse["Meta Muse 工作區 (雙空間獨立排程與 429 隔離)"]
        IG["IG 按愛心整理空間 (v2.1)<br/>listExternalPushQueue / recordExternalPush"]
        TH["Threads 按愛心整理空間 (v3.1)<br/>listExternalPushQueue / recordExternalPush"]
        BLOB["共用壓縮縮圖存檔 & thumbnailManifest<br/>長邊 ≤1600px WebP/JPEG q82 (≤2.5 MB)"]
        IG --> BLOB
        TH --> BLOB
    end

    subgraph Ext["多元網站擴充收集預留 (X / YouTube / 技術 Blog / Web)"]
        ING["通用收集 API / 捷徑 / Web Clipper"]
        QUICK["站內快速貼網址 (零 AI 自動抓 OG/oEmbed)"]
    end

    subgraph GCP["Google Cloud Platform & Neon"]
        CR["Cloud Run: Next.js 全端應用<br/>(Muse Adapter + 通用 Ingest Core + sharp)"]
        SM["Secret Manager<br/>(API Key / HMAC / DB URL)"]
        GCS[("Cloud Storage (GCS)<br/>Private Bucket<br/>previews/ + thumbs/")]
        NEON[("Neon Serverless PostgreSQL<br/>collection_items (通用熱表)<br/>collection_item_contents (冷表)")]
        FA["Firebase Authentication<br/>(Google Sign-In + Email 白名單)"]
    end

    subgraph Users["瀏覽端 (Clients)"]
        PUB["未登入訪客 (公開展示模式)<br/>僅見公開項目：標題 + 分類色卡 + AI 摘要"]
        ADM["本人管理員 (私人完整模式)<br/>全範圍私密項目 + 私有真縮圖 + 全文/Markdown + 整理編輯"]
    end

    IG -- "1. POST /api/v1/collections/import" --> CR
    TH -- "1. POST /api/v1/collections/import" --> CR
    BLOB -- "2. POST /api/v1/collections/thumbnail" --> CR
    CR -- "3. 回傳 per-item 水位" --> IG
    CR -- "3. 回傳 per-item 水位" --> TH

    ING -. "預留: POST /api/v1/ingest" .-> CR
    QUICK -. "預留: OG/oEmbed 解析 + 選配 AI" .-> CR

    SM -. "注入環境變數" .-> CR
    CR -- "sharp 切雙尺寸 WebP" --> GCS
    CR -- "Drizzle ORM 冪等 Upsert" --> NEON
    FA -- "驗證 ID Token / Session Cookie" --> CR

    PUB -- "HTTPS (僅讀熱表公開 DTO)" --> CR
    ADM -- "HTTPS (讀寫全表 + GCS V4 Signed URL)" --> CR
```

---

## 🛠️ 技術選型總表 (Tech Stack)

| 架構層級 (Layer) | 採用技術 (Technology) | 用途與設計考量 (Purpose & Rationale) |
| :--- | :--- | :--- |
| **全端框架 (Full-Stack Framework)** | **Next.js 15+** (App Router, TypeScript) | 整合 React Server Components (RSC)、管理員 Server Actions 與外部推送 API Route Handlers；啟用 `output: 'standalone'` 容器化部署。 |
| **無伺服器運算 (Serverless Compute)** | **Google Cloud Run** | 支援縮放至零（`Scale-to-Zero`，無流量不計費）；單次 HTTP 請求上限 32 MB 足以處理預壓縮縮圖上傳。 |
| **資料庫與 ORM (Database & ORM)** | **Neon Serverless PostgreSQL** + **Drizzle ORM** | 支援自動休眠（Auto-Suspend）、原生 `TIMESTAMPTZ` 跨時區解析與 `pg_trgm` 中英文模糊檢索；與上游共用 Drizzle 型別哲學。 |
| **物件儲存與影像處理 (Object Storage)** | **Google Cloud Storage (GCS)** + **`sharp`** | 完全私有 Bucket，入庫時切出 `1600px` 預覽圖與 `480w` 列表縮圖，僅對登入管理員簽發時效性 V4 Signed URL。 |
| **身分驗證 (Authentication)** | **Firebase Authentication** (`firebase-admin`) | Google OAuth 登入換發伺服器端 `HttpOnly` Session Cookie，搭配 `ADMIN_EMAIL_ALLOWLIST` 嚴格控管寫入與私密讀取。 |
| **機密管理 (Secret Management)** | **Google Cloud Secret Manager** | 集中託管資料庫連線字串、API 金鑰、HMAC 簽章密鑰與 Firebase 憑證，以環境變數安全注入容器。 |

---

## 🔐 公開／私人權限與版權分流矩陣 (Access & Copyright Tiering)

權限隔離於**伺服器端資料查詢與資料傳輸物件層（Server-Side Query & DTO Layer）**強制執行：

| 資料項目 / 操作功能 | 未登入訪客 (公開展示 Public Showcase) | 管理員本人 (私人完整 Admin) | 後端防護實作機制 (Enforcement) |
| :--- | :---: | :---: | :--- |
| **可見資料列過濾 (`visibility`)** | 僅 `visibility = 'public'` 且分類 `is_public = true` 且非 `archived` | ✅ 全部可見（含 `private` 與 `archived`） | 公開 SQL 強制附加 `visibility` 與 `categories.is_public` 過濾條件 |
| 基本資訊（平台、網域 `domain`、標題 `title`、作者、時間、原文 URL） | ✅ 可見（僅限公開列） | ✅ 可見 | 查詢 `collection_items` 熱表公開欄位 |
| 公開主分類（色票／Slug）、標籤、AI 繁中摘要 | ✅ 可見（私密分類整組隱藏） | ✅ 可見 | 查詢 `collection_items`、`categories`、`tags` |
| 擴充統計徽章（串文則數、媒體數、影片長度、閱讀分鐘數） | ✅ 可見 | ✅ 可見 | 僅呈現結構統計數字，不暴露原始內文 |
| **代表縮圖 (`thumb` / `preview`)** | ❌ **隱藏（顯示分類色卡）** | ✅ **GCS 私有真圖** | 未登入回傳 `null`；登入後簽發 1 小時效期 V4 Signed URL |
| **原文與媒體理解（全文／離線 Markdown、Caption、逐字稿、OCR）** | ❌ **不查詢、不回傳** | ✅ **懶載入展開與檢索** | 公開查詢嚴禁 `JOIN` `collection_item_contents` 冷表 |
| **個人筆記 (`user_note`)、星號、公開／私密切換與待辦狀態** | ❌ **隱藏** | ✅ **完整顯示與篩選** | 後端 DTO 依 `isAdmin` 動態過濾欄位 |
| **全文檢索範圍 (Full-Text Search)** | 僅公開列之標題、作者、網域、分類、標籤、AI 摘要 | 全範圍（含私密列、原文、逐字稿、OCR、筆記） | 物理欄位分離 `public_search_text` / `private_search_text` + `visibility` 過濾 |
| **單則編輯、批次整理、快速貼網址、匯出 Markdown** | ❌ **禁止 (`401` / `403`)** | ✅ **允許（自動寫入鎖定）** | Session Cookie 驗證 + Server Action 權限守衛 |

---

## 🗄️ 資料庫核心結構 (Database Schema Overview)

PostgreSQL 資料庫透過冷熱分離（Hot/Cold Table Separation）完整收納上游 IG（77 欄）與 Threads（79 欄）所有業務語意，並解耦預留多網站擴充彈性：

1. **`categories`**：統一主分類表（內建八大固定英文 `slug` 與標準色票 Seed，支援動態自訂分類、`description` AI 歸類參考定義與 `is_public` 分類級公開展示開關）。
2. **`collection_items`**：跨平台通用收藏熱資料主表（含開放式 `(platform, external_id)` 唯一鍵、`ingest_source`、`content_archetype`、`title`、`canonical_url`、`domain`、`visibility`、`platform_metadata JSONB`、通用媒體語意約束、9 欄縮圖狀態機、雙軌搜尋索引與上游毫秒水位 `upstream_updated_at`）。
3. **`collection_item_contents`**：1:1 長內文、離線閱讀快照與媒體理解冷資料表（支援 `content_format: plain | markdown` 儲存網頁離線正文防死鏈，以及 `raw_text`、`caption`、`media_summary`、`transcript`、`on_screen_text`、`saved_collections`、`extra_payload` 等欄位，僅管理員可懶載入讀取）。
4. **`tags`** & **`collection_item_tags`**：AI 標籤、使用者自訂標籤與上游收藏夾標籤（`source_collection`）之多對多關聯表。
5. **`app_settings`**：網站全域設定與每日歷史回顧（Daily Review）快取表。
6. **`sync_import_logs`**：Meta Muse 批次推送、縮圖上傳與通用收集端點之稽核日誌表（Audit Logs）。

---

## 🔌 資料收集與推送 API 合約速覽 (Ingestion & Push API Endpoints)

- **Meta Muse MVP 推送端點 (`/api/v1/collections/*`)**：預設採用單一 **Bearer Token (`MUSE_IMPORT_API_KEY`)** 常數時間驗證（直接相容 Meta Muse 安全儲存自動排程同步）；另向下相容選填之 **HMAC-SHA256 時間戳簽章 (`X-Muse-Timestamp` ±300s + `X-Muse-Signature`)**。
- **多網站通用收集端點 (`/api/v1/ingest`，預留擴充)**：支援管理員 Session Cookie 或獨立 `INGEST_API_TOKEN`，僅需傳入 `url` 即可自動正規化並以零 AI OpenGraph／`oEmbed` 秒抓標題與縮圖入庫（選配外部佇列或站內 AI 深度摘要）。

| HTTP 方法與路徑 (Endpoint) | 功能說明 (Description) | 對接上游 / 用途 |
| :--- | :--- | :--- |
| `POST /api/v1/collections/import` | **[MVP]** 批次冪等寫入文字中繼資料與冷表內容（每批建議 50–100 則），逐筆回傳 `pushed_item_updated_at` 與 `needs_thumbnail_upload`。 | Muse `listExternalPushQueue` → `recordExternalPush` |
| `POST /api/v1/collections/thumbnail` | **[MVP]** `multipart/form-data` 接收單張預壓縮圖檔（≤ 2.5 MB），經 `sharp` 切雙尺寸 WebP 寫入私有 GCS 後回傳 `thumbnail_pushed_at`。 | Muse `thumbnailManifest` → `recordExternalPush` |
| `GET /api/v1/collections/pending-thumbnails` | **[MVP]** 查詢指定平台目前仍處於 `pending` 或 `failed` 狀態的待補圖 `media_id` 清單，支援斷點續傳與對帳。 | Muse 外部補圖對帳排程 |
| `POST /api/v1/ingest` | **[預留擴充]** 接收任意網站 URL（技術 Blog、X、YouTube、Web），自動提取 `canonical_url`、辨識 `content_archetype` 並執行三段式漸進豐富化。 | 站內快速貼網址 / iOS 捷徑 / Web Clipper |

---

## 📂 專案目錄結構規劃 (Planned Project Structure)

```text
likestash/
├── docs/                                   # 架構規格書、部署教學、品牌設計與上游 SQLite 對帳基準文件
│   ├── README.md                           # 文件目錄導覽索引 (Documentation Index)
│   ├── DEPLOYMENT.md                       # 手把手雲端部署指南 (對齊新版 GCP Cloud Run UI 與 Neon)
│   ├── architecture/                       # 本專案網站核心建置與視覺互動規格
│   │   ├── collection-website-architecture-spec.md
│   │   └── design.md
│   ├── brand/                              # 品牌識別設計參考圖 (Brand Identity Specs)
│   │   └── brand-identity-spec.jpg
│   └── upstream/                           # 上游 Meta Muse 雙空間規格、對帳報告與 SQLite DDL
│       ├── ig-liked-space-design.md
│       ├── threads-liked-space-spec.md
│       ├── db-schema-crosscheck.md
│       ├── ig-schema.sql
│       └── threads-schema.sql
├── drizzle/                                # Drizzle SQL 遷移歷史檔 (Migrations)
├── public/                                 # 公開靜態資源 (品牌 Logo 與圖示資產)
│   └── brand/
│       ├── logo.png                        # 標頭橫向完整 Logo (透明去背 Retina PNG)
│       ├── icon.svg                        # 品牌向量圖示 (正規化方形 viewBox)
│       └── icon.png                        # 高解析品牌圖示 (512×512 PNG)
├── src/
│   ├── app/
│   │   ├── icon.svg                        # 網站向量 Favicon (Next.js App Router 自動掛載)
│   │   ├── icon.png                        # 網站 PNG Favicon 備援 (192×192)
│   │   ├── apple-icon.png                  # iOS Apple Touch Icon (180×180)
│   │   ├── layout.tsx                      # 全域主題與 Firebase Auth Provider
│   │   ├── page.tsx                        # 首頁：跨平台收藏總覽 (依登入態 SSR 隔離欄位)
│   │   ├── login/page.tsx                  # 管理員 Google 登入頁
│   │   └── api/
│   │       ├── auth/session/route.ts       # ID Token 換發 HttpOnly Session Cookie
│   │       ├── items/[id]/content/route.ts # 管理員展開單則時 Lazy Load 冷資料表
│   │       └── v1/
│   │           ├── collections/            # Meta Muse MVP 推送 API (import / thumbnail / pending-thumbnails)
│   │           │   ├── import/route.ts
│   │           │   ├── thumbnail/route.ts
│   │           │   └── pending-thumbnails/route.ts
│   │           └── ingest/                 # (預留) 多網站通用收集 API (X / YouTube / 技術 Blog / Web)
│   │               └── route.ts
│   ├── actions/
│   │   └── collection-actions.ts           # 管理員單則編輯 (含公開/私密)、批次整理、快速貼網址、Markdown 匯出
│   ├── components/                         # CollectionWorkspace, PlatformTabs, FilterBar, CardWallView, ListView, ItemDetailDrawer 等
│   ├── db/
│   │   ├── index.ts                        # Neon Serverless 連線池與 Drizzle 延遲初始化實例
│   │   └── schema.ts                       # PostgreSQL 資料表、約束與 GIN 索引定義
│   └── lib/
│       ├── auth.ts                         # Session Cookie、ADMIN_EMAIL_ALLOWLIST 與 INGEST_API_TOKEN 驗證
│       ├── muse-verify.ts                  # Bearer API Key 驗證器 (向下相容選填 HMAC-SHA256 簽章)
│       ├── upsert-service.ts               # 統一冪等 Upsert 核心服務 (強制五大資料保護不變量)
│       ├── url-normalizer.ts               # URL 標準化去重與平台/內容原型自動識別器
│       ├── og-parser.ts                    # Tier 0 零 AI OpenGraph / oEmbed 解析器 (含 SSRF 防護)
│       ├── gcs.ts                          # GCS 安全鍵正規化、雙尺寸寫入與 30 分鐘時間窗 V4 Signed URL 簽發
│       ├── search.ts                       # pg_trgm + ILIKE 多關鍵詞交集搜尋與公開/私人 DTO 硬隔離建構器
│       └── washi-theme.ts                  # 六色莫蘭迪和紙分類色票映射與時間戳記格式化工具
├── .dockerignore                           # Docker 容器建置忽略清單
├── .env.example                            # 環境變數範本檔 (複製為 .env.local 使用)
├── .gitignore                              # Git 版本控制忽略清單
├── AGENTS.md                               # AI 代理常駐工程與資安守則
├── Dockerfile                              # Multi-stage build (相容 sharp 與 Next.js standalone)
├── drizzle.config.ts
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── pnpm-workspace.yaml
├── postcss.config.mjs
└── tsconfig.json
```

---

## 🚀 環境變數與部署概覽 (Environment & Deployment)

部署前可將 [`.env.example`](.env.example) 複製為本地 `.env.local`，或於 **Google Cloud Secret Manager** 配置以下環境變數：

```dotenv
# Neon Serverless PostgreSQL 連線字串 (建議啟用 Connection Pooling)
DATABASE_URL="postgresql://user:password@ep-xxx.ap-southeast-1.aws.neon.tech/likestash?sslmode=require"

# Google Cloud Storage 私有儲存桶名稱 (需開啟 Prevent public access)
GCS_BUCKET_NAME="likestash-private-media"

# 管理員 Google 帳號白名單 (逗號分隔)
ADMIN_EMAIL_ALLOWLIST="you@example.com"

# Meta Muse 推送驗證金鑰 (32+ bytes 高強度隨機字串；HMAC 密鑰為選填向下相容)
MUSE_IMPORT_API_KEY="your-32-byte-api-key"
# MUSE_WEBHOOK_HMAC_SECRET="your-optional-hmac-sha256-secret"

# Firebase 前端公開組態與後端 Admin 憑證
NEXT_PUBLIC_FIREBASE_CONFIG='{"apiKey":"...","authDomain":"...","projectId":"..."}'
```

**五步雲端上線流程（完整逐項圖文欄位對照請見 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)）：**
1. 建立 **Neon PostgreSQL** 專案（`ap-southeast-1` Pooled）並執行 `pnpm db:migrate`。
2. 建立 **Firebase Authentication** 專案並啟用 Google 登入提供者。
3. 於同 GCP 專案**先自建專屬服務帳號 `likestash-runner`**（授予 `Storage Object Admin`、`Service Account Token Creator`、`Secret Manager Secret Accessor`），再建立台灣區（`asia-east1`）私有 **GCS Bucket** 與 **Secret Manager** 機密。
4. 以 GitHub `Dockerfile` 持續部署至 **Google Cloud Run**（`Authentication`: `Allow public access`、`Billing`: `Request-based`、`Service scaling`: `Auto scaling 0–3`、`Ingress`: `All`、`Memory`: `512 MiB`、掛載 `likestash-runner` 服務帳號）。
5. 將 Cloud Run 產生的 `*.run.app` 網域加回 Firebase `Authorized domains`，並將網址與單一 `MUSE_IMPORT_API_KEY` 填回上游 Meta Muse 雙空間安全儲存。

---

## 📑 架構規格與上游基準文件索引 (Specifications & Baseline Index)

本倉庫收錄完整的建置藍圖與上游 Meta Muse 雙空間唯讀對帳基準文件，開發各模組時請以此為單一事實來源（Single Source of Truth, SSOT）：

| 文件定位 | 文件名稱 | 對應範圍 / 版本 | 檔案連結 | 核心內容說明 |
| :--- | :--- | :--- | :--- | :--- |
| **⭐ 網站主規格書** | **跨平台個人知識收藏網站完整架構規格** | **Next.js + GCP + Neon (`v1.2.1`)** | [`docs/architecture/collection-website-architecture-spec.md`](docs/architecture/collection-website-architecture-spec.md) | **本專案核心建置藍圖**：技術選型、`visibility` 公開展示與版權分流矩陣、通用解耦 PostgreSQL DDL、Muse Push API 與多網站通用收集預留設計。 |
| **🎨 設計語言規格** | **設計語言與全頁互動規格書** | **Tactile Editorial Stationery Desk** | [`docs/architecture/design.md`](docs/architecture/design.md) | **UI/UX 視覺與互動規範**：胡桃木書桌 × 巴川紙手帳材質配方、和紙分類色票、三種文具原型卡片與活頁閱讀抽屜互動矩陣。 |
| **🚀 雲端部署教學** | **完整雲端部署與本地設定指南** | **Cloud Run (新版 UI) + Neon + GCS** | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | **手把手建置 SOP**：Neon 初始化、自建 `likestash-runner` 服務帳號消除順序死結、新版 Cloud Run UI 逐欄對照表與常見問題排查。 |
| 上游 IG 規格 | IG 按愛心／珍藏整理空間規格 | Meta Muse IG (`v2.1`) | [`docs/upstream/ig-liked-space-design.md`](docs/upstream/ig-liked-space-design.md) | 統一 7 表＋FTS5 正規化架構、八大分類 `slug`、冷熱分離懶載入、代表縮圖補齊與外部推送佇列設計。 |
| 上游 Threads 規格 | Threads 按愛心整理空間規格 | Meta Muse Threads (`v3.1`) | [`docs/upstream/threads-liked-space-spec.md`](docs/upstream/threads-liked-space-spec.md) | 1,521+ 則無損遷移、作者串文自動合併、純文字本地預篩補圖管線與外部推送 Actions 對齊規範。 |
| 雙空間對帳報告 | IG／Threads SQLite Schema 對帳報告 | Readonly Audit (`D1–D11`) | [`docs/upstream/db-schema-crosscheck.md`](docs/upstream/db-schema-crosscheck.md) | 雙空間物理表、欄位型別、預設值、索引、FTS5 落盤與媒體語意（`D1–D11`、`N1`）完整唯讀查核結論。 |
| 上游 IG DDL | IG 空間 SQLite 正式庫 DDL | SQLite Export (`v2.1`) | [`docs/upstream/ig-schema.sql`](docs/upstream/ig-schema.sql) | IG 空間 `sqlite_master` 唯讀匯出完整資料表、FTS5 虛擬表與索引定義。 |
| 上游 Threads DDL | Threads 空間 SQLite 正式庫 DDL | SQLite Export (`v3.1`) | [`docs/upstream/threads-schema.sql`](docs/upstream/threads-schema.sql) | Threads 空間 `sqlite_master` 唯讀匯出完整資料表、FTS5 虛擬表與索引定義。 |
