# 💖 LikeStash (`likestash`) — IG & Threads 跨平台個人知識收藏網站
**(Cross-Platform Personal Social Knowledge Stash)**

![Next.js](https://img.shields.io/badge/Next.js-15%2B_App_Router-000000?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![Google Cloud Run](https://img.shields.io/badge/Google_Cloud_Run-Serverless-4285F4?logo=googlecloud&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/Neon-Serverless_PostgreSQL-00E599?logo=postgresql&logoColor=black)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-Type--Safe-C5F74F?logo=drizzle&logoColor=black)
![Google Cloud Storage](https://img.shields.io/badge/GCS-Private_Bucket-4285F4?logo=googlecloud&logoColor=white)
![Firebase Auth](https://img.shields.io/badge/Firebase_Auth-Google_OAuth-FFCA28?logo=firebase&logoColor=black)

> **LikeStash** 是一個專為整理 **Instagram** 與 **Threads** 按讚／珍藏內容而設計的全端個人知識私藏庫網站（Full-Stack Personal Knowledge Stash）。  
> 上游由 **Meta Muse** 雙空間定時主動推送（Active Push）結構化中繼資料（Metadata）、AI 繁體中文摘要與預壓縮代表縮圖；網站端建構於 **Next.js + Google Cloud Run + Neon PostgreSQL + Google Cloud Storage (GCS) + Firebase Authentication** 之上，在後端查詢層嚴格實作**公開／私人版權雙軌分流（Server-Side Public/Private Access & Copyright Tiering）**。

---

## ✨ 核心特色 (Key Features)

- **🔄 跨平台正規化同步與水位閉環 (Cross-Platform Sync & Watermark Reconciliation)**
  - 100% 對齊 Meta Muse **IG 空間 (`v2.1`)** 與 **Threads 空間 (`v3.1`)** 正規化結構，以固定英文 `category_slug` 跨庫唯一對映八大主題分類與自訂分類（`custom-*`）。
  - 儲存並逐筆回傳上游毫秒級水位（`upstream_updated_at`），無縫對接 Muse 端 `listExternalPushQueue` 與 `recordExternalPush`。
- **🛡️ 伺服器端公開／私人版權隔離 (Server-Side Copyright & Privacy Tiering)**
  - **未登入訪客（公開模式 Public Mode）**：僅讀取熱資料表（Hot Table），渲染**主題分類色卡（Category Color Cards）**、AI 繁中摘要、分類／標籤、作者資訊與原貼文連結；嚴禁 `JOIN` 冷資料表，不外洩任何原圖或長文。
  - **管理員本人（私人模式 Admin Mode）**：透過 Firebase Google OAuth 換發 `HttpOnly` Session Cookie 並比對 `ADMIN_EMAIL_ALLOWLIST` 白名單，解鎖私有代表縮圖、Threads 合併完整串文、IG Reels 逐字稿（Transcript）、畫面文字（On-Screen Text / OCR）與筆記整理功能。
- **🖼️ 私有雙尺寸圖片管線與快取最佳化 (Dual-Size Private Image Pipeline)**
  - 圖檔儲存於強制關閉公開存取（`Prevent public access`）的私有 GCS 儲存桶（Private Bucket）。
  - 後端透過 `sharp` 校驗二進位檔頭，自動轉存 `≤ 1600px` 預覽大圖（Preview）與 `480w` 輕量列表縮圖（Thumbnail WebP，約 35–60 KB）。
  - 簽發 **GCS V4 簽署網址（V4 Signed URL）** 時採用 **30 分鐘時間窗對齊（Time-Bucketed Signing）**，確保重整頁面時直接命中瀏覽器本地快取（Browser Cache），並透過實測寬高預留容器比例實現**零版面跳動（Zero CLS, Cumulative Layout Shift）**。
- **📱 跨平台自適應檢視介面 (Platform-Adaptive UI)**
  - **Instagram 分頁**：支援 4:5 **真封面卡片牆（Card Wall）** 與清單切換。
  - **Threads／跨平台總覽分頁**：預設採用**文字摘要主視覺清單（Text-First Rich List）**；純文字貼文（`TEXT_ONLY`）自動滿版呈現摘要與串文則數徽章，多圖／輪播貼文誠實標示 `代表縮圖 · 1/N`。
- **🔍 雙軌全文檢索與防覆蓋冪等保護 (Dual-Track Trigram Search & Idempotent Upsert)**
  - 基於 PostgreSQL `pg_trgm` GIN 索引分離 `public_search_text` 與 `private_search_text`。
  - 內建四大資料不變量保護：**人工鎖定防覆蓋（`is_user_locked`）**、**合併串文只增不減**、**收藏來源與時間精度單向升級**、**文字與縮圖狀態脫鉤保護**。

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

    subgraph GCP["Google Cloud Platform & Neon"]
        CR["Cloud Run: Next.js 全端應用<br/>(App Router + API Route Handlers + sharp)"]
        SM["Secret Manager<br/>(API Key / HMAC / DB URL)"]
        GCS[("Cloud Storage (GCS)<br/>Private Bucket<br/>previews/ + thumbs/")]
        NEON[("Neon Serverless PostgreSQL<br/>collection_items (熱表)<br/>collection_item_contents (14欄冷表)")]
        FA["Firebase Authentication<br/>(Google Sign-In + Email 白名單)"]
    end

    subgraph Users["瀏覽端 (Clients)"]
        PUB["未登入訪客 (公開模式)<br/>分類色卡 + AI 摘要 + 原文連結"]
        ADM["本人管理員 (私人模式)<br/>私有真縮圖 + 完整全文/逐字稿 + 整理編輯"]
    end

    IG -- "1. POST /api/v1/collections/import" --> CR
    TH -- "1. POST /api/v1/collections/import" --> CR
    BLOB -- "2. POST /api/v1/collections/thumbnail" --> CR
    CR -- "3. 回傳 per-item 水位" --> IG
    CR -- "3. 回傳 per-item 水位" --> TH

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

| 資料項目 / 操作功能 | 未登入訪客 (Public) | 管理員本人 (Admin) | 後端防護實作機制 (Enforcement) |
| :--- | :---: | :---: | :--- |
| 基本資訊（平台、作者、時間標籤、原文 URL） | ✅ 可見 | ✅ 可見 | 查詢 `collection_items` 熱表公開欄位 |
| 八大主分類（色票／Slug）、標籤、AI 繁中摘要 | ✅ 可見 | ✅ 可見 | 查詢 `collection_items`、`categories`、`tags` |
| 串文則數徽章 (`thread_parts`)、媒體數量 (`media_count`) | ✅ 可見 | ✅ 可見 | 僅呈現結構統計數字，不暴露原始內文 |
| **代表縮圖 (`thumb` / `preview`)** | ❌ **隱藏（顯示分類色卡）** | ✅ **GCS 私有真圖** | 未登入回傳 `null`；登入後簽發 1 小時效期 V4 Signed URL |
| **原文與媒體理解（全文、Caption、逐字稿、OCR）** | ❌ **不查詢、不回傳** | ✅ **懶載入展開與檢索** | 公開查詢嚴禁 `JOIN` `collection_item_contents` 冷表 |
| **個人筆記 (`user_note`)、星號、封存與待辦狀態** | ❌ **隱藏（排除 `archived`）** | ✅ **完整顯示與篩選** | 後端 DTO 依 `isAdmin` 動態過濾欄位與資料列 |
| **全文檢索範圍 (Full-Text Search)** | 作者、分類、標籤、AI 摘要 | 全範圍（含原文、逐字稿、OCR、筆記） | 物理欄位分離 `public_search_text` / `private_search_text` |
| **單則編輯、批次整理、匯出 Markdown** | ❌ **禁止 (`401` / `403`)** | ✅ **允許（自動寫入鎖定）** | Session Cookie 驗證 + Server Action 權限守衛 |

---

## 🗄️ 資料庫核心結構 (Database Schema Overview)

PostgreSQL 資料庫透過冷熱分離（Hot/Cold Table Separation）完整收納上游 IG（77 欄）與 Threads（79 欄）所有業務語意：

1. **`categories`**：統一主分類表（內建八大固定英文 `slug` 與標準色票 Seed，並支援動態新增 Threads `custom-*` 自訂分類）。
2. **`collection_items`**：跨平台收藏熱資料主表（含複合唯一鍵 `(platform, external_id)`、`chk_media_semantics` 媒體語意檢查約束、9 欄縮圖狀態機、雙軌搜尋索引與上游毫秒水位 `upstream_updated_at`）。
3. **`collection_item_contents`**：1:1 長內文與媒體理解冷資料表（14 欄完整超集：收納 `raw_text`、`root_text`、`caption`、`media_summary`、`transcript`、`on_screen_text`、`saved_collections` 等私密／版權欄位，僅管理員可懶載入讀取）。
4. **`tags`** & **`collection_item_tags`**：AI 標籤、使用者自訂標籤與 IG 珍藏分類標籤之多對多關聯表。
5. **`app_settings`**：網站全域設定與每日歷史回顧（Daily Review）快取表。
6. **`sync_import_logs`**：Meta Muse 批次推送與縮圖上傳之稽核日誌表（Audit Logs）。

---

## 🔌 Meta Muse 推送 API 合約速覽 (Push API Endpoints)

所有 `/api/v1/collections/*` 端點均採用 **Bearer Token (`MUSE_IMPORT_API_KEY`)** 與 **HMAC-SHA256 時間戳簽章 (`X-Muse-Timestamp` ±300s + `X-Muse-Signature`)** 雙重驗證以防範重放攻擊（Replay Attack）：

| HTTP 方法與路徑 (Endpoint) | 功能說明 (Description) | 對接上游 Muse Action |
| :--- | :--- | :--- |
| `POST /api/v1/collections/import` | 批次冪等寫入文字中繼資料與冷表內容（每批建議 50–100 則），逐筆回傳 `pushed_item_updated_at` 與 `needs_thumbnail_upload`。 | `listExternalPushQueue` → `recordExternalPush` |
| `POST /api/v1/collections/thumbnail` | `multipart/form-data` 接收單張預壓縮圖檔（≤ 2.5 MB），經 `sharp` 切雙尺寸 WebP 寫入私有 GCS 後回傳 `thumbnail_pushed_at`。 | `thumbnailManifest` → `recordExternalPush` |
| `GET /api/v1/collections/pending-thumbnails` | 查詢指定平台目前仍處於 `pending` 或 `failed` 狀態的待補圖 `media_id` 清單，支援斷點續傳與對帳。 | 外部補圖對帳排程 |

---

## 📂 專案目錄結構規劃 (Planned Project Structure)

```text
likestash/
├── docs/                                   # 架構規格書與上游 SQLite 對帳基準文件
│   ├── README.md                           # 文件目錄導覽索引 (Documentation Index)
│   ├── architecture/                       # 本專案網站核心建置規格
│   │   └── collection-website-architecture-spec.md
│   └── upstream/                           # 上游 Meta Muse 雙空間規格、對帳報告與 SQLite DDL
│       ├── ig-liked-space-design.md
│       ├── threads-liked-space-spec.md
│       ├── db-schema-crosscheck.md
│       ├── ig-schema.sql
│       └── threads-schema.sql
├── drizzle/                                # Drizzle SQL 遷移歷史檔 (Migrations)
├── src/
│   ├── app/
│   │   ├── layout.tsx                      # 全域主題與 Firebase Auth Provider
│   │   ├── page.tsx                        # 首頁：跨平台收藏總覽 (依登入態 SSR 隔離欄位)
│   │   ├── login/page.tsx                  # 管理員 Google 登入頁
│   │   └── api/
│   │       ├── auth/session/route.ts       # ID Token 換發 HttpOnly Session Cookie
│   │       ├── items/[id]/content/route.ts # 管理員展開單則時 Lazy Load 冷資料表
│   │       └── v1/collections/             # Meta Muse 推送 API (import / thumbnail / pending-thumbnails)
│   │           ├── import/route.ts
│   │           ├── thumbnail/route.ts
│   │           └── pending-thumbnails/route.ts
│   ├── actions/
│   │   └── collection-actions.ts           # 管理員單則編輯、批次整理、Markdown 匯出
│   ├── components/                         # PlatformTabs, FilterBar, CardWallView, ListView, ItemDetailDrawer 等
│   ├── db/
│   │   ├── index.ts                        # Neon Serverless 連線與 Drizzle 實例
│   │   └── schema.ts                       # PostgreSQL 資料表、約束與 GIN 索引定義
│   └── lib/
│       ├── auth.ts                         # Session Cookie 與 ADMIN_EMAIL_ALLOWLIST 驗證
│       ├── muse-verify.ts                  # Bearer API Key + HMAC-SHA256 簽章驗證器
│       ├── gcs.ts                          # GCS 雙尺寸寫入與 30 分鐘時間窗 V4 Signed URL 簽發
│       └── search.ts                       # pg_trgm + ILIKE 多關鍵詞交集搜尋建構器
├── .dockerignore                           # Docker 容器建置忽略清單
├── .env.example                            # 環境變數範本檔 (複製為 .env.local 使用)
├── .gitignore                              # Git 版本控制忽略清單
├── Dockerfile                              # Multi-stage build (相容 sharp 與 Next.js standalone)
├── drizzle.config.ts
├── next.config.ts
└── package.json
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

# Meta Muse 推送驗證金鑰與 HMAC 密鑰 (32+ bytes 高強度隨機字串)
MUSE_IMPORT_API_KEY="your-32-byte-api-key"
MUSE_WEBHOOK_HMAC_SECRET="your-hmac-sha256-secret"

# Firebase 前端公開組態與後端 Admin 憑證
NEXT_PUBLIC_FIREBASE_CONFIG='{"apiKey":"...","authDomain":"...","projectId":"..."}'
```

**五步雲端上線流程（詳見架構規格書第 7 節）：**
1. 建立 **Neon PostgreSQL** 專案並執行 Drizzle Migration（啟用 `pg_trgm` 與 `chk_media_semantics`）。
2. 建立台灣區（`asia-east1`）私有 **GCS Bucket**，授予 Cloud Run 服務帳號 `Storage Object Admin` 與 `Service Account Token Creator`。
3. 於同 GCP 專案啟用 **Firebase Authentication** 之 Google 登入提供者，將網域加入授權清單。
4. 將機密寫入 **Secret Manager**。
5. 以容器部署至 **Google Cloud Run**（建議 `--region=asia-east1 --min-instances=0 --max-instances=3 --memory=512Mi`）。

---

## 📑 架構規格與上游基準文件索引 (Specifications & Baseline Index)

本倉庫收錄完整的建置藍圖與上游 Meta Muse 雙空間唯讀對帳基準文件，開發各模組時請以此為單一事實來源（Single Source of Truth, SSOT）：

| 文件定位 | 文件名稱 | 對應範圍 / 版本 | 檔案連結 | 核心內容說明 |
| :--- | :--- | :--- | :--- | :--- |
| **⭐ 網站主規格書** | **跨平台個人收藏網站完整架構規格** | **Next.js + GCP + Neon (`v1.1.0`)** | [`docs/architecture/collection-website-architecture-spec.md`](docs/architecture/collection-website-architecture-spec.md) | **本專案核心建置藍圖**：技術選型、版權分流矩陣、PostgreSQL DDL、冪等合併規則、`sharp` + GCS 管線、Push API 合約與部署清單。 |
| 上游 IG 規格 | IG 按愛心／珍藏整理空間規格 | Meta Muse IG (`v2.1`) | [`docs/upstream/ig-liked-space-design.md`](docs/upstream/ig-liked-space-design.md) | 統一 7 表＋FTS5 正規化架構、八大分類 `slug`、冷熱分離懶載入、代表縮圖補齊與外部推送佇列設計。 |
| 上游 Threads 規格 | Threads 按愛心整理空間規格 | Meta Muse Threads (`v3.1`) | [`docs/upstream/threads-liked-space-spec.md`](docs/upstream/threads-liked-space-spec.md) | 1,521+ 則無損遷移、作者串文自動合併、純文字本地預篩補圖管線與外部推送 Actions 對齊規範。 |
| 雙空間對帳報告 | IG／Threads SQLite Schema 對帳報告 | Readonly Audit (`D1–D11`) | [`docs/upstream/db-schema-crosscheck.md`](docs/upstream/db-schema-crosscheck.md) | 雙空間物理表、欄位型別、預設值、索引、FTS5 落盤與媒體語意（`D1–D11`、`N1`）完整唯讀查核結論。 |
| 上游 IG DDL | IG 空間 SQLite 正式庫 DDL | SQLite Export (`v2.1`) | [`docs/upstream/ig-schema.sql`](docs/upstream/ig-schema.sql) | IG 空間 `sqlite_master` 唯讀匯出完整資料表、FTS5 虛擬表與索引定義。 |
| 上游 Threads DDL | Threads 空間 SQLite 正式庫 DDL | SQLite Export (`v3.1`) | [`docs/upstream/threads-schema.sql`](docs/upstream/threads-schema.sql) | Threads 空間 `sqlite_master` 唯讀匯出完整資料表、FTS5 虛擬表與索引定義。 |
