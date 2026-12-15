# 🚀 LikeStash 完整雲端部署與本地設定指南 (Deployment & Setup Guide)

本指南完整涵蓋 **Neon PostgreSQL + Firebase Authentication + Google Cloud Storage (GCS) + Google Cloud Run** 的手把手建置步驟，已對齊最新 **Google Cloud Console (Cloud Run UI)** 介面選項，並解決「新建專案尚未開通 Cloud Run 時找不到預設服務帳號」的順序死結問題。

---

## 📌 部署順序總覽（解決服務帳號順序死結）

> [!IMPORTANT]
> **為什麼在新建的 GCP 專案裡，去 IAM 找不到 `<專案編號>-compute@developer.gserviceaccount.com`？**  
> 因為全新 GCP／Firebase 專案在「尚未首次啟用 Cloud Run 或 Compute Engine API」前，GCP **還不會自動產生**預設的 `-compute@` 服務帳號！  
> **最佳解法**：我們在 **步驟三** 直接先建立一個專屬服務帳號 **`likestash-runner`** 並一次綁好權限，接著去建 Cloud Run 時直接指定它，順序最順且權限最小化（Least Privilege）！  
> *（若你現在已經停在 Cloud Run 建立表單畫面不想重填，也可參考下方「步驟四 → Security 分頁」的替代做法：先建好 Cloud Run 讓系統自動生出預設帳號，事後再回 IAM 補權限。）*

```mermaid
flowchart LR
    S1["1. Neon PostgreSQL<br/>取得 DATABASE_URL 並執行遷移"] --> S2["2. Firebase Auth<br/>建立專案並啟用 Google 登入"]
    S2 --> S3["3. GCP IAM / GCS / Secret<br/>自建 likestash-runner 帳號 + 私有桶"]
    S3 --> S4["4. Cloud Run (GitHub 自動部署)<br/>對照新版 UI 掛載變數與服務帳號"]
    S4 --> S5["5. Firebase 網域白名單<br/>與 Meta Muse 雙空間對接"]
```

---

## 第一步：設定 Neon PostgreSQL 並初始化資料表 (Neon Setup)

1. **建立 Neon 免費專案**：
   - 前往 [Neon Console](https://console.neon.tech) 登入 → 點擊 **New Project**。
   - **Project name**：`likestash`
   - **Postgres version**：`17`
   - **Region**：選 **`AWS Asia Pacific (Singapore) — ap-southeast-1`**（離台灣與 Cloud Run `asia-east1` 最近）。
2. **複製 Pooled 連線字串**：
   - 點擊儀表板上的 **Connect** → **務必勾選開啟 `Connection pooling`**（網址主機帶有 `-pooler`）。
   - 複製完整連線字串（`postgresql://...@ep-...-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`）。
3. **在本地建立 `.env.local` 並一鍵建表**：
   - 複製範本檔 [`.env.example`](../.env.example) 為 `.env.local`，並在 PowerShell 產生一組高強度 32-byte 隨機金鑰：
     ```powershell
     Copy-Item .env.example .env.local
     node -e "console.log('MUSE_IMPORT_API_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
     ```
   - 將 Neon 連線字串填入 `.env.local` 的 `DATABASE_URL`，將產生的隨機金鑰填入 `MUSE_IMPORT_API_KEY`，並將你的 Google 信箱填入 `ADMIN_EMAIL_ALLOWLIST`。
   - 執行 Drizzle 資料庫遷移（[`drizzle.config.ts`](../drizzle.config.ts) 已支援自動讀取 `.env.local`，會一次啟用 `pg_trgm`、建立 7 張表、10 組索引與八大分類 Seed）：
     ```powershell
     pnpm db:migrate
     ```

---

## 第二步：建立 Firebase 專案並啟用 Google 登入 (Firebase Auth)

1. 前往 [Firebase Console](https://console.firebase.google.com) → 點擊 **新增專案（Create a project）**，例如命名 `likestash-prod`（這會同步在 Google Cloud 建立同名 GCP 專案）。
2. 左側選單 **Build → Authentication → Get started → Sign-in method**：
   - 點選 **Google** → 開啟 **Enable** → 選擇支援信箱後按 **Save**。
3. 左上角齒輪 **Project settings → General → Your apps**：
   - 點選 **`</>` (Web)** 註冊網頁應用程式（名稱填 `likestash-web`，不需勾選 Firebase Hosting）。
   - 將畫面中的 `firebaseConfig` 轉成**單行 JSON 字串**記下來（稍後填進 `NEXT_PUBLIC_FIREBASE_CONFIG`）：
     ```json
     {"apiKey":"AIza...","authDomain":"likestash-prod.firebaseapp.com","projectId":"likestash-prod","appId":"1:..."}
     ```

---

## 第三步：建立專屬服務帳號、私有 GCS 儲存桶與 Secret Manager

前往 [Google Cloud Console](https://console.cloud.google.com)，**確認頂部專案下拉選單已切換至剛建立的 `likestash-prod`**（並確認專案已連結 Billing 計費帳戶；無流量與小額存取幾乎在免費額度內）。

### 3.1 建立專屬服務帳號 `likestash-runner` 並綁定權限（消除順序死結！）

1. 左側選單進入 **IAM & Admin → Service Accounts** → 點擊頂部 **`+ Create service account`**：
   - **Service account name**：填 `likestash-runner`（系統會自動產生 `likestash-runner@<專案ID>.iam.gserviceaccount.com`）→ 按 **Create and continue**。
2. 在 **Permissions（Grant this service account access to project）** 步驟，依序新增以下 **4 個角色（Roles）**：
   - **`Storage Object Admin`**（讓後端 `sharp` 能寫入與讀取私有 GCS 縮圖）
   - **`Service Account Token Creator`**（讓後端免金鑰檔直接簽發 30 分鐘時間窗 **GCS V4 Signed URL**）
   - **`Secret Manager Secret Accessor`**（讓 Cloud Run 啟動時能讀取 Secret Manager 中的機密）
   - **`Firebase Authentication Admin`**（讓後端能驗證 Firebase ID Token 並簽發管理員 `HttpOnly` Session Cookie）
3. 點擊 **Continue** → **Done** 完成建立！（不需要產生 JSON key 給雲端用，Cloud Run 會直接掛載此身分。）

### 3.2 建立台灣區私有 GCS Bucket

1. 左側選單進入 **Cloud Storage → Buckets** → 點擊 **`+ Create`**：
   - **Name your bucket**：取全球唯一名稱（例如 `likestash-private-media-你的代號`），記下來作為 `GCS_BUCKET_NAME`。
   - **Choose where to store your data**：Location type 選 **`Region`** → 下拉選擇 **`asia-east1 (Taiwan)`**。
   - **Choose how to control access to objects**：
     - 保持勾選 **`Enforce public access prevention on this bucket`**（強制關閉公開存取，確保縮圖 100% 私有）。
     - Access control model 選 **`Uniform`**。
   - 其餘維持預設，點擊 **Create**。

### 3.3 將機密寫入 Secret Manager

1. 左側選單進入 **Security → Secret Manager**（首次進入請點 **Enable API**）。
2. 依序點擊 **`+ Create secret`** 建立以下 **2 把必填機密**（填入第一步 `.env.local` 裡的值）：
   - `DATABASE_URL`：Neon Pooled PostgreSQL 連線字串
   - `MUSE_IMPORT_API_KEY`：32-byte 隨機金鑰（供 Meta Muse 安全儲存單一 API Key 驗證）
   > *(註：`MUSE_WEBHOOK_HMAC_SECRET` 已改為選填向下相容，對接 Meta Muse 安全儲存時無須建立；若先前已建立並掛載於 Cloud Run 亦不影響單金鑰運作，無須手動移除。)*

---

## 第四步：部署至 Google Cloud Run（逐項對照新版 Console 介面）

1. 先確認本地程式碼已推送到你的 GitHub Repository（`main` 分支）。
2. 前往 **Cloud Run → Services → `+ Create service`**（或 **Deploy container → Service**）：

### 4.1 頂部來源與區域設定
- **Source（部署來源）**：點選 **`Continuously deploy from a repository (New)`** → 點擊 **`Set up with Cloud Build`**：
  - 授權連結你的 GitHub 帳號與 `likestash` 儲存庫。
  - **Branch**：`^main$`
  - **Build Type**：選 **`Dockerfile`**，Source location 維持 `/Dockerfile` → 按 **Save**。
- **Service name**：`likestash`
- **Region**：選 **`asia-east1 (Taiwan)`**

### 4.2 外層連線、計費與擴縮設定（完全對應新版 UI 選項）

請依照下表核對外層單選按鈕：

| 新版 Cloud Run 介面欄位 | 應勾選／填寫之選項 | 說明與省錢／資安考量 |
| :--- | :--- | :--- |
| **`Authentication *`** | 🔘 **`Allow public access`**<br/>*(No authentication checks will be performed.)* | **必選此項**。讓一般瀏覽器訪客能免 IAM 憑證開啟你的公開策展展示首頁；管理員寫入與 Muse API 已由我們的 Next.js 後端 Session Cookie 與 Bearer API Key（及選填 HMAC）嚴格把關。 |
| **`Billing`** | 🔘 **`Request-based`**<br/>*(Charged only when processing requests. CPU is limited outside of requests.)* | **省錢關鍵**！只有在處理 HTTP 請求的那幾百毫秒才計費，平時閒置完全不收 CPU 費用（切勿選 `Instance-based`）。 |
| **`Service scaling`** | 🔘 **`Auto scaling`**<br/>• `Minimum number of instances`：**`0`**<br/>• `Maximum number of instances`：**`3`** | 設 `Min = 0` 代表沒人瀏覽時自動縮至零實例（`Scale-to-Zero` 零月租）；設 `Max = 3` 防止異常流量暴衝帳單。 |
| **`Ingress`** | 🔘 **`All`**<br/>*(Allow direct access to your service from the internet)* | 允許網際網路訪客與上游 Meta Muse 雙空間直接連線呼叫。 |

### 4.3 展開底部 `Containers, Networking, Security` `⌄` 面板

點擊展開 **`Containers, Networking, Security`** 後，請設定以下兩個分頁：

1. **`Containers` 分頁**：
   - **Container port**：維持 `8080`（已對齊 [`Dockerfile`](../Dockerfile)）。
   - **Resources**：
     - **Memory**：選 **`512 MiB`**（或 `1 GiB`；勿低於 `512 MiB`，確保 `sharp` 處理 1600px WebP 圖檔穩定不溢位）。
     - **CPU**：選 **`1`**。
   - **Variables & Secrets** 區塊：
     - **Environment variables**（點 **`+ Add variable`** 新增一般變數）：
       - `GCS_BUCKET_NAME` = `你的私有儲存桶名稱`
       - `ADMIN_EMAIL_ALLOWLIST` = `你的Google信箱`（多個可用逗號分隔）
       - `NEXT_PUBLIC_FIREBASE_CONFIG` = `第二步複製的單行 JSON 字串`（登入頁已支援伺服器端執行期動態讀取；**請直接貼 `{...}` 本體，外層勿加單引號 `'` 或反引號 `` ` ``**）
       - *（選填）* `INGEST_API_TOKEN` = `未來給捷徑或 Web Clipper 用的自訂 Token`
     - **Secrets**（點 **`+ Reference a secret`** 掛載剛建好的 2 個必填機密，引用方式皆選 **`Mounted as environment variable`**，變數名稱與 Secret 同名，Version 選 `latest`）：
       - `DATABASE_URL`
       - `MUSE_IMPORT_API_KEY`
2. **`Security` 分頁**：
   - **Service account**：打開下拉選單，選擇步驟 3.1 建立的 **`likestash-runner`**（`likestash-runner@<專案ID>.iam.gserviceaccount.com`）！
   - > 💡 **替代路徑（如果你跳過了步驟 3.1 直接來到這頁）**：你也可以先維持預設的 `Compute Engine default service account` 直接按最下方 **`Create`**。按下建立後 GCP 就會自動把 `<專案編號>-compute@developer.gserviceaccount.com` 建出來；等你看到服務建立後，再去 **IAM & Admin → IAM** 找到這組 `-compute@` 帳號，補上 `Storage Object Admin`、`Service Account Token Creator`、`Secret Manager Secret Accessor` 與 `Firebase Authentication Admin` 這 4 個角色即可！

3. 確認無誤後點擊最左下角 **`Create`**！首次 Cloud Build 建立映像檔並部署約需 **2～4 分鐘**，完成後頂部即會顯示你的正式網址（例如 `https://likestash-xxxxxx.asia-east1.run.app`）。

---

## 第五步：將 Cloud Run 網址加回 Firebase 授權網域並對接 Meta Muse

1. **開通線上版 Google OAuth 登入網域**：
   - 回到 [Firebase Console](https://console.firebase.google.com) → **Authentication → Settings → Authorized domains**。
   - 點擊 **`Add domain`**，貼上剛拿到的 Cloud Run 網域（不含 `https://`，例如 `likestash-xxxxxx.asia-east1.run.app`；日後若有綁自訂網域也一併加入）。
   - 現在打開 `https://你的CloudRun網址/login`，使用白名單內的 Google 帳號登入，右上角就會切換為 **「管理員私人模式」**！
2. **填回上游 Meta Muse 雙空間**：
   - 在 Meta Muse 的 **IG 空間 (`v2.1`)** 與 **Threads 空間 (`v3.1`)** 外部推送設定（安全儲存 Secret Store）填入：
     - **外部網站 Base URL**：`https://你的CloudRun網址`（結尾不含 `/`，自動對應 `/api/v1/collections/import`、`/api/v1/collections/thumbnail` 與 `/api/v1/collections/pending-thumbnails`）
     - **Bearer API Key**：`MUSE_IMPORT_API_KEY`（單一金鑰即可直接完成驗證與排程自動同步）

### 5.1 Meta Muse 對接完整說明範本（可直接複製貼給 Muse AI）

> [!TIP]
> 以下範本已完全對齊主規格書 [`architecture/collection-website-architecture-spec.md`](./architecture/collection-website-architecture-spec.md) 第 5 節合約。首次對接或新開空間時，只需將 `<你的 Cloud Run 網址>` 替換為實際網址，整段複製貼給 Meta Muse（並於安全儲存填入 `MUSE_IMPORT_API_KEY`）即可一次接通：

````markdown
LikeStash 後端採用「單一 Bearer API Key 驗證」（無須雙密鑰 HMAC 簽章），請直接使用 Muse 的安全儲存（Secret Store）接上並啟用自動排程同步。

### 1. 連線與驗證設定 (Connection & Auth)
- **Base URL**：`https://<你的 Cloud Run 網址>`（結尾不含 `/`）
- **驗證方式**：單一 HTTP Header
  - `Authorization: Bearer <MUSE_IMPORT_API_KEY>`
  - 不需要帶 `X-Muse-Timestamp` 與 `X-Muse-Signature`。

---

### 2. 三支推送與對帳 API 規格 (Endpoints Contract)

#### (1) 批次推送文字與中繼資料：`POST /api/v1/collections/import`
- **Headers**：
  - `Authorization: Bearer <MUSE_IMPORT_API_KEY>`
  - `Content-Type: application/json`
- **Request Body**（每批上限 `250` 筆，建議每批 `50–100` 筆）：
  ```json
  {
    "platform": "instagram",
    "sync_batch_id": "ig-20261215-01",
    "items": [
      {
        "media_id": "DeTCucdFARv",
        "url": "https://www.instagram.com/p/DeTCucdFARv/",
        "author_username": "example",
        "author_name": "Example",
        "author_id": "",
        "post_type": "carousel",
        "media_type": "CAROUSEL_ALBUM",
        "media_count": 4,
        "post_created_at": "2026-12-12T13:15:00Z",
        "source_liked": 1,
        "source_saved": 0,
        "liked_month": "2026-12",
        "saved_month": null,
        "collected_sort_key": "2026-12-12T13:15:00.000Z",
        "collected_at": "2026-12-12T13:15:00.000Z",
        "collection_precision": "exact_observed",
        "category_slug": "ai-agent-devtools",
        "category_name": "AI／Agent／開發工具",
        "category_custom": 0,
        "tags": ["AI", "Agent"],
        "summary": "繁體中文重點摘要...",
        "status": "inbox",
        "is_read": 0,
        "is_starred": 0,
        "note": "",
        "understanding_status": "completed",
        "ai_status": "enriched_done",
        "like_count": null,
        "repost_count": null,
        "quote_count": null,
        "thread_parts": 1,
        "thread_checked": 0,
        "thumbnail_status": "done",
        "is_representative_only": 1,
        "updated_at": 1797258600000,
        "content": {
          "raw_text": "完整內文或合併串文...",
          "root_text": "",
          "caption": "原始貼文 Caption...",
          "media_summary": "畫面摘要...",
          "transcript": "逐字稿...",
          "transcript_truncated": 0,
          "location_name": "",
          "on_screen_text": [],
          "saved_collections": [],
          "hashtags": [],
          "mentions": [],
          "extracted_urls": [],
          "extracted_entities": []
        }
      }
    ]
  }
  ```
- **欄位對齊與相容細節**：
  - `platform`：填 `"instagram"` 或 `"threads"`。
  - **分類對映（D1）**：請一律傳 `category_slug` 與 `category_name`（不要傳本地數字 `category_id`）；自訂分類（如 `custom-*`）不存在時後端會自動建立。
  - **媒體語意（D2/D3）**：`"instagram"` 的 `media_count` 須 `>= 1` 且不可為 `"TEXT_ONLY"`；`"threads"` 純文字貼文可傳 `"media_type": "TEXT_ONLY"` 與 `"media_count": 0`。
  - **SQLite 型別直通相容**：所有布林欄位同時接受 `0 / 1` 或 `false / true`；陣列欄位（`tags`、`on_screen_text`、`hashtags` 等）同時接受 `string[]`、JSON 字串 `'["..."]'` 或空字串 `""`。
- **Response (`200 OK`)**（可直接回寫 `recordExternalPush`）：
  ```json
  {
    "ok": true,
    "received": 1,
    "upserted": 1,
    "results": [
      {
        "media_id": "DeTCucdFARv",
        "ok": true,
        "pushed_item_updated_at": 1797258600000,
        "needs_thumbnail_upload": true
      }
    ]
  }
  ```
  > 當 `needs_thumbnail_upload` 為 `true` 時，請接續呼叫下方 `/thumbnail` 端點上傳該筆代表縮圖。

---

#### (2) 單張預壓縮代表縮圖上傳：`POST /api/v1/collections/thumbnail`
- **Headers**：
  - `Authorization: Bearer <MUSE_IMPORT_API_KEY>`
  - `Content-Type: multipart/form-data`
- **FormData 欄位（共 2 個欄位）**：
  1. `metadata`（JSON 字串）：
     ```json
     {
       "platform": "instagram",
       "media_id": "DeTCucdFARv",
       "category_slug": "ai-agent-devtools",
       "thumbnail_status": "done",
       "width": 1200,
       "height": 1600,
       "bytes": 626688,
       "content_type": "image/webp",
       "is_representative_only": true,
       "fetched_at": 1797255000000
     }
     ```
  2. `file`（二進位圖檔 Binary File）：
     - 支援格式：`webp`、`jpeg`、`png`
     - 限制：單檔 `≤ 2.5 MB`、長邊 `≤ 1600px`
- **Response (`200 OK`)**：
  ```json
  {
    "ok": true,
    "media_id": "DeTCucdFARv",
    "thumbnail_pushed_at": 1797258650000
  }
  ```

---

#### (3) 查詢待補縮圖清單（斷點續傳／對帳）：`GET /api/v1/collections/pending-thumbnails`
- **Query Parameters**：`?platform=instagram&limit=100`（`limit` 範圍 `1–500`）
- **Headers**：`Authorization: Bearer <MUSE_IMPORT_API_KEY>`
- **Response (`200 OK`)**：回傳網站端目前 `thumbnail_status` 仍為 `pending` 或 `failed` 的 `media_ids` 陣列與嘗試次數明細。
````

---

## 🛠️ 常見問題快速排查 (Troubleshooting)

| 現象 / 錯誤碼 | 常見原因 | 解決方式 |
| :--- | :--- | :--- |
| 管理員登入彈窗閃退或報 `auth/unauthorized-domain` | Cloud Run 產生的 `*.run.app` 或自訂網域尚未加入 Firebase 白名單 | 至 Firebase Console → Authentication → Settings → **Authorized domains** 新增該網域。 |
| Google 登入後顯示 `Firebase 登入憑證驗證失敗或已過期` | Cloud Run 服務帳號缺少 Firebase Auth 權限，或跨 GCP 專案存取 | 至 GCP **IAM** 確認服務帳號擁有 **`Firebase Authentication Admin`** 角色（跨專案則需額外設 `FIREBASE_SERVICE_ACCOUNT_JSON`）。 |
| Google 登入後顯示 `403 此 Google 帳號不在管理員白名單內` | `ADMIN_EMAIL_ALLOWLIST` 未填或大小寫／空白不符 | 檢查 Cloud Run `Variables & Secrets` 中的 `ADMIN_EMAIL_ALLOWLIST` 是否包含你登入的 Gmail。 |
| Muse 推送縮圖報 `500` 或登入後管理員看不到縮圖 | Cloud Run 服務帳號缺少 GCS 讀寫或簽發 V4 URL 權限 | 至 GCP **IAM** 確認 Cloud Run 綁定的 Service Account 同時擁有 **`Storage Object Admin`** 與 **`Service Account Token Creator`** 兩項角色。 |
| Muse 推送報 `401 Invalid or missing Bearer token` | API Key 不一致，或 Secret Manager 金鑰前後多了換行空白 | 確認 Secret Manager 中的 `MUSE_IMPORT_API_KEY` 與填入 Meta Muse 安全儲存的值完全一致且尾端無換行符號。 |
