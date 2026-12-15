# AGENTS.md — LikeStash AI 代理常駐守則

**LikeStash (`likestash`)** 為基於 **Next.js 15+ (App Router) + TypeScript + Drizzle ORM + Neon PostgreSQL + Google Cloud Storage (GCS) + Firebase Auth** 建構之跨平台個人知識收藏與公開策展網站，部署於 **Google Cloud Run**。完整目錄與環境概覽請見 [`README.md`](./README.md)。

## 一、 單一事實來源（SSOT）查閱指標

修改前請先讀取對應權威規格，切勿跨文件重複維護矛盾內容：

- **專案總覽、目錄結構與部署速覽**：[`README.md`](./README.md)、環境變數範本 [`.env.example`](./.env.example) 與雲端部署指南 [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- **網站核心架構、PostgreSQL DDL、版權／可見度矩陣、Upsert 規則與 API 合約（`v1.2.1`）**：[`docs/architecture/collection-website-architecture-spec.md`](./docs/architecture/collection-website-architecture-spec.md)
- **上游 Meta Muse 雙空間 SQLite 唯讀對帳基準（`D1–D11`、`N1`）**：[`docs/upstream/db-schema-crosscheck.md`](./docs/upstream/db-schema-crosscheck.md)
- **上游 IG (`v2.1`) 與 Threads (`v3.1`) 空間規格及正式庫 DDL（唯讀基準，禁止修改）**：[`docs/README.md`](./docs/README.md)

## 二、 核心工程與資安紅線

1. **套件管理與容器相容**：唯一使用 `pnpm`（Node.js LTS），嚴禁混用 `npm` / `yarn` 產生額外 lockfile；`next.config.ts` 必須維持 `output: 'standalone'` 以相容 Cloud Run 與 `sharp` 多階段容器建置。
2. **公開展示／私人版權硬隔離（Server-Side Only）**：未登入（公開展示模式）查詢**嚴禁 `JOIN` `collection_item_contents` 冷資料表**、**嚴禁簽發或回傳任何 GCS 圖片網址**（一律回傳 `null` 渲染分類色卡），且所有公開列表、分類計數、標籤統計與 `public_search_text` 檢索必須於 SQL 強制過濾 `visibility = 'public' AND categories.is_public = TRUE AND status <> 'archived'`，絕不可僅以 CSS 隱藏。
3. **冪等 Upsert 五大不變量**：所有寫入必經統一核心服務並遵守：① `is_user_locked = true` 時禁止上游覆寫分類、標籤、`visibility`、狀態與筆記；② 冷表 `raw_text` 全文只增不減（除非顯式 `force_rebuild_text`）；③ `source_liked`/`source_saved` 與 `collection_precision` 單向升級不降級；④ 文字匯入絕不清空既有 GCS 縮圖路徑；⑤ 跨庫分類唯一以 `category_slug` 對映，嚴禁依賴上游數字 `category_id`。
4. **Meta Muse MVP 相容與多網站解耦**：`/api/v1/collections/*` 必須 100% 相容 Muse 水位閉環回傳合約，並強制通過 `Bearer MUSE_IMPORT_API_KEY` 常數時間驗證（`X-Muse-Timestamp` ±300s + `X-Muse-Signature` HMAC-SHA256 為選填向下相容，或以 `MUSE_REQUIRE_HMAC=true` 強制啟用）；擴充 X、YouTube、技術 Blog、一般網頁書籤時一律走 `content_archetype` 與 `platform_metadata JSONB`，禁止於 DB `CHECK` 約束硬編碼網站名稱。
5. **私有 GCS、外部連結與機密防護**：GCS Bucket 強制關閉公開存取，物件鍵必經 `safe_key` 正規化，僅對通過 `ADMIN_EMAIL_ALLOWLIST` 驗證之管理員 Session 簽發 **30 分鐘時間窗對齊** V4 Signed URL；前端渲染外部 `url` 必先驗證協定白名單（僅限 `https:` / `http:`）並加 `target="_blank" rel="noopener noreferrer"`；`NEXT_PUBLIC_*` 僅限公開 Firebase 前端組態，嚴禁存放任何 API Key、HMAC Secret、DB URL 或服務帳號金鑰。
6. **Drizzle 遷移紀律**：凡變更 `src/db/schema.ts`，必須同步以 Drizzle Kit 產出 `drizzle/NNNN_*.sql` 遷移檔；已提交的遷移檔與 `docs/upstream/*` 上游基準文件嚴禁事後竄改。

## 三、 品質驗證與文檔同步鐵律

1. **程式碼品質門檻**：凡修改程式碼、設定或文檔，結案前必須依序執行並通過（待腳本初始化後強制套用）：
   `pnpm typecheck` → `pnpm lint` → `pnpm build`，並確認所有 Markdown 相對連結零斷連。
2. **強制跨文件零落差同步**：凡變更涉及**資料表 Schema、權限與可見度規則、API 合約、目錄結構或環境變數**，結案前必須同步更新 [`docs/architecture/collection-website-architecture-spec.md`](./docs/architecture/collection-website-architecture-spec.md)（含第 8 節版本變更記錄）、[`README.md`](./README.md) 與 [`.env.example`](./.env.example)，確保實作與 SSOT 文件零落差。
