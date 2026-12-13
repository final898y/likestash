# Threads 按愛心整理空間 — 完整設計規格（v3.1 實作對齊版）

> 版本日期：2026-12-13。本版依使用者對 `db-schema-crosscheck.md` 對帳報告（D1–D11）的收尾決策執行：IG 空間升 v2.1、Threads 空間升 v3.1，一樣遵守不刪庫、不重抓 API 原則。兩空間維持獨立（各自排程、各自 429 限速隔離、不合併），底層 SQLite Schema 與 Action 命名統一為 7 表正規化結構。本文件以實際空間程式碼（`server/src/schema.ts`、`server/src/actions.ts`）、migration `0006_v3_normalized_unified_schema.sql` 與 `0007_v3_1_category_slug_media_semantics_thumbnail_prefilter.sql`、遷移前備份與 v3.1 落地後資料庫唯讀實查、以及已回報的驗證結果為準；凡與 v3.0 規格衝突，以本版為準，差異逐項列於第 14 節。未實際跑到的流程一律標示「尚待驗證」，不宣稱通過。
>
> 空間名稱：**Threads 按愛心整理**；slug：`threads-an-ai-xin-zheng-li`。介面語言繁體中文（zh-TW），貼文時間以 `Asia/Taipei` 牆鐘時間顯示與判斷，儲存格式標準化為 ISO 8601（見 7.3）。

## 0. 本版定案摘要

| # | 項目 | 實作定案 |
|---|---|---|
| 1 | 空間邊界 | 與 IG 空間**維持兩個獨立空間**，不合併；各自排程、各自 429 限速隔離。統一的是底層 Schema 與 Action 命名 |
| 2 | 收錄範圍 | **全量歷史**：帳號全部按愛心貼文，不設日期下限（與 IG 版只回溯 2026-01-01 不同） |
| 3 | 資料庫 | 統一 7 表正規化：`categories`（v3.1 新增 `slug`）／`items`／`item_contents`／`tags`＋`item_tags`／`external_push_state`／`sync_cursors`＋`app_settings`，外加已落盤的 `items_fts`（FTS5 trigram＋影子表） |
| 4 | 遷移安全 | 遷移前暫停排程並備份 `app.db.pre-v3.bak`；本地 SQLite migration 轉換，**嚴禁刪庫重抓 API、嚴禁遺失回溯游標**；遷移前後筆數一致才算完成（13.6） |
| 5 | 主分類 | 與 IG 相同的**八大主分類、一致色票與固定英文 slug**（6.1），存 `categories` 表、`items.category_id` 外鍵；本地數字 id 不重排，跨庫／推送識別一律用 `category_name`＋`category_slug`（D1） |
| 6 | 冷熱分離 | `items` 只存熱資料；長文拆入 `item_contents`。`getState` 只回熱資料＋標籤，展開詳情以 `getItemContent(id)` 懶載入 |
| 7 | 搜尋 | 與 IG 相同的**混合搜尋**：≥3 字元走 FTS5 trigram、1–2 字元退回 LIKE，介面顯示模式與命中數 |
| 8 | 代表縮圖 | 與 IG 相同的 9 個縮圖欄位（7.3）＋**聰明補圖管線已實作**：每批 30 則、429 暫停；已檢查的純文字無連結貼文本地直接標 `missing`、不打備援查詢（D7／D10）。圖檔存空間 blob＋共用存檔，不進 SQLite |
| 9 | 外部推送 | `external_push_state`（7.6）＋與 IG 同簽名的 `listExternalPushQueue`／`recordExternalPush`／`thumbnailManifest` 已實作，佇列一律 LEFT JOIN＋COALESCE 防漏推（D9）；實際 POST 到外部網站的任務待網站端點就緒 |
| 10 | 同步 | 每 30 分鐘 `backfillTick`（排程 `threads-liked-backfill-30m` 已恢復運行）：回溯一頁 50 則、6 小時增量同步、串文補齊、代表縮圖補抓輪流；遇 429 全部暫停、只接受手動恢復 |
| 11 | 串文合併 | 作者自我連續回覆自動抓取並合併為完整原文；舊資料背景逐批補齊（每批 50 則） |
| 12 | 自動歸檔 | 預設關閉；使用者可在批次歸檔設定面板開啟天數規則 |
| 13 | 維持現狀定案 | D11 欄位物理順序不重建（共用／推送查詢明列欄位名、禁止依賴 `SELECT *` 位置）；D1 分類數字 id 不重排；D5 `retry_count` 為 IG 媒體理解專屬，Threads 不新增 |
| 14 | 延後項目 | 語意向量（embedding）搜尋、Webhook 推播：尚未實作 |

截至 2026-12-13 晚間 v3.1 落地後唯讀實查：已收錄 **1,521 則**，Threads 回報按愛心總數 **1,667 則**，歷史回溯仍在進行（游標保留 90 字元、`backfill_status = idle`，排程已恢復：21:25 CST 執行成功、下一次約 22:25 CST）；串文已檢查 637 則，其中 315 則為多則合併的作者串文；`items_fts` 與影子表已實體落盤（1,521 列、重建旗標已清除）；縮圖狀態 `missing` 120 則（本地預篩）、`pending` 1,401 則、`done` 0 則（補圖批次待排程推進）。

## 1. 系統定義與設計原則

本空間把使用者在 Threads 按過愛心的全部貼文（歷史全量＋持續新增），收集成可搜尋、可分類、可批次整理的個人知識收藏系統。核心價值在於**串文全文完整收錄**：作者以連續回覆撰寫的長文會被合併成完整文章，摘要、搜尋、展開全文與匯出都基於完整內容，而非只有首段。v3.0 起，IG 與 Threads 兩空間共用同一套資料模型，日後推送到外部網站（Next.js＋GCP）時只需一套對映邏輯。

不變原則：

1. 同一 Threads `media_id` 只存一筆；回溯、增量同步與串文補齊都以它去重合併。
2. 人工狀態不被同步覆蓋：已讀、星號、行動狀態、筆記、手動分類／標籤鎖定後，背景同步與串文重整不得改派。
3. 完整原文（`item_contents.raw_text`）只保存在使用者自己的空間與本機資料庫，不公開分享；匯出 Markdown 是使用者主動下載的檔案。
4. 遇 Threads 429 限速立即暫停全部 Threads 讀取，只接受使用者在介面手動恢復；不自動重試。此隔離與 IG 空間互不影響。
5. 使用者在 Threads 取消按愛心後，本機已收錄內容與整理成果保留；不做取消對帳刪除。
6. 不保存會過期的簽章圖片網址（作者頭像、媒體圖）；頭像用分類色底＋名稱首字的字母頭像，代表縮圖下載壓縮後存空間 blob（規範見 13.5）。
7. 遷移與重構一律本地轉換既有資料，不刪庫、不重抓 API、不遺失游標；先備份、先在備份副本試跑、筆數對帳後才套用正式庫。
8. 跨空間識別不用本地數字 id：分類以 `category_name`＋`category_slug` 輸出（兩庫同名分類 id 不同且不重排，D1）；共用與推送 SQL 一律明列欄位名稱，不依賴 `SELECT *` 欄位位置（兩庫 `items` 物理順序不同且不重建，D11）。

## 2. 整體架構

```text
Threads 連結帳號（@final898y）
  └─ threads-cli（唯讀查詢：liked-media / fetch-post-comments）
       └─ 背景 agent 任務：抓一頁、合併作者串文、分類／摘要／標籤
            └─ saveLikedPosts / saveThreadContinuations action
                 └─ SQLite app.db（categories / items / item_contents / tags /
                    item_tags / external_push_state / sync_cursors /
                    app_settings / items_fts）
                      ├─ getState：只回 items 熱資料＋標籤＋分類（不含長文）
                      ├─ getItemContent(id)：展開單則時懶載入冷資料
                      ├─ searchItems：FTS5 trigram＋LIKE 混合搜尋，回命中 id
                      ├─ exportMarkdown：後端讀 item_contents 產生匯出
                      ├─ listExternalPushQueue / recordExternalPush /
                      │  thumbnailManifest：外部網站增量推送介面（7.6）
                      ├─ requestThumbnails / saveThumbnail /
                      │  finishThumbnailBatch：代表縮圖補抓（13.5）
                      └─ React 前端：清單、批次整理、回顧、匯出
排程：每 30 分鐘呼叫 backfillTick；決定增量同步、回溯一頁、串文補齊或補圖一批
```

重要實作特性：

- 空間後端本身不直接持有 Threads 憑證，也不直接呼叫 Threads。同步 action 啟動背景 agent 任務，由 agent 以已連結帳號的 `threads-cli` 唯讀抓取，再把整理後的列交回 `saveLikedPosts` 入庫。
- 一次背景任務只處理一個有界單位：一頁按愛心（50 則）連同其作者串文，或一批 50 則串文補齊。同一時間只允許一個背景任務執行。
- **冷熱分離**：`getState` 不再全量回傳合併後全文，只回 `items` 熱列、標籤、分類與狀態；長文在使用者展開單則時才以 `getItemContent(id)` 載入。唯 Markdown 匯出與日後外部網站推送在後端批次讀 `item_contents`。
- 分類、標籤、時間、狀態篩選在前端對熱資料完成；搜尋改走後端 `searchItems` 回命中 id 清單後前端交集篩選。「全選符合條件」的批次操作在後端以同一套篩選條件重算，保證與畫面一致。
- 前端在同步進行中自動重新讀取狀態，背景同步完成後畫面自動更新，不需手動重新整理。

## 3. 資料夾規劃與放置位置

以下路徑均位於使用者 Muse 工作區 `~/workspace/` 之下。

### 3.1 空間本體

```text
~/workspace/ts-spaces/threads-an-ai-xin-zheng-li/
├── space.json                 空間中繼資料：名稱、slug、runtime、入口
├── package.json               相依套件與 build scripts
├── AGENTS.md                  此空間的建置規則
├── DATA-PLAN.md               資料來源、決策與長期資料行為紀錄（含 v3.0 遷移紀錄）
├── app.db                     SQLite 資料庫（實際收藏資料，含完整原文）
├── app.db.pre-v3.bak          v3.0 遷移前備份（遷移前 app.db 的完整副本，勿刪、勿改）
├── icon.webp                  空間圖示
├── client/
│   ├── index.html
│   ├── build.mjs
│   └── src/
│       ├── App.tsx            主畫面與全部前端互動
│       ├── api.ts             前端呼叫後端 actions 的封裝
│       ├── main.tsx           React 入口
│       ├── theme.css          主題樣式
│       └── globals.d.ts
├── server/
│   └── src/
│       ├── actions.ts         全部後端 actions、同步狀態機、串文補齊、混合搜尋
│       └── schema.ts          Drizzle 資料表定義（v3.0 統一 7 表）
├── drizzle/
│   ├── 0001_initial.sql
│   ├── 0002_liked_posts_tables.sql
│   ├── 0003_v2_knowledge_upgrade.sql
│   ├── 0004_thread_continuations_tracking.sql
│   ├── 0005_auto_archive_settings.sql
│   ├── 0006_v3_normalized_unified_schema.sql   v3.0 正規化遷移
│   ├── 0007_v3_1_category_slug_media_semantics_thumbnail_prefilter.sql
│   │                                          v3.1 收尾對齊（slug／媒體語意／預篩）
│   └── meta/_journal.json     migration 紀錄
├── .space-build/              已發布前端 bundle（產生檔，勿手改）
├── client/dist/、server/dist/ 建置輸出（產生檔）
└── audits/                    建置驗證截圖與報告（產生檔）
```

放置原則：

- **原始碼**只改 `client/src/`、`server/src/` 與新增 `drizzle/` migration；`.space-build/`、`dist/`、`audits/` 是產生檔，不手動編輯。
- **實際資料**只放在空間目錄的 `app.db`；不要把收藏原文複製到設計文件或一般檔案區。`app.db` 約 7.9 MB（2026-12-13 遷移後實查，含 `search_text` 與索引；遷移前備份約 2.7 MB）。
- **代表縮圖圖檔**存空間 blob 儲存（`ctx.blobs`），資料庫只存 `thumbnail_blob_key` 與 metadata，不塞圖檔進 SQLite（見 7.3）。
- **schema 變更**必須同時改 `server/src/schema.ts` 並新增一支 `drizzle/NNNN_*.sql` migration；已套用的 migration 不回頭修改。
- **`app.db.pre-v3.bak` 是 v3.0 遷移的回滾點**，含全部收藏完整原文，比照私人資料保管；在 v3.0 穩定運行並確認無誤前不要刪除。

### 3.2 設計文件與排程

```text
~/workspace/your_files/threads-liked-space-spec/
└── threads-liked-space-spec.md   本文件（使用者可見的正式規格）

~/workspace/goals/threads-liked-posts-organizer/files/
├── threads-liked-space-design/threads-liked-space-design.md   v1 設計文件（歷史）
└── threads-liked-organized-2026-12-12.md                     首批 50 則分類清單

~/workspace/user/files/
├── Threads_____________v2__1__1_p40b.md     使用者提供的 v2 規格（歷史）
└── Threads_____________v2.2_0_684t.md       使用者提供的 v2.2 規格（歷史）

~/workspace/space_data/threads-an-ai-xin-zheng-li/   系統產生的預覽資料，非原始碼、非資料庫
```

排程由空間 action 排程機制管理（每 30 分鐘呼叫 `backfillTick`，排程名 `threads-liked-backfill-30m`），不在 `cron.d/` 以一般排程檔呈現。v3.0 遷移前此排程曾暫停，現已確認恢復正常運行（2026-12-13 21:25 CST 執行成功、下一次約 22:25 CST，見第 12 節）；IG 空間排程與此完全獨立。代表縮圖共用存檔位於 `~/workspace/your_files/threads-collection-thumbnails/`（`<mediaId>.webp`／`.jpg`），與空間 blob 為同一份壓縮圖的雙邊共用副本，供日後推送外部網站、不重複請求 Threads。

## 4. 權限、存取邊界與隱私

### 4.1 誰能存取什麼

| 主體 | 權限 | 說明 |
|---|---|---|
| 使用者本人 | 讀寫空間全部整理資料 | 在空間介面搜尋、分類、標籤、狀態、星號、筆記、批次操作、歸檔設定、匯出、暫停／恢復同步 |
| Muse 背景 agent | 經使用者已連結的 Threads 帳號唯讀抓取；把結果寫回本空間 | 只讀按愛心清單與貼文回覆串；不按愛心、不留言、不追蹤、不改動帳號任何狀態 |
| 空間後端 actions | 讀寫 `app.db` 與空間 blob | 所有入庫與整理變更都經 actions 驗證後寫入；前端不直接連資料庫 |
| 外部網站（規劃中） | 只接收推送 | 日後由推送任務主動 POST 到使用者自己的網站；網站不能直接讀本空間資料庫 |
| 其他人／公開網路 | 無 | 本空間與設計文件未設定公開分享；完整原文不對外提供 |

帳號憑證不存放在本空間程式碼、設計文件或資料庫欄位中；Threads 存取走 Muse 已連結帳號的連接器。資料庫只保存貼文內容、作者帳號、原文連結、互動數字與整理狀態；回溯游標只存於 `sync_cursors.next_cursor`，不寫入文件、不對外顯示。

### 4.2 檔案系統權限（2026-12-13 遷移後實查）

| 路徑 | 權限 | 解讀 |
|---|---|---|
| `ts-spaces/threads-an-ai-xin-zheng-li/` | `755`（`rwxr-xr-x`） | 工作區 VM 內目錄可讀與進入；這是 VM 內部檔案權限，不代表公開到網際網路 |
| `app.db` | `644`（`rw-r--r--`） | VM 內程序可讀；空間對外存取仍由 Muse 帳號與空間發布機制控制 |
| `app.db.pre-v3.bak` | `640`（`rw-r-----`） | 僅擁有者與群組可讀；遷移回滾點，比照私人資料保管 |
| 設計文件 | `660`（`rw-rw----`） | 僅擁有者與群組可讀寫 |

維運規則：不要為了「方便」把 `app.db` 或設計文件改成全域可寫，也不要直接用 SQLite 工具改 `app.db`；資料修正應經後端 action 或新 migration，否則容易破壞回溯游標、串文檢查狀態與搜尋索引的一致性。需要備份時，備份對象是整個空間目錄（含 `app.db`、`app.db.pre-v3.bak` 與 `drizzle/`）。

### 4.3 操作權限分級

- **一般整理**（分類、標籤、狀態、筆記、批次）：使用者在介面直接執行；批次超過 50 則需二次確認，批次預設略過星號精選。
- **同步控制**（立即同步最新、立即載入更舊、立即補齊串文、暫停／恢復回溯、限速後恢復）：使用者在介面觸發；排程只呼叫 `backfillTick`，限速暫停時排程不會自行恢復。
- **結構變更**（新增欄位、改 schema、改分類體系）：屬於程式變更，須改原始碼並新增 migration；介面只提供單則改派到既有分類或自訂分類名稱（自訂分類自動寫入 `categories` 表）。
- **Threads 寫入**：完全不啟用。即使連接器支援發文或回覆，本空間也不呼叫。

## 5. 資料來源與實測前提

| 來源 | 連接器讀取 | 用途 |
|---|---|---|
| 按愛心清單 | `liked-media --first 50`，可帶分頁游標往更舊翻 | 全量回溯、6 小時增量同步；回傳 `total_count`、`has_next_page`、`end_cursor` |
| 貼文回覆串 | `fetch-post-comments --post-ids <最多 10 則> --author-id <作者 ID> --sort-order asc --limit 50` | 抓作者自我連續回覆，合併為完整原文 |
| 代表縮圖（備援） | `hatch-zeitgeist --raw --post-url <url>` 逐則回傳單張代表圖 | 規範與管線見 13.5；每批 30 則，純文字無連結者本地預篩不查詢 |

實測結論（設計前提）：

- `liked-media` 只回傳串文的**第一則**（首篇 caption），不含任何續文或回覆欄位；2026-12-13 實測確認 `comment_count` 為空、無回覆資料。完整文章必須另抓回覆串合併，這是 v2.1 修正「看全文不完整」的根因。
- 每則回傳：`media_id`、原文連結、作者帳號／名稱／`user_id`、發布時間（`Asia/Taipei` 牆鐘時間）、媒體型態與輪播子項、愛心／轉發／引用數、首篇 caption。作者 `user_id` 是回覆串過濾的關鍵。
- 回覆串有兩種鏈形，皆已用真實收藏驗證：續文全部回覆首篇（`parent_id` = 首篇 `media_id`），或逐則接力回覆（`parent_id` = 前一則續文的 `comment_id`）。保留規則：作者相同，且父節點是首篇或已保留的續文；作者回覆讀者的單點對話（父節點是讀者留言）排除。
- 按愛心總數建立時 1,661 則，遷移時實查 1,667 則；總數是進度分母，會隨新按愛心變動，不是完成判定條件（見 8.1）。
- 作者頭像與媒體圖是會過期的簽章連結，不保存、不熱連結。
- 沒有「按愛心時間」欄位；清單順序即按愛心新舊順序。v3.0 以 `collected_sort_key`＋`collection_precision` 明確記錄收藏順序的來源與精度（7.3），不再只靠貼文發布時間排序。已收錄貼文發布日期範圍實查為 2024-01-08 至 2026-12-12。

## 6. 分類與標籤

### 6.1 八大主分類（與 IG 統一）

v3.0 起分類存於 `categories` 資料表，`items.category_id` 以外鍵參照；v3.1 起 `categories` 新增 `slug TEXT NOT NULL DEFAULT ''`＋UNIQUE 索引 `categories_slug_idx`（D1）。八大主分類的名稱、色票、排序與固定英文 slug 與 IG 空間完全一致。**本地數字 id 不重排**：Threads 健身運動／髮型／造型／台北活動／美食／旅遊／金融與其他學習／娛樂／生活／其他為 id 4–8，IG 同名分類 id 不同（對帳報告 3.3），因此 `category_id` 只作本庫外鍵，**外部推送與跨庫識別一律輸出 `category_name`＋`category_slug`**，不得以本地 id 作跨庫識別。

| sort_order | 主分類 | slug | 顏色 | 範疇 | 遷移後 1,521 則 |
|---:|---|---|---|---|---:|
| 0 | AI／Agent／開發工具 | `ai-agent-devtools` | 紫 `#7c3aed` | AI 模型、Agent 架構、開發工具、程式與產品實作 | 823 |
| 1 | 語言學習 | `language-learning` | 青綠 `#0d9488` | 多益、英日語方法、單字文法與資源 | 108 |
| 2 | Karina／aespa | `karina-aespa` | 紅 `#e11d48` | Karina 與 aespa 相關動態、影音與資訊 | 13 |
| 3 | 健身運動 | `fitness-sports` | 綠 `#65a30d` | 健身、重訓、跑步、瑜珈、增肌減脂 | 10 |
| 4 | 髮型／造型 | `hairstyle-fashion` | 洋紅 `#c026d3` | 髮型、剪燙染、瀏海、穿搭造型 | 12 |
| 5 | 台北活動／美食／旅遊 | `taipei-food-travel` | 琥珀 `#d97706` | 台北活動、餐廳推薦、旅遊攻略 | 301 |
| 6 | 金融與其他學習 | `finance-learning` | 藍 `#0284c7` | 金融投資、商業思維與跨領域學習 | 124 |
| 7 | 娛樂／生活／其他 | `life-entertainment` | 灰 `#78716c` | 生活、娛樂、雜項；同時是預設分類 | 130 |

規則：

- 每則恰有一個主分類，無法判斷時歸預設分類「娛樂／生活／其他」。
- 使用者可在單則面板改派到八大類，或自訂新分類名稱（上限 40 字）；自訂分類**寫入 `categories` 表**成為正式列（預設色 `#78716c`、`sort_order = 100`），並**自動產生唯一 slug**（名稱含 ASCII 字詞時取其小寫連字號形式，否則 `custom-<名稱雜湊>`，撞名加數字後綴；v3.1 前既有自訂分類由 migration 0007 回填 `custom-<id>`），自動出現在篩選列；沒有貼文的分類不顯示在篩選列。`ensureCategories` 亦會為任何 slug 為空的列補齊，確保每列都可推送。
- 使用者改分類或改標籤後，該則 `category_custom = 1`（鎖定），背景分類與串文補齊重算不得改派。遷移時星號與鎖定皆為 0，無人工紀錄受影響。
- **一次性關鍵字重分類**（遷移時執行）：未鎖定且原屬「金融與其他學習／娛樂／生活／其他」的舊文，摘要或全文命中健身關鍵字（健身、重訓、深蹲、臥推、硬舉、馬拉松、瑜珈、增肌、減脂）改派健身運動（10 則），命中髮型關鍵字（髮型、剪髮、燙髮、染髮、瀏海、穿搭）改派髮型／造型（12 則）。其餘分類不動；此為一次性遷移步驟，不是常態規則。

### 6.2 標籤（多對多正規化）

- 標籤拆為 `tags(id, name UNIQUE, origin)` 與 `item_tags(item_id, tag_id)` 兩表（複合主鍵防重複）；原 `posts.tags` JSON 陣列於遷移時逐項拆解入表（170 個不重複標籤、3,495 組配對，13.6）。`origin` 記錄來源（`ai`／`user`）。
- AI 每則給 2–3 個繁中短標籤，最多保存 5 個，每個上限 30 字。
- **受控詞彙表**：同步與串文補齊任務會帶入目前高頻 40 個標籤（以 `item_tags` 計數統計），AI 優先重用既有標籤，避免近義詞碎片化。
- 使用者手動改標籤後整組取代並鎖定；批次「加標籤」是附加而非取代（去重後上限 5 個），同樣鎖定。
- 前端在選定主分類後，動態顯示該分類下最常用的 Top 8 標籤供交集篩選；標籤篩選為單選，與分類、時間、狀態、搜尋條件取交集。

## 7. 資料庫設計

資料庫為單一 SQLite 檔 `app.db`，以 Drizzle ORM 存取（`server/src/schema.ts`），結構變更以 `drizzle/` migration 套用。v3.1 實作共 **8 張應用資料表**（統一 7 表規格中的 `categories`、`items`、`item_contents`、`tags`、`item_tags`、`external_push_state`、`sync_cursors`、`app_settings`；`categories` 5 欄、`items` 38 欄、`item_contents` 14 欄），外加已落盤的 FTS5 虛擬表 `items_fts` 與系統表（下）。原 `posts`、`sync_meta` 兩表已於 migration 0006 轉換後移除；沒有 embedding 欄位。

**系統表清單（D6 補齊，非應用 schema）**：`__drizzle_migrations`（migration 紀錄）、`hatch_refresh_status`（背景任務狀態）、`sqlite_sequence`（AUTOINCREMENT 內部表），以及 FTS5 影子表 `items_fts_data`、`items_fts_idx`、`items_fts_content`、`items_fts_docsize`、`items_fts_config`。這些表由框架／SQLite 維護，actions 不直接寫入，備份與還原時隨整個 `app.db` 一併處理。

**維持現狀定案**：① D11 兩庫 `items` 欄位物理順序不同（IG 縮圖欄位在表尾、Threads 在分類欄位之前），**不重建表調整順序**；所有共用查詢與推送程式一律明列欄位名稱，禁止依賴 `SELECT *` 欄位位置（`listExternalPushQueue` 已照此實作）。② D1 分類數字 id 不重排（6.1）。③ D5 `retry_count` 定案為 **IG 媒體理解／AI 流程專屬欄位**，Threads 不新增、無對應欄位，此為預期平台差異。

### 7.1 關聯總覽

```text
categories ──1:N── items ──1:1── item_contents（冷資料長文）
                     │  └──1:1── external_push_state（外部推送狀態）
                     └──N:M── tags（經 item_tags）
sync_cursors（每來源一列；Threads 只有 threads_liked 一列）
app_settings（key/value：自動歸檔、串文補齊時間、schema 版本、FTS 重建旗標）
items_fts（FTS5 trigram 虛擬表，索引 items.search_text，已落盤）
```

外鍵以欄位參照維護（`items.category_id` → `categories.id`、`item_contents.item_id`／`external_push_state.item_id`／`item_tags.item_id` → `items.id`），SQLite 層未宣告 `FOREIGN KEY` 約束，完整性由 actions 保證；刪除貼文功能未提供（封存是軟刪除），因此沒有 cascade 刪除路徑。索引：`items.media_id` UNIQUE、`items_collected_sort_key_idx`（`collected_sort_key DESC`，收藏順序新到舊，D8 補明方向）、`items_category_id_idx(category_id)`、`items_status_idx(status)`（D4：IG 於 v2.1 補齊同名索引與 DESC 方向，兩庫一致）、`categories.name` UNIQUE、`categories_slug_idx` UNIQUE（`slug`，v3.1 新增）、`tags.name` UNIQUE、`item_tags` 複合主鍵。

### 7.2 `categories` 與 `items`（熱資料主表）

`categories`：`id` INTEGER PK AUTOINCREMENT、`name` TEXT NOT NULL UNIQUE、`color` TEXT NOT NULL 預設 `#78716c`、`sort_order` INTEGER NOT NULL 預設 0、`slug` TEXT NOT NULL 預設 `''`＋UNIQUE 索引 `categories_slug_idx`（v3.1，物理順序為表尾後加欄位）。八大主分類於遷移時種入、slug 於 migration 0007 回填固定值（6.1）；自訂分類以 `sort_order = 100` 寫入同表並自動產生 slug。後端 `ensureCategories` 會補齊缺漏的八大類與空 slug，`categoryIdFor` 負責「名稱→id，不存在就建列（附 slug）」。

`items` 只存列表與篩選需要的熱資料，`getState` 只讀此表（加標籤與分類）：

| 欄位群 | 欄位 | 說明 |
|---|---|---|
| 識別 | `id` PK、`media_id` TEXT UNIQUE | Threads 貼文唯一 ID，去重與更新主鍵；遷移時保留原 `posts.id`，既有參照不失效 |
| 作者 | `author_username`、`author_name`、`author_id` | `author_id` 為作者數字 ID，供回覆串過濾作者本人 |
| 連結 | `url` | 原文連結 |
| 型態 | `post_type`、`media_type`、`media_count` | `post_type` 統一小寫（`text`／`image`／`carousel`／`video`，由 `media_type` 推導）；`media_type` 保留 Threads 原值。**媒體語意定案（D2／D3）**：`media_count = 0` 且 `media_type = 'TEXT_ONLY'` 代表純文字無媒體附件（Threads 適用）；有媒體時 `media_count >= 1`（IG 恆 >= 1）。預設值 `media_type = 'TEXT_ONLY'`、`media_count = 0` |
| 分類標籤 | `category_id`、`category_custom` | 見第 6 節；標籤在 `tags`／`item_tags` |
| 摘要 | `summary` | 1–2 句繁中核心摘要，基於完整串文撰寫；補齊續文後自動重寫 |
| 行動狀態 | `status` | `inbox` 待看／`actionable` 待實作／`reference` 永久參考／`archived` 封存。**舊冗餘 `archived` 布林欄位已移除**，封存只看 `status` |
| 閱讀狀態 | `is_read`、`is_starred`、`note` | 筆記上限 1,000 字 |
| AI 狀態 | `ai_status` | `pending`／`basic_done`／`enriched_done`／`failed`（取代舊 `ai_processed`；遷移對映：已處理且串文已檢查→`enriched_done`，已處理未檢查→`basic_done`，其餘→`pending`） |
| 回顧 | `last_reviewed_at` | 每日回顧上次檢視時間（毫秒時間戳） |
| 平台專屬 | `like_count`、`repost_count`、`quote_count`、`thread_parts`、`thread_checked` | Threads 輕量欄位；每次同步更新互動數；`thread_checked` 檢查過就不再輪詢，`thread_parts` 為合併總則數 |
| 搜尋 | `search_text` | 混合搜尋的索引文字（7.8），小寫、上限 20,000 字 |
| 時間戳 | `imported_at`、`updated_at` | 毫秒時間戳；`updated_at` 同時是外部推送的增量水位（7.6），推送紀錄不得觸碰它 |

入庫上限由 action 驗證：`raw_text` 60,000 字、`root_text` 20,000 字、單則續文 10,000 字且最多 30 段、標籤最多 5 個各 30 字、連結與實體各最多 20 項。全文只增不減保護：同步寫入時，較短的新文字不會覆蓋已儲存的較長完整原文；單則「重新檢查串文」是唯一從首篇重建的路徑。

### 7.3 代表縮圖與新增欄位（v3.0 新增、v3.1 補圖管線落地，與 IG 完全相同）

本節完整列出 v3.0 在 `items` 新增的全部欄位：9 個代表縮圖欄位、收藏順序兩欄、標準化時間與型態欄位，並補齊 v3.1 媒體預設語意（D2／D3／D8）。欄位名、型別、預設值與 IG 空間逐項相同（媒體預設的平台語意見下），外部網站推送 metadata 直接對映本節欄位。

**9 個代表縮圖欄位**（圖檔一律存空間 blob，不進 SQLite）：

| 欄位 | 型別／預設 | 說明 |
|---|---|---|
| `thumbnail_status` | TEXT，`pending` | 補圖狀態機：`pending` 待抓／`done` 已抓存／`missing` 確認無圖（如純文字無連結預覽）／`failed` 抓取失敗待重試（上限 3 次嘗試）。遷移時全部 1,521 則為 `pending`；v3.1 本地預篩後 `missing` 120、`pending` 1,401（13.7） |
| `thumbnail_blob_key` | TEXT，可空 | 空間 blob 儲存的圖檔鍵；前端經 `getState` 取得由它換發的 `thumbnailUrl`，資料庫不存圖檔、不存簽章網址 |
| `thumbnail_width` | INTEGER，可空 | 壓縮後圖檔寬（px）；推送 metadata 的 `width` |
| `thumbnail_height` | INTEGER，可空 | 壓縮後圖檔高（px）；推送 metadata 的 `height` |
| `thumbnail_bytes` | INTEGER，可空 | 壓縮後圖檔位元組數，供容量估算與推送完整性檢查 |
| `thumbnail_content_type` | TEXT，`''` | 圖檔 MIME（如 `image/webp`、`image/jpeg`） |
| `thumbnail_is_representative_only` | INTEGER 0/1，`0` | 是否僅為代表圖：多圖／輪播貼文只取得一張時為 `1`，介面標註「代表縮圖（多圖貼文僅顯示一張）」；推送 metadata 的 `is_representative_only`。遷移時依 `media_type = 'CAROUSEL'` 預先標記 |
| `thumbnail_attempts` | INTEGER，`0` | 累計抓取嘗試次數，供失敗退避與人工檢視 |
| `thumbnail_fetched_at` | INTEGER，可空 | 成功抓存時間（毫秒時間戳） |

縮圖抓取與壓縮規範（每批 30 則、429 立即暫停、長邊 ≤1600px、WebP／JPEG 品質 82、一次抓取雙邊共用、公開／私人分流）見 13.5。**v3.1 補圖管線已實作**（`requestThumbnails`／`saveThumbnail`／`finishThumbnailBatch`，比照 IG）：`saveThumbnail` 驗證圖檔尺寸（長邊 ≤1600px、≤2.5 MB）後存空間 blob 並寫入上表欄位，輪播自動標 `thumbnail_is_representative_only = 1`；`finishThumbnailBatch` 記錄 `missing`／`failed`（累計 `thumbnail_attempts`），429 時全域暫停待手動恢復。**本地純文字預篩**：`thread_checked = 1` 且 `media_type = 'TEXT_ONLY'` 且 `item_contents.extracted_urls = '[]'` 的貼文直接在本地標 `missing`，**不打 `hatch-zeitgeist`**；預篩在 migration 0007、`getState`、補圖啟動、入庫與串文補齊時執行，日後若該則出現連結則重新排入 `pending`。前端顯示（有 `thumbnailUrl` 才顯示圖、代表圖標註、無圖維持分類色卡）與 `getState` 的 `thumbnailDone`／`thumbnailPending`／`thumbnailMissing` 計數已就緒，頁首另有「補代表縮圖」手動按鈕。

**收藏順序與時間標準化欄位**：

| 欄位 | 型別／預設 | 說明 |
|---|---|---|
| `collected_sort_key` | TEXT，`''` | 收藏順序排序鍵（字串降冪＝新到舊）。遷移與回溯列為遞減序號 `seq#%010d`；增量同步首次觀測的新收藏為觀測時間 ISO 字串，排序高於一切序號鍵 |
| `collection_precision` | TEXT，`sequence_estimated` | 收藏時間精度：`exact_observed`＝增量同步當下觀測到的新收藏（時間精確）；`sequence_estimated`＝回溯／遷移列，只有相對順序、無精確收藏時間。遷移後 1,521 則全為 `sequence_estimated` |
| `post_created_at` | TEXT，`''` | 貼文發布時間，統一標準化為 ISO 8601 含時區 `YYYY-MM-DDTHH:mm:ss+08:00`（遷移時由舊牆鐘字串 `YYYY-MM-DD HH:mm:ss` 轉換；只有日期者補 `T00:00:00+08:00`）。供顯示、時間篩選、歸檔判斷 |
| `post_type` | TEXT，`''` | 統一貼文型態：`text`／`image`／`carousel`／`video`（由 `media_type` 推導：`CAROUSEL`→`carousel`、`IMAGE`→`image`、`VIDEO`→`video`、其餘→`text`），與 IG 對齊供外部網站共用 |
| `media_type`／`media_count` | TEXT 預設 `'TEXT_ONLY'`／INTEGER 預設 `0` | Threads 原始媒體型態與張數。**語意定案（D2／D3）**：`media_count = 0` 且 `media_type = 'TEXT_ONLY'`＝純文字無媒體附件；有媒體時 `media_count >= 1`（輪播為子項數，IG 恆 >= 1）。入庫時 `normalizeMedia` 強制正規化（空型態→`TEXT_ONLY`／0，非純文字張數至少 1），同步訊息亦明定此規則；migration 0007 已修正既有列（13.7 實查零違規） |
| `ai_status` | TEXT，`pending` | AI 處理狀態四值（見 7.2），與 IG 的媒體理解狀態語意對齊 |
| `search_text` | TEXT，`''` | 混合搜尋索引文字（7.8） |

排序語意：列表預設依收藏順序新到舊（`collected_sort_key` 降冪）；遷移列的序號依發布時間新到舊、id 大到小賦予，作為收藏順序的估計。日後回溯新收錄的更舊貼文取得低於現有下限的遞減序號，增量新收藏以觀測時間排在最前，兩者不衝突。

### 7.4 `item_contents`（1:1 冷資料長文表＋Lazy Loading）

長文與萃取結果自 `items` 拆出，一則一列（`item_id` PK），結構與 IG 對齊：

| 欄位 | 型別／預設 | 說明 |
|---|---|---|
| `item_id` PK | INTEGER PK | 對映 `items.id` |
| `raw_text` | TEXT NOT NULL，`''` | 首篇＋作者續文合併後的完整原文 |
| `root_text` | TEXT NOT NULL，`''` | 只存首篇，讓續文可乾淨地重新合併 |
| `caption` | TEXT NOT NULL，`''` | 與 IG 對齊的文案欄位；Threads 遷移時以 `root_text` 填入 |
| `hashtags`、`mentions` | TEXT NOT NULL，`'[]'` | JSON 陣列字串（IG 對齊欄位，Threads 目前保留預設 `[]`） |
| `location_name` | TEXT NOT NULL，`''` | 地點名稱（IG 對齊欄位，目前保留空字串） |
| `media_summary`、`transcript`、`on_screen_text` | TEXT NOT NULL，`''`／`''`／`'[]'` | 媒體理解欄位（IG 對齊；Threads 目前保留預設值，日後影片逐字稿可直接寫入） |
| `transcript_truncated` | INTEGER NOT NULL，`0` | 逐字稿是否截斷（IG 對齊） |
| `saved_collections` | TEXT NOT NULL，`'[]'` | 珍藏分類清單 JSON（IG 專屬語意；Threads 保留預設 `[]`） |
| `extracted_urls`、`extracted_entities` | TEXT NOT NULL，`'[]'` | JSON 陣列字串：外部連結、關鍵實體，各最多 20 項；`extracted_urls = '[]'` 是縮圖本地預篩條件之一（7.3） |

讀取規則（效能定案）：`getState` 列表**不回傳**本表任何欄位；前端展開單則詳情時呼叫 `getItemContent(id)` 按需載入（Lazy Load）；唯 Markdown 匯出與外部網站推送佇列（`listExternalPushQueue`）在後端批次讀本表。搜尋不直接掃本表，而是經 `items.search_text` 索引（7.8）。

### 7.5 `tags` 與 `item_tags`

`tags(id INTEGER PK AUTOINCREMENT, name TEXT NOT NULL UNIQUE, origin TEXT NOT NULL 預設 'ai')`：`origin` 為 `ai`（AI 產生）或 `user`（使用者手動）；遷移時依原列是否鎖定推定。`item_tags(item_id INTEGER NOT NULL, tag_id INTEGER NOT NULL)` 複合主鍵，一則最多 5 個標籤（action 層限制）。標籤改名／合併日後只需改 `tags` 一列，不需掃全部貼文。

### 7.6 `external_push_state` 與外部推送 Actions（v3.0 新增表、v3.1 補齊 Actions）

獨立 1:1 表，記錄每則推送到使用者外部網站（Next.js＋GCP Cloud Run＋PostgreSQL＋Cloud Storage）的狀態；與 `items` 分表，避免更新推送紀錄誤觸 `items.updated_at` 而污染增量水位。

| 欄位 | 型別／預設 | 說明 |
|---|---|---|
| `item_id` PK | INTEGER PK | 對映 `items.id`；遷移時為全部 1,521 則預建列，migration 0007 亦補建缺列（`INSERT OR IGNORE`） |
| `pushed_item_updated_at` | INTEGER，可空 | 上次成功推送當下的 `items.updated_at`（毫秒時間戳）；空值＝從未推送 |
| `thumbnail_pushed_at` | INTEGER，可空 | 代表縮圖成功推送時間；空值＝縮圖尚未推送 |
| `push_attempts` | INTEGER NOT NULL，`0` | 累計推送嘗試次數 |
| `last_push_error` | TEXT NOT NULL，`''` | 最近一次推送錯誤訊息（成功後清除） |

**推送 Actions 已比照 IG 第 10 節實作、簽名相同**（第 10 節清單）：

- `listExternalPushQueue({ limit = 100 })`（上限 500）：回 `total` 與 entries（熱欄位、標籤、冷資料 `content`、縮圖 metadata、`needsThumbnailPush`）。增量條件：`items.updated_at > COALESCE(pushed_item_updated_at, 0)`（內容有更新）**或** `thumbnail_status = 'done' AND thumbnail_pushed_at IS NULL`（縮圖新完成）。**D9 防漏推**：查詢一律 `LEFT JOIN external_push_state` 搭配 `COALESCE(pushed_item_updated_at, 0)`，兼容預建列（Threads 現況 1,521 列）與未建列（IG 現況 0 列）兩種狀態，INNER JOIN 會漏推、禁止使用；查詢明列欄位名稱（D11），依 `collected_sort_key DESC, id DESC` 排序。分類輸出 `category`／`categoryName`＋`categorySlug`，**不輸出本地 `category_id` 作跨庫識別**（D1）。
- `recordExternalPush({ results })`（單次上限 500）：成功推進 `pushed_item_updated_at` 至該則目前 `items.updated_at`、含縮圖時蓋 `thumbnail_pushed_at`；失敗累計 `push_attempts` 並存 `last_push_error`。全程不觸碰 `items.updated_at`；無預建列時以 upsert 建列。
- `thumbnailManifest({ limit = 500, offset = 0, onlyDone = true })`：列代表縮圖 metadata（`mediaId`、原文連結、`categoryName`＋`categorySlug`、`blobKey`、`width`、`height`、`isRepresentativeOnly`、`bytes`、`contentType`、`fetchedAt`、狀態），供推送重用已抓圖檔、不重複請求 Threads。
- 單則／批次更新雙名註冊：`updateItem`＝`updatePost`、`bulkUpdateItems`＝`bulkUpdatePosts`（同一 defineAction、簽名完全相同），達成雙空間 Action 介面一致；舊名保留相容。

實際 POST 到外部網站的推送任務（API POST、圖片傳輸、簽名驗證、失敗重送排程）待使用者網站端點就緒後接上，屆時以平台＋`media_id` 冪等 upsert、分類以 `category_name`＋`category_slug` 對映；介面與 metadata 規範見收集冊 API 合約與 13.5。現況實查 1,521 列皆未推送（水位皆空）。

### 7.7 `sync_cursors` 與 `app_settings`

`sync_cursors`（每來源一列，主鍵 `source_key`；Threads 只有 `threads_liked` 一列，IG 為 `ig_liked`／`ig_saved` 兩列）：

| 欄位 | 型別／預設 | 說明 |
|---|---|---|
| `source_key` PK | TEXT PK | `threads_liked` |
| `current_month`、`month_seq` | TEXT 可空／INTEGER NOT NULL 預設 `0` | IG 逐月回溯欄位；Threads 保留空值／0，結構對齊 |
| `next_cursor` | TEXT，可空 | 往更舊翻頁的分頁游標；遷移時自舊 `sync_meta` **原值複製**（90 字元，v3.1 實查仍為 90），不寫入文件或對外顯示 |
| `backfill_status` | TEXT NOT NULL，`'idle'` | `idle`／`running`／`paused`（手動暫停）／`paused_rate_limit`（限速暫停）／`completed` |
| `backfill_done` | INTEGER NOT NULL，`0` | 回溯是否完成（游標耗盡且狀態 `completed` 時為 1）；取代舊 `has_next` 的反向語意 |
| `target_count` | INTEGER，可空 | Threads 回報的按愛心總數（進度分母，遷移時 1,667） |
| `last_latest_sync_at` | INTEGER，可空 | 上次增量同步時間（毫秒），決定 6 小時到期 |
| `last_error`、`updated_at` | TEXT NOT NULL 預設 `''`／INTEGER NOT NULL | 最近錯誤訊息與列更新時間（毫秒） |

`app_settings(key TEXT PK, value TEXT NOT NULL 預設 '')` key 清單：`auto_archive_before_days`（空缺／空值＝自動歸檔關閉）、`auto_archive_action`（`read`／`archive`）、`last_thread_enrich_at`（串文補齊節流，毫秒）、`last_thumbnail_batch_at`（補圖批次節流，毫秒，v3.1 新增）、`backfill_cooldown_until`（歷史欄位，現行手動恢復規則下不作恢復依據）、`schema_version`（現值 `threads-v3.1`）、`fts_rebuild_pending`（一次性遷移旗標：`1`＝下次讀取／排程時強制重建 FTS 索引，重建後歸 `0`，見 7.8；D7 補入本清單）。舊 `sync_meta` 的設定值於遷移時逐項拆入本表，自動歸檔維持關閉（v3.1 實查無天數鍵、動作 `read`）。

### 7.8 `items_fts` 與 `search_text`（混合搜尋索引）

- `items.search_text` 彙整摘要、合併後全文、作者帳號／名稱、分類名、筆記、標籤、關鍵實體、外部連結，小寫化、上限 20,000 字；內容或整理狀態變更時由後端重建該列。
- `items_fts` 為 FTS5 trigram 虛擬表（`fts5(search_text, tokenize='trigram')`），索引 `search_text`，**懶建立**：`getState`、`searchItems` 與 `backfillTick` 皆會呼叫 `ensureSearchIndex`，確保即使不開頁面也會在排程落盤；若執行環境 SQLite 不支援 FTS5，自動退回 LIKE，不中斷功能。
- 遷移完成後 `fts_rebuild_pending = 1`，首次讀取／排程時強制全量重建（清空後以新 `search_text` 重灌），確保無舊分類詞殘留；索引列數與 `items` 不一致時亦自動重建。**v3.1 落盤驗證（D7／D10）**：正式庫 `items_fts` 虛擬表與 5 張影子表（`items_fts_data`／`_idx`／`_content`／`_docsize`／`_config`）已實體建立、共 1,521 列與 `items` 一致，`fts_rebuild_pending` 已清除為 `0`；混合搜尋實測命中「健身運動」FTS 10、「健身」LIKE 12、「Karina」FTS 14（13.7）。

### 7.9 Migration 歷程與遷移程序

| Migration | 內容 |
|---|---|
| `0001_initial.sql` | 空間模板初始表（已被 0002 取代） |
| `0002_liked_posts_tables.sql` | 建立 `posts`、`sync_meta`（v1） |
| `0003_v2_knowledge_upgrade.sql` | v2 知識升級：全文、萃取、標籤、行動狀態、回溯狀態 |
| `0004_thread_continuations_tracking.sql` | v2.1 串文追蹤：`author_id`、`root_text`、`thread_checked`、`thread_parts` |
| `0005_auto_archive_settings.sql` | v2.2 自動歸檔設定 |
| `0006_v3_normalized_unified_schema.sql` | **v3.0 正規化**：建 8 張新表、種入八大分類、逐表轉換（分類字串→外鍵＋一次性關鍵字重分類、標籤 JSON 拆表、長文拆冷表、游標與設定拆表、時間標準化、收藏序號賦值、`search_text` 重建、索引建立），最後移除 `posts`／`sync_meta` |
| `0007_v3_1_category_slug_media_semantics_thumbnail_prefilter.sql` | **v3.1 收尾對齊**：`categories` 加 `slug`＋回填八大固定 slug（既有自訂分類 `custom-<id>`）＋UNIQUE 索引；媒體語意正規化（空 `media_type`→`TEXT_ONLY`、非純文字 `media_count < 1`→1、純文字→0）；純文字無連結已檢查列本地標縮圖 `missing`；補建缺漏 `external_push_state` 列；確認三支 items 索引（排序 DESC）；`schema_version = threads-v3.1`。全程本地 SQL，未呼叫 Threads API、未動游標與人工狀態 |

v3.0 遷移程序（安全鐵律的執行紀錄）：①暫停 `threads-liked-backfill-30m` 排程；②備份 `app.db.pre-v3.bak`（複製當下與 `app.db` SHA-256 相同）；③先在備份副本試跑 migration 並對帳筆數；④套用正式庫；⑤實查遷移前後總筆數、串文成果、游標與設定一致（13.6）；⑥發布驗證後恢復排程。全程未呼叫 Threads API、未刪庫重抓、未遺失游標。v3.1 migration 0007 為加欄位／回填／標記型本地變更，不刪表、不重排 id、不動游標，套用後以唯讀實查對帳（13.7）。

## 8. 同步狀態機

排程每 30 分鐘呼叫 `backfillTick`；使用者按「立即同步最新」或「立即載入更舊的 50 則」呼叫 `requestSync`。同一時間只允許一個背景任務執行（已在跑時不重複啟動）。狀態存於 `sync_cursors('threads_liked')` 與 `app_settings`，語意與 v2.2 相同，僅儲存位置改變。

`backfillTick` 決策優先序：

1. 先 `ensureSearchIndex`（FTS 落盤／一次性重建，純本機），再套用自動歸檔規則（純本機操作，不讀 Threads；同步暫停期間照常執行）。
2. `paused_rate_limit` → 不啟動任何 Threads 工作，回 `paused`。
3. 已有背景任務在跑 → 回 `already-running`。
4. 尚無任何貼文 → 首次匯入最新一頁。
5. 距 `last_latest_sync_at` 超過 6 小時（或從未同步）→ 增量同步最新一頁；**回溯期間與手動暫停回溯期間都執行**，該輪回溯延後一格。
6. 手動暫停（`paused`）→ 回 `paused`，不回溯。
7. 有未檢查串文的舊貼文且補齊到期（回溯期間至多每小時一批；回溯完成後每輪可跑）→ 串文補齊一批 50 則，優先於下一頁回溯一輪。
8. 代表縮圖補抓到期（回溯期間至多每小時一批 30 則、與串文補齊輪流；回溯完成後每輪可跑）→ 先本地預篩標 `missing`，再補抓一批；無待抓目標時落回下一步。
9. 尚未回溯完成且有游標 → 回溯更舊一頁；游標遺失但未完成 → 重新播種游標（從最新頁重翻、靠 `media_id` 去重）。
10. 皆完成 → 回 `up-to-date`。

### 8.1 全量回溯

- 每輪以保存的 `next_cursor` 抓更舊一頁（50 則），連同每則的作者串文一併抓取合併後入庫，再推進游標。新收錄列的 `collection_precision = sequence_estimated`，`collected_sort_key` 賦予低於現有下限的遞減序號。
- **完成判定只看游標耗盡**（`backfill_done = 1`）；`target_count` 只供進度條估算（剩餘頁數＝⌈(總數－已收錄)／50⌉），不作終止條件。
- 已入庫貼文在回溯中再次出現時，只更新互動數字等非人工欄位，不重新分類、不覆蓋人工狀態；背景任務對已知貼文回傳空摘要／空分類表示「保留原值」。
- 游標失效／過期：背景任務回報 `outcome = cursor_expired`，伺服器重置游標並從最新頁重新往下翻，靠去重跳過已收錄者，自我修復、不漏抓。

### 8.2 增量同步（6 小時）

- 抓最新一頁（50 則）連同作者串文；新貼文完整入庫並標未讀，`collection_precision = exact_observed`、`collected_sort_key` 為觀測時間；已知貼文更新互動數字，缺全文／標籤的舊列順帶補齊。
- 增量同步不倒退回溯游標；失敗時仍標記 `last_latest_sync_at`，改以 6 小時節奏重試，不堵住每一輪排程。
- 已知限制：兩次增量同步之間若新按愛心超過 50 則，超出部分等回溯或游標重翻經過時收錄，不會永久遺漏。

### 8.3 串文合併與補齊

- **新入庫即合併**：每一頁同步都對尚未檢查串文的貼文批次抓回覆串（每呼叫最多 10 則、以作者 ID 過濾），依第 5 節保留規則合併續文，寫入 `item_contents.raw_text`、`items.thread_parts` 並標 `thread_checked = 1`；檢查過就不再輪詢。摘要、分類、標籤、實體、連結都基於合併後全文產生，`search_text` 隨之重建。
- **舊資料補齊佇列**：`thread_checked = 0` 的列由背景批次從最新開始每批 50 則補齊；回溯期間至多每小時一批，回溯完成後每輪一批；使用者也可按「立即補齊串文」整批執行，或對單則即時抓取（重新檢查從首篇重建合併）。
- **摘要連動重寫**：補齊發現續文時以完整文章重寫摘要並重估分類／標籤；使用者鎖定者不被改派。無續文者只標檢查完成。
- 冪等性：已檢查貼文的重複補齊結果直接略過（單則重新檢查除外）；連結與實體合併去重後上限 20 項。

### 8.4 限速與錯誤

- 任一步驟遇 429（含補圖批次的備援查詢）：背景任務停止抓取並以 `outcome = rate_limited` 回報；若是在抓串文時觸發，已抓到的該頁貼文照常入庫後再暫停；補圖已存圖檔保留，未完成者留待恢復後續抓。`backfill_status` 標 `paused_rate_limit`，介面顯示暫停與「恢復」按鈕。恢復只由使用者手動觸發，恢復當下立即啟動下一單位同步。**此暫停只影響 Threads 空間，IG 空間排程與限速狀態互不干涉。**
- 其他錯誤：以 `outcome = error` 回報，不推進游標、不刪除資料；串文補齊錯誤標記嘗試時間，改以每小時節奏重試。
- 限速或手動暫停期間，搜尋、分類、批次、回顧、匯出等本機功能照常可用。

## 9. 搜尋（混合搜尋，與 IG 統一）

v3.0 起搜尋改為與 IG 相同的**字串長度分流混合策略**，由後端 `searchItems` 執行、回傳命中 id 清單、實際模式與命中總數，介面顯示模式（FTS／LIKE／混合）與筆數：

- 查詢以空白切成關鍵詞（最多 8 詞），每詞都必須命中（AND 交集），比對不分大小寫。
- **≥3 字元的詞**走 FTS5 trigram 索引（`items_fts MATCH`），享受全文檢索速度；**1–2 字元的詞**退回 `search_text LIKE '%kw%'` 子字串比對（中文短詞如「多益」「健身」反而更易命中），並跳脫 `%`／`_`／`\` 避免萬用字元誤傷。
- 每詞結果上限 2,000 筆，避免 UI 凍結；FTS 不可用時該詞自動退回 LIKE，模式回報如實反映。
- 搜尋範圍經 `search_text` 涵蓋：摘要、合併後完整原文、作者帳號／名稱、分類名、筆記、標籤、關鍵實體、外部連結。分類或標籤變更後 `search_text` 與 FTS 列同步重建，不留舊詞。
- 驗證：沙盒（備份副本）「健身運動」FTS 命中 10、「健身」LIKE 命中 12、「Karina」FTS 命中 14；v3.1 正式庫 FTS 落盤後唯讀實測相同命中數（13.7），與分類分佈相符。

## 10. 後端 actions（實際清單）

Action 命名與 IG 空間統一（`getState`／`getItemContent`／`searchItems`／`exportMarkdown` 等共用名）：

| Action | 功能 |
|---|---|
| `getState` | 回傳熱資料清單（`items`＋標籤＋分類色票，不含長文）、總數、回溯進度／狀態、未檢查串文數、縮圖三態計數、每日回顧 ID、自動歸檔設定、同步狀態；首次呼叫時觸發 FTS 強制重建 |
| `getItemContent` | 以 id 懶載入單則冷資料（完整原文、首篇、萃取連結／實體、IG 對齊欄位）供展開詳情 |
| `searchItems` | 混合搜尋（第 9 節），回命中 id、模式、總數 |
| `exportMarkdown` | 後端讀 `item_contents` 產生 Markdown（指定 id 或篩選條件），前端下載 |
| `requestSync` | 手動啟動同步（`latest` 最新一頁／`more` 更舊一頁） |
| `backfillTick` | 排程每 30 分鐘呼叫；先套用自動歸檔，再跑同步決策（第 8 節） |
| `setBackfillPaused` | 手動暫停回溯，或恢復同步（含限速暫停恢復，恢復當下立即啟動） |
| `saveLikedPosts` | 背景任務回寫入口：一頁貼文入庫／合併、推進游標、限速／游標失效／錯誤結果；單次上限 60 則 |
| `requestThreadEnrich` | 手動啟動串文補齊（整批 50 則或指定單則重新檢查） |
| `saveThreadContinuations` | 串文補齊回寫：合併續文、重寫摘要、重估分類／標籤（鎖定者除外）、限速結果；單次上限 60 則 |
| `updateItem`／`updatePost` | 單則更新行動狀態、已讀、星號、分類、標籤、筆記、封存；改分類／標籤自動鎖定。雙名同一實作（`updateItem` 為雙空間統一名，`updatePost` 為舊名別名） |
| `markRead` | 批次標已讀／未讀（以 ID，單次上限 2,000 則） |
| `bulkUpdateItems`／`bulkUpdatePosts` | 批次更新已讀、行動狀態、分類、加標籤；以明確 ID 或篩選條件指定，可略過星號／永久參考；單次 ID 上限 5,000。雙名同一實作（`bulkUpdateItems` 為統一名） |
| `updateArchiveSettings` | 保存自動歸檔天數與動作（`app_settings`），保存當下立即套用一次並回報處理則數 |
| `markReviewed` | 標記每日回顧已檢視，7 天內不重抽（候選不足時放寬） |
| `listExternalPushQueue` | 外部推送增量佇列（7.6）：LEFT JOIN＋COALESCE 防漏推、明列欄位、輸出 `categoryName`＋`categorySlug` 與冷資料／縮圖 metadata；與 IG 同簽名 |
| `recordExternalPush` | 回寫推送結果至 `external_push_state`（水位／縮圖時間／嘗試／錯誤），不觸碰 `items.updated_at`；與 IG 同簽名 |
| `thumbnailManifest` | 代表縮圖 metadata 清單（分頁、`onlyDone`），供推送重用已抓圖檔；與 IG 同簽名 |
| `requestThumbnails` | 手動啟動代表縮圖補抓一批 30 則（先本地預篩）；同步中或限速暫停時不啟動 |
| `saveThumbnail` | 存入一張壓縮後代表圖（驗證尺寸／大小）至空間 blob 並寫 metadata；與 IG 同簽名 |
| `finishThumbnailBatch` | 結束補圖批次：記錄 `missing`／`failed`，或 429 全域暫停待手動恢復；與 IG 同簽名 |

篩選條件物件（批次與匯出共用）：`category`、`tag`、`query`、`view`（all／inbox／actionable／reference／starred／archived／unread／read）、`dateBefore`、`dateAfter`、`isRead`。輸入皆以 zod schema 驗證（長度、數量、enum 上限）；入庫採「空值保留原值」，人工欄位永不覆寫，媒體欄位經 `normalizeMedia` 正規化（D2／D3）。Markdown 匯出 frontmatter 含 `category_slug`。尚未實作的只有實際 POST 到外部網站的推送任務本體（佇列／回寫／manifest actions 已就緒，見 7.6）。

## 11. 前端功能

- **頁首狀態**：已整理則數／按愛心總數、回溯進度條與剩餘頁數估算、串文未檢查則數與「立即補齊串文」按鈕、縮圖 done／pending／missing 計數與「補代表縮圖」按鈕、限速／手動暫停提示與恢復按鈕；另有立即同步最新、批次歸檔設定（齒輪）入口。首次開啟且無資料時自動開始匯入。
- **每日歷史回顧**：置頂卡片，每日固定精選 2 則（發布超過 30 天、未封存；優先待實作／永久參考，其次星號，再其次全部舊收藏；以日期種子決定性輪替，同日重整不換題；已檢視者 7 天冷卻）。
- **雙層篩選**：第一層主分類膠囊（全部＋八大類＋自訂分類，含則數、色票與未讀徽章）；第二層動態顯示目前分類下 Top 8 標籤，交集篩選。
- **工具列**：全文搜尋框（後端混合搜尋，顯示模式與命中數）、時間範圍（全部時間／近 7 天／近 30 天／3 個月以前／6 個月以前／1 年以前／指定日期之前）、狀態頁籤（全部／未讀／已讀／待實作／永久參考／星號精選／已封存）、排序（收藏順序／最新貼文／最早貼文／愛心最多）、匯出 Markdown。封存項目只在封存頁籤出現，不計入已整理數與未讀數。
- **貼文卡片**：字母頭像、@作者、相對日期、未讀徽章、摘要、筆記、分類膠囊、標籤、愛心／轉發數、媒體標籤；有代表縮圖時顯示圖，多圖貼文標註「代表縮圖（多圖貼文僅顯示一張）」，無圖維持分類色卡；`thread_parts > 1` 顯示「作者串文共 N 則」徽章。展開原文時以 `getItemContent` 懶載入完整 `raw_text`；尚未檢查串文者顯示提示與單則「補齊串文」按鈕，已檢查者可「重新檢查串文」。
- **單則操作**：看原文（新分頁開 Threads）、標已讀、星號、行動狀態、分類／標籤／筆記編輯面板（筆記上限 1,000 字）、封存／取消封存。
- **批次操作**：逐則勾選、Shift 連選、「選取本頁」後出現橫幅可跨頁全選符合目前篩選條件的全部則數；底部浮動工具列提供標已讀／未讀、封存／取消封存、改行動狀態、改分類、加標籤、批次匯出。超過 50 則二次確認，預設勾選「略過星號精選」，並可略過永久參考；完成後回報實際處理與略過則數。批次封存不動已讀旗標，取消封存後回到未讀待整理；改為待實作／永久參考視為已讀。
- **批次歸檔與清理設定面板**：單次手動清理（截止日期、對象、動作、即時預覽、確認執行）＋自動滾動歸檔規則（超過 N 天仍未讀且無星號者自動標已讀或封存；星號永遠受保護；預設關閉）。
- **Markdown 匯出**：後端 `exportMarkdown` 讀冷資料產生，可匯出目前篩選結果或批次選取項目；含 YAML frontmatter 與每則的作者、分類、標籤、摘要、完整原文、連結、發布日期、狀態、筆記、串文則數。不打包圖片。
- **視覺**：黑白中性底＋愛心紅強調色（淺色 `#e0245e`、深色 `#f43f6e`），跟隨系統深色模式；內容寬度上限約 768px 置中，手機優先。Threads 卡片以文字摘要為主視覺，有圖才顯示代表圖，不硬湊圖牆（13.5）。

## 12. 排程

| 排程 | 頻率 | 行為 |
|---|---|---|
| 空間 action 排程 `threads-liked-backfill-30m`（`backfillTick`） | 每 30 分鐘 | FTS 落盤 → 自動歸檔 → 增量逾期先增量（6 小時）→ 串文補齊（回溯期至多每小時一批 50）→ 代表縮圖補抓（回溯期至多每小時一批 30）→ 回溯一頁；限速暫停時不讀 Threads |

**排程已確認恢復正常運行**（2026-12-13 21:25 CST 執行成功、下一次約 22:25 CST），繼續收完剩餘回溯、串文補齊與代表縮圖補抓。IG 空間排程獨立運行，不受本空間暫停或限速影響，反之亦然。

速度估算：回溯每輪 50 則，剩餘約 146 則約 3 頁；串文補齊佇列 884 則，回溯期間每小時 50 則、回溯完成後每 30 分鐘 50 則；縮圖待抓 1,401 則（其中未檢查串文的純文字 527 則將隨串文檢查與預篩陸續轉 `missing` 或抓連結預覽圖），回溯期間每小時一批 30 則、完成後每輪一批。實際以頁首進度與未檢查則數為準，不承諾固定完成時間。

## 13. 驗證結果（已套入）

以下為實際操作空間、實測連接器、備份副本試跑與 2026-12-13 晚間檢查資料庫的結果；未跑到的流程明確標示待驗證，不宣稱通過。

### 13.1 建立與首批分類（2026-12-12）

- 已連結帳號確認，`liked-media` 實測回傳 `total_count` 1,661 與完整欄位；首批最近 50 則分類分佈：AI／Agent／開發工具 22、語言學習 9、Karina／aespa 8、娛樂／生活／其他 7、台北活動／美食／旅遊 3、金融與其他學習 1，原始六大分類即由此收斂。
- 首次開啟曾出現空白（同步請求被誤認已完成任務而跳過），修復為每次同步帶唯一編號後正常匯入；此為已知歷史事件，修復已驗證。

### 13.2 v2 全量回溯與知識升級（2026-12-12 晚至 12-13）

- 背景回溯每 30 分鐘一頁持續推進，2026-12-13 遷移前已收錄 1,521 則、總數成長為 1,667 則、回溯狀態 `idle`、游標存在、尚有更舊貼文，符合設計。
- 遷移前分類分佈（1,521 則）：AI／Agent／開發工具 823、台北活動／美食／旅遊 301、娛樂／生活／其他 151、金融與其他學習 125、語言學習 108、Karina／aespa 13。狀態分佈：待看 1,519、封存 2；已讀 2、星號 0、手動鎖定 0——遷移時點無大量人工整理紀錄，符合使用者選定的重構時機。

### 13.3 串文合併驗證（v2.1，2026-12-13）

- 根因實測：`liked-media` 只回首篇、無回覆欄位，證實「看全文不完整」是抓取層缺失而非顯示問題。
- 兩種續文鏈形（全部回覆首篇、逐則接力）皆以真實收藏貼文驗證保留規則正確，作者回覆讀者的留言被排除。
- 遷移時實查：已檢查 637／1,521 則，其中 315 則（約 49%）為多則合併的作者串文；尚有 884 則待背景補齊。全文長度平均約 316 字、最長 6,286 字、9 則全文為空（待補齊填入）。

### 13.4 v2.2 批次管理驗證（2026-12-13）

- 時間範圍篩選、未讀／已讀頁籤、批次選取（本頁／全選符合條件／Shift 連選）、浮動批次工具列、超過 50 則確認與略過星號、批次歸檔設定面板皆已上線；自動歸檔實查為關閉，符合預設。
- 串文補齊後摘要重寫、分類／標籤重估（鎖定除外）已實作。

### 13.5 代表縮圖實測與抓取規範（v2.4 新增，v3.0 欄位就緒，v3.1 管線落地）

2026-12-13 唯讀實測（全程未修改 Threads 狀態、無 429）：

- 按愛心清單與單則詳情皆無圖片欄位（`media_thumbnail_url`／`media_url` 0/50 有值，只有約 150×150 作者頭像）；備援查詢逐則回傳單張代表圖 `thumbnail_url`，與 IG 相同路徑。
- 實際下載驗證：單圖 1080×1350 約 216 KB、多圖代表圖 1080×1350 約 162 KB（其餘子圖抓不到）、影片封面幀 640×360 約 2.5 KB、文字＋連結預覽有預覽圖、純文字無圖。連結為簽名 CDN、約 4–5 天到期，必須下載保存、不可熱連結；原圖全集不可抓。
- 覆蓋率：最近 50 則按愛心純文字 70%、多圖 18%、單圖 6%、影片 6%；純文字約半數帶連結預覽圖，真正無圖約 32%，代表圖覆蓋率上限約三分之二。與 IG（90% 以上 Reels、幾乎每則有封面）不同，Threads 卡片以文字摘要為主視覺。

抓取規範（與 IG 版一致，v3.1 已實作為補圖管線）：

- **每批 30 則**（`requestThumbnails`／排程輪流，見第 8、12 節），以 `hatch-zeitgeist --raw --post-url <url>` 逐則取 `thumbnail_url`；遇 429 立即停止整批、全域暫停、只接受手動恢復、不自動重試，已存圖檔保留。
- **本地純文字預篩（聰明補圖）**：已檢查串文且 `media_type = 'TEXT_ONLY'` 且 `extracted_urls = '[]'` 者直接本地標 `missing`、不發查詢，省下無謂請求量；未檢查者先經串文補齊確認連結後再決定。
- 下載後壓縮：長邊上限 1600px 等比例縮小（不放大）、WebP 品質 82（失敗改 JPEG 品質 82）；`saveThumbnail` 驗證尺寸與大小後存空間 blob（`thumbnails/<mediaId>.<ext>`），同一份圖另存共用存檔 `~/workspace/your_files/threads-collection-thumbnails/`，不塞進 SQLite，避免拖慢 `getState`。簽章連結約 4–5 天到期，只下載圖檔、不保存或轉傳連結本身。
- 多圖／輪播貼文只取得一張代表圖，`thumbnail_is_representative_only = 1`，介面標註「代表縮圖」；影片取封面幀、連結預覽取預覽圖；抓不到（`missing`）維持分類色卡，不以作者頭像冒充；暫時失敗標 `failed`、累計嘗試上限 3 次。
- 一次抓取、雙邊共用：同一份壓縮圖檔供 Muse 空間與外部網站（GCP Cloud Run＋PostgreSQL＋Cloud Storage）共用，不對 Threads 重複發請求；推送 metadata（`thumbnailManifest`）一併帶 `width`、`height`、`is_representative_only` 與 `categoryName`＋`categorySlug`，網站後端自行切列表小縮圖存私有 GCS Bucket。
- 公開／私人分流：外部網站未登入只顯示分類色卡、摘要與原文連結；本人登入後才載入私有縮圖與全文。
- 現況（v3.1 落地後實查）：`missing` 120 則（本地預篩）、`pending` 1,401 則、`done` 0 則；補圖批次由排程與頁首手動按鈕推進，實際抓存與覆蓋率待批次跑過後回寫（13.8）。

### 13.6 v3.0 遷移驗證（2026-12-13）

安全程序：排程先暫停 → 備份 `app.db.pre-v3.bak`（複製當下 SHA-256 與原庫相同）→ migration 先在備份副本試跑對帳 → 套用正式庫 → 實查對帳。全程未呼叫 Threads API。

| 對帳項目 | 遷移前（備份實查） | 遷移後（正式庫實查） | 結果 |
|---|---:|---:|---|
| 貼文總數 | `posts` 1,521 | `items` 1,521、`item_contents` 1,521、`external_push_state` 1,521 | 一致 |
| 分類 | 6 類字串 | `categories` 8 列（八大類），分佈 823／108／13／10／12／301／124／130，合計 1,521 | 一致（含一次性重分類 22 則） |
| 標籤 | JSON 陣列 | `tags` 170、`item_tags` 3,495 | 拆解完成 |
| 串文成果 | 已檢查 637、多則合併 315 | 已檢查 637、多則合併 315 | 完整保留 |
| 人工狀態 | 星號 0、鎖定 0、已讀 2、封存 2 | 星號 0、鎖定 0、已讀 2、封存 2 | 一致 |
| 回溯游標 | `next_cursor` 90 字元、總數 1,667、`idle`、有更舊 | `sync_cursors('threads_liked')` 游標 90 字元原值、`target_count` 1,667、`idle`、`backfill_done = 0` | 無損保留 |
| 自動歸檔 | 關閉（天數空值、動作 `read`） | `app_settings` 無天數鍵、動作 `read` | 維持關閉 |
| 縮圖欄位 | 無 | 9 欄就緒，1,521 則 `pending` | 就緒待補圖 |
| 收藏順序 | 無 | 1,521 則 `sequence_estimated`＋遞減序號 | 就緒 |
| 搜尋索引 | 子字串比對 | `search_text` 全量重建、`fts_rebuild_pending = 1` 待首次讀取強制重建 | 沙盒已驗證（下） |

沙盒（備份副本）驗證：一次性關鍵字重分類健身運動 10 則、髮型／造型 12 則；混合搜尋「健身運動」FTS 命中 10、「健身」LIKE 命中 12、「Karina」FTS 命中 14。IG 對照實查：IG `categories` 八列名稱／色票／排序與 Threads 逐列相同，兩邊表結構一致。

### 13.7 v3.1 收尾對齊驗證（2026-12-13，對帳 D1–D11）

migration 0007 套用後唯讀實查正式庫（未讀貼文內容列、未修改資料庫）：

| 項目 | 決策 | 實查結果 |
|---|---|---|
| 分類 slug（D1） | 新增 `slug`＋UNIQUE 索引、回填八大固定 slug、id 不重排 | `categories` 8 列 slug 逐列為 `ai-agent-devtools`／`language-learning`／`karina-aespa`／`fitness-sports`／`hairstyle-fashion`／`taipei-food-travel`／`finance-learning`／`life-entertainment`，id 維持 1–8 原值，`categories_slug_idx` 存在 |
| 媒體語意（D2／D3） | `media_count = 0`＋`TEXT_ONLY`＝純文字；有媒體 >= 1 | 1,521 則分佈：`TEXT_ONLY` 647 則全為 0、`IMAGE` 307 則全為 1、`VIDEO` 154 則全為 1、`CAROUSEL` 413 則為 2–20；非 `TEXT_ONLY` 且 `media_count < 1` 者 **0 則**，純文字 `media_count <> 0` 者 **0 則** |
| 索引（D4） | 兩庫補齊分類／狀態索引、排序 DESC | `items_category_id_idx`、`items_status_idx`、`items_collected_sort_key_idx`（DESC）皆存在；IG 側於 v2.1 補齊 |
| `retry_count`（D5） | IG 專屬，Threads 不新增 | Threads `items` 無此欄位（38 欄），規格明文定案 |
| 文件落差（D6／D7／D8） | 系統表、冷表／游標表預設、媒體預設與索引方向補入第 7 節 | 本版 7 節開頭、7.2–7.8 已補齊 |
| 防漏推（D9） | LEFT JOIN＋COALESCE | `listExternalPushQueue` 程式實查為 LEFT JOIN＋`COALESCE(pushed_item_updated_at, 0)`＋明列欄位；`external_push_state` 1,521 列預建 |
| FTS 落盤（D7／D10） | 觸發讀取／搜尋確認落盤與旗標清除 | `items_fts`＋5 張影子表已實體建立、1,521 列，`fts_rebuild_pending = 0`；「健身運動」FTS 10、「健身」LIKE 12、「Karina」FTS 14 |
| 排程恢復 | 確認 `threads-liked-backfill-30m` 正常運行 | 已恢復，2026-12-13 21:25 CST 執行成功、下一次約 22:25 CST；`backfill_status = idle`、游標 90 字元、總數 1,667 |
| 聰明補圖預篩 | 純文字無連結本地標 `missing`、不打備援查詢 | `missing` 120 則、`pending` 1,401 則；符合預篩條件而未標 `missing` 者 **0 則** |
| 欄位順序（D11） | 不重建、明列欄位名 | `items` 物理順序維持 v3.0；推送查詢明列欄位 |
| 筆數守恆 | 不刪庫、不重抓 | `items`／`item_contents`／`external_push_state` 各 1,521，串文已檢查 637（多則合併 315），與 v3.0 一致 |

### 13.8 尚待驗證

- 回溯走完游標耗盡的最終收錄總數（與 1,667 總數的落差；取消愛心、刪文都會造成落差）。
- 串文補齊佇列清空（884 則）後的全文覆蓋率與 9 則空全文的最終狀態。
- 代表縮圖補抓批次實際抓存結果與最終覆蓋率（管線與預篩已實作並實查，`done` 目前 0 則）、補圖 429 暫停路徑。
- 外部網站實際推送（POST 本體待網站端點就緒）與 `recordExternalPush` 水位推進的實際運作；佇列查詢與 manifest 已實作。
- 429 限速暫停與手動恢復的實際觸發路徑（程式已實作，未實際遇到）。
- 自動歸檔開啟後的實際執行（目前依決策保持關閉）；大量批次操作的實際使用體驗。

## 14. 與舊版及 IG v2.1 的差異對照與已知限制

### 14.1 v2.4 → v3.0 變更對照

| 面向 | v2.4 | v3.0 |
|---|---|---|
| 資料表 | `posts`＋`sync_meta` 2 表 | 統一 7 表＋`items_fts`（7.1） |
| 分類 | 六大類字串存 `posts.category` | 八大類 `categories` 表＋`category_id` 外鍵，一次性關鍵字重分類 |
| 標籤 | `posts.tags` JSON 陣列 | `tags`＋`item_tags` 多對多 |
| 全文 | `raw_text` 存主表、`getState` 全量回傳 | 拆入 `item_contents`，`getState` 只回熱資料、`getItemContent` 懶載入 |
| 搜尋 | 子字串多詞交集、無 FTS | FTS5 trigram＋LIKE 混合、每詞上限 2,000、顯示模式 |
| 同步狀態 | 單列 `sync_meta` | `sync_cursors`＋`app_settings` |
| 封存欄位 | `status`＋冗餘 `archived` 布林並存 | 只保留 `status` |
| 收藏順序 | 無（以發布時間排序） | `collected_sort_key`＋`collection_precision` |
| 發布時間 | 牆鐘字串 `YYYY-MM-DD HH:mm:ss` | ISO 8601 `YYYY-MM-DDTHH:mm:ss+08:00` |
| 縮圖 | 無欄位，僅規範 | 9 欄位＋前端顯示就緒（管線於 v3.1 落地） |
| 外部推送 | 無狀態表 | `external_push_state`＋增量查詢定案（Actions 於 v3.1 補齊） |
| 匯出 | 前端產生 | 後端 `exportMarkdown` 讀冷資料產生 |

### 14.2 v3.0 → v3.1 變更對照（對帳 D1–D11 收尾）

| 面向 | v3.0 | v3.1 |
|---|---|---|
| 分類識別（D1） | 無 slug，本地 id 兩庫不同 | `categories.slug`＋UNIQUE 索引、八大固定 slug；推送輸出 `category_name`＋`category_slug`，id 不重排 |
| 媒體語意（D2／D3） | 預設未明寫 | 定案 `media_count = 0`＋`TEXT_ONLY`＝純文字、有媒體 >= 1；migration 正規化＋入庫強制，實查零違規 |
| 索引（D4） | Threads 三支齊全、IG 缺兩支 | IG 補齊 `items_category_id_idx`／`items_status_idx` 並對齊排序 DESC，兩庫一致 |
| `retry_count`（D5） | 僅 IG 有、未定案 | 明文定案 IG 媒體理解專屬，Threads 不新增 |
| 文件落差（D6–D8） | 系統表／預設值／索引方向未寫全 | 第 7 節補齊系統表清單、冷表與游標表型別預設、媒體預設、DESC 方向、`fts_rebuild_pending` key |
| 推送 Actions（D9） | 只有狀態表與查詢條件 | `listExternalPushQueue`／`recordExternalPush`／`thumbnailManifest` 與 IG 同簽名；LEFT JOIN＋COALESCE 防漏推；`updateItem`／`bulkUpdateItems` 別名 |
| FTS（D10） | 待首次讀取懶建立 | 已落盤（虛擬表＋影子表 1,521 列）、重建旗標清除、命中數實測 |
| 欄位順序（D11） | 兩庫不同 | 維持不重建；共用／推送查詢明列欄位名、禁止 `SELECT *` 位置依賴 |
| 代表縮圖 | 欄位就緒、全數 `pending` | 聰明補圖管線落地（每批 30、429 暫停、純文字無連結本地預篩標 `missing` 120 則） |
| 排程 | 待恢復 | 已確認恢復運行（21:25 CST 成功、下一次約 22:25 CST） |

### 14.3 與 IG v2.1 的相同與不同

相同（統一規格）：7 表結構與欄位命名、八大分類／色票／slug、9 個縮圖欄位與補圖管線、冷熱分離與 `getItemContent` 懶載入、混合搜尋、Action 命名（含推送三件套與 `updateItem`／`bulkUpdateItems`）、`external_push_state` 推送模型與 LEFT JOIN 防漏推、索引三支（分類／狀態／排序 DESC）、429 手動恢復、人工鎖定、自動歸檔預設關閉。

不同（平台差異，正式定案）：

| 面向 | IG v2.1 | Threads v3.1 |
|---|---|---|
| 收錄範圍 | 只回溯 2026-01-01 後收藏 | 全量歷史，不設下限 |
| 來源 | 按愛心＋珍藏雙來源去重（`sync_cursors` 兩列） | 單一來源按愛心（一列） |
| 回溯方式 | 逐月視窗（`current_month`／`month_seq`） | 游標分頁（`next_cursor`） |
| 平台專屬欄位 | `source_liked`／`source_saved`、月份、媒體理解狀態、`retry_count`（D5 定案專屬） | `author_id`、愛心／轉發／引用數、`thread_parts`／`thread_checked`；無 `retry_count` |
| 冷資料主體 | caption、逐字稿、媒體摘要、畫面文字、珍藏分類 | 合併串文全文、首篇、萃取連結／實體（IG 欄位保留對齊） |
| 縮圖覆蓋 | 90% 以上 Reels，幾乎每則有封面，補圖進行中 | 上限約三分之二，文字卡為主；聰明補圖管線已實作（純文字預篩省查詢） |
| 媒體預設語意 | `media_count` 恆 >= 1 | 純文字 `media_count = 0`＋`TEXT_ONLY`，有媒體 >= 1（D2／D3） |
| 分類本地 id | sort_order 3–7 為 id 7／8／4／5／6 | sort_order 3–7 為 id 4／5／6／7／8；皆不重排，跨庫用 slug（D1） |
| 欄位物理順序 | 縮圖欄位與 `media_count` 在表尾 | 型態／收藏順序／縮圖欄位在分類欄位之前；皆不重建、明列欄位名（D11） |
| 每日回顧冷卻 | 檢視後 14 天 | 檢視後 7 天 |

已知限制：

1. **串文起點限制**：若按愛心的是作者串文「中間某一則」，只能往後合併該則之後的續文。
2. **超長串文截斷**：回覆串每呼叫上限 50 則、續文保存上限 30 段；極長串文可能不完整。
3. **增量同步窗口**：6 小時間隔內新按愛心超過 50 則時，超出部分等回溯經過才收錄。
4. **取消愛心不對帳**：取消後本機保留；作者刪文後原文連結可能失效，本機全文與筆記保留。
5. **摘要由 AI 撰寫**：可能與原文重點略有出入；可展開全文核對，分類可手動修正並鎖定。
6. **單一分類**：跨主題貼文只歸一類；以標籤與筆記補多維度檢索。
7. **收藏時間精度**：回溯列只有相對順序（`sequence_estimated`），無精確按愛心時間；只有增量觀測的新收藏為 `exact_observed`。
8. **`getState` 熱資料全量回傳**在數千則規模下仍會變慢；目前 1,521 則量級無虞，長文已拆出不再拖慢列表。

## 15. 維運要點

- **看進度**：空間頁首顯示已收錄／總數、回溯狀態、串文未檢查則數與縮圖計數；回溯完成後顯示全量收集完成，之後每 6 小時增量同步。
- **限速**：頁首出現限速暫停時，按「恢復」即可；不要反覆按立即同步。Threads 限速不影響 IG 空間，反之亦然。
- **改分類體系**：單則改派或自訂分類在介面完成（自訂自動入 `categories` 表並產生 slug）；新增正式主分類或改名需同步修改兩空間的種子分類、色票與固定 slug，保持雙邊一致；本地 id 不重排，跨庫對映永遠用 slug。
- **改 schema**：兩空間共用同一套模型，任一邊新增欄位應評估另一邊是否同步，並以新 migration 套用；不要直接改 `app.db`。
- **備份**：備份整個 `ts-spaces/threads-an-ai-xin-zheng-li/` 目錄（含 `app.db` 與 `app.db.pre-v3.bak`）與縮圖共用存檔 `your_files/threads-collection-thumbnails/`；還原時以同一 slug 放回。匯出 Markdown 是內容備份的輕量替代，但不含游標與整理狀態的完整結構。`app.db.pre-v3.bak` 保留作回滾點。
- **共用程式**：跨空間查詢與推送一律明列欄位名稱，禁止 `SELECT *` 位置依賴（D11）；分類對映用 `category_slug`，不用本地 `category_id`（D1）。
- **外部推送上線時**：以 `listExternalPushQueue` 撈增量列（LEFT JOIN 防漏推）、平台＋`media_id` 冪等 upsert、分類帶 `category_name`＋`category_slug`、縮圖以 `thumbnailManifest` 重用已抓圖檔並帶 `width`／`height`／`is_representative_only`；結果以 `recordExternalPush` 回寫，失敗下一輪重送。
- **規格回寫**：之後逐項討論有結論時，更新本文件並升版號，註明驗證結果；不要只改程式不改規格，也不要只改規格不改程式。與 IG 版的共同決策（限速手動恢復、人工鎖定、自動歸檔預設關閉、兩空間分開、Schema 統一）保持一致。

## 16. 驗收清單狀態

| # | 項目 | 狀態 |
|---|---|---|
| 1 | 兩空間獨立、排程與 429 隔離，Schema／Action 統一 | **已實作**（表結構與分類實查與 IG 一致） |
| 2 | 遷移前暫停排程＋備份，本地 migration、不刪庫不重抓 | **已驗證**（13.6 程序紀錄） |
| 3 | 遷移前後總筆數一致（1,521）、串文成果與游標無損 | **已驗證**（13.6 對帳表） |
| 4 | 八大分類統一色票、分類外鍵、一次性關鍵字重分類 | **已驗證**（健身 10、髮型 12） |
| 5 | 標籤拆 `tags`／`item_tags`（170／3,495） | **已驗證** |
| 6 | 冷熱分離：`getState` 只回熱資料、`getItemContent` 懶載入 | 已實作 |
| 7 | 混合搜尋（≥3 FTS5 trigram、1–2 LIKE、顯示模式） | **已驗證**（正式庫 FTS 落盤 1,521 列、旗標清除；健身運動 FTS 10、健身 LIKE 12、Karina FTS 14） |
| 8 | 9 個縮圖欄位＋前端代表圖顯示、無圖分類色卡 | 已實作；聰明補圖管線落地（每批 30、429 暫停、純文字預篩 `missing` 120），實際抓存覆蓋率待批次推進 |
| 9 | `external_push_state`＋推送 Actions | 已實作（佇列 LEFT JOIN 防漏推、回寫、manifest、分類 slug 輸出）；實際 POST 待網站端點 |
| 10 | 收藏順序鍵與精度標記 | 已實作（遷移列序號估計、增量列觀測時間） |
| 11 | 全量回溯至游標耗盡才完成、總數不作終止條件 | 程式已實作；回溯進行中（1,521／1,667），排程已恢復運行 |
| 12 | 回溯期間每 6 小時增量同步、手動暫停不影響增量 | 已實作 |
| 13 | 作者串文合併（兩種鏈形、排除讀者留言） | **已驗證**（13.3）；補齊佇列 884 則進行中 |
| 14 | 補齊後摘要重寫、分類重估、鎖定不改派 | 已實作 |
| 15 | 游標失效自我修復重翻 | 已實作；未實際觸發 |
| 16 | 429 全域暫停、手動恢復 | 已實作；未實際觸發 |
| 17 | 批次全選符合條件、超過 50 確認、略過星號 | 已上線 |
| 18 | 自動歸檔預設關閉、星號保護 | **已驗證**（遷移後實查為關閉） |
| 19 | 每日回顧同日固定、檢視冷卻 7 天 | 已實作 |
| 20 | Markdown 匯出含完整原文與 frontmatter（後端產生） | 已實作 |
| 21 | 無幽靈功能宣稱（實際 POST 推送、embedding、Webhook） | 已確認未實作並明文標示 |
| 22 | 分類 slug＋UNIQUE、id 不重排、推送用 name＋slug（D1） | **已驗證**（八大 slug 實查、索引存在） |
| 23 | 媒體語意定案與既有列正規化（D2／D3） | **已驗證**（1,521 則零違規） |
| 24 | 索引對齊：分類／狀態／排序 DESC（D4） | **已驗證**（三支索引實查存在） |
| 25 | `retry_count` IG 專屬定案（D5）、欄位順序不重建（D11） | 已定案並明文標示；共用查詢明列欄位名 |
| 26 | 推送佇列 LEFT JOIN＋COALESCE 防漏推（D9） | 已實作（程式實查）；實際推送待網站端點 |
| 27 | 純文字無連結本地預篩、不打備援查詢 | **已驗證**（`missing` 120、漏標 0） |

---

*文件版本：v3.1 實作對齊版（2026-12-13）。本版記錄對帳報告 D1–D11 收尾對齊在 Threads 空間的落地：分類 slug 與跨庫識別、媒體語意定案、索引對齊、`retry_count` 專屬定案、推送 Actions 與 LEFT JOIN 防漏推、FTS 落盤、排程恢復、聰明補圖管線與本地預篩，以及文件落差補齊（第 7 節系統表與預設值）；1,521 則、游標與串文成果無損。回溯完成總數、串文佇列清空、補圖實際覆蓋率與外部網站實際 POST 仍待實際流程驗證，結果將回寫下一版。*
