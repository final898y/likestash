# IG 按愛心／珍藏整理空間 — 完整設計規格（v2.1 實作對齊版）

> 版本日期：2026-12-13。本版為依 `db-schema-crosscheck.md` 對帳報告執行的最後一輪收尾對齊，IG 升 v2.1（Threads 同步升 v3.1）：`categories` 新增穩定 `slug`＋UNIQUE 索引（本地數字 `id` 不重排，跨庫／外部推送改用分類名稱與 slug 識別），補齊 `category_id`／`status` 索引並將收藏排序索引對齊 `collected_sort_key DESC`，定案媒體預設值語意（`media_count = 0` 且 `media_type = 'TEXT_ONLY'`＝純文字無媒體，Threads 適用；有媒體時 `media_count >= 1`，IG 恆 `>= 1`），`retry_count` 定案為 IG 媒體理解／AI 流程專屬欄位，推送佇列一律 `LEFT JOIN external_push_state`＋`COALESCE(pushed_item_updated_at, 0)` 防漏推，共用查詢與推送程式一律明列欄位名稱、禁止依賴 `SELECT *` 欄位位置（欄位物理順序不重建表調整）。v2.0 雙空間統一 7 表、冷熱分離與 v1.8 代表縮圖規範維持不變；本輪以本地 migration 執行，未刪庫、未重抓 API、未遺失雙來源游標，FTS5 已於正式庫落盤且一次性重建旗標已清除（第 13.8 節）。凡本文件與舊版衝突，以本版為準；舊版保留於 `.src/` 供追溯。
>
> 空間名稱：**IG 按愛心整理**；slug：`ig-an-ai-xin-zheng-li`。介面語言繁體中文（zh-TW），日期判斷使用 `Asia/Taipei`。

## 0. 本版定案摘要

| # | 項目 | 實作定案 |
|---|---|---|
| 1 | 搜尋 | 混合策略：每個關鍵詞 ≥3 字元走 SQLite FTS5 trigram；1–2 字元走 `LIKE '%kw%'`。**兩條路徑單詞查詢上限皆為 `LIMIT 2000`**，不再使用 v1.6 的「每頁 50、單次上限 200」 |
| 2 | 珍藏分類對映 | 雙來源回溯都完成後才啟動，之後約每週一次；不即時對映 |
| 3 | 檢視預設 | 清單模式（有圖顯示小封面）；可切換真封面卡片牆，抓不到圖者維持分類色卡 |
| 8 | 代表縮圖 | 備援查詢 `hatch-zeitgeist --raw --post-url` 逐則取 `thumbnail_url`，每批 30 則（規範 20–50）、遇 429 立即暫停手動恢復；下載後壓縮長邊 ≤1600px、WebP／JPEG 品質 82，存空間靜態檔案（blob），不進 `app.db`；輪播標註「代表縮圖」 |
| 9 | 一次抓取雙邊共用 | 同一份壓縮圖檔與 metadata（`width`、`height`、`is_representative_only`）供本空間與外部網站（GCP Cloud Run＋PostgreSQL＋Cloud Storage）推送共用，不對 IG 重複請求；網站後端自行切列表小縮圖存私有 GCS Bucket |
| 10 | 公開／私人分流 | 外部網站未登入只顯示分類色卡、摘要與原文連結；登入後才載入私有縮圖與全文（第 8.6 節） |
| 4 | 主分類 | 八大類：原六類＋「健身運動」＋「髮型／造型」；攝影以標籤區分 |
| 5 | 回寫 IG | 不回寫，不改動 IG 珍藏分類 |
| 6 | 與 Threads 關係 | 兩個獨立空間，不合併 |
| 7 | 自動歸檔 | 預設關閉；使用者可在設定中開啟天數規則 |
| 11 | 雙空間統一 Schema（v2.0） | 與 Threads v3.0 對齊 7 表：`categories`／`items`／`item_contents`／`tags`＋`item_tags`／`external_push_state`／`sync_cursors`＋`app_settings`／`items_fts`；兩空間仍獨立、排程與 429 隔離 |
| 12 | 冷熱分離讀取（v2.0） | `getState` 只回 `items` 熱資料與標籤；展開單則以 `getItemContent(id)` 懶載入冷文；唯 `exportMarkdown` 與外部推送佇列在後端讀 `item_contents` |
| 13 | 外部推送狀態（v2.0） | 獨立 1:1 `external_push_state` 記推送水位與縮圖推送時間，更新推送狀態不觸發 `items.updated_at` |
| 14 | 分類 slug（v2.1，D1） | `categories.slug`＋UNIQUE 索引，八大類固定英文 slug；本地 `categories.id` 不重排（sort_order 3–7 兩庫 id 不同為既定事實），外部推送輸出 `categoryName`／`categorySlug`（wire 格式 `category_name`／`category_slug`），不以本地 `category_id` 作跨庫識別 |
| 15 | 媒體預設語意（v2.1，D2／D3） | `media_count = 0` 且 `media_type = 'TEXT_ONLY'`＝純文字無媒體附件（Threads）；有媒體時 `media_count >= 1`，IG 恆 `>= 1`（預設 1、既有列已修正至至少 1）。IG `media_type` 預設 `''`＝來源未提供型態，不代表純文字 |
| 16 | 索引與查詢紀律（v2.1，D4／D11） | 補 `items_category_id_idx`、`items_status_idx`，排序索引 `items_collected_sort_key_idx (collected_sort_key DESC)`；欄位物理順序不調整，共用查詢／推送一律明列欄位名，禁止 `SELECT *` 位置依賴 |
| 17 | 推送防漏推（v2.1，D9） | `listExternalPushQueue` 一律 `LEFT JOIN external_push_state`＋`COALESCE(pushed_item_updated_at, 0)`，兼容預建列與未建列；IG 目前 0 列時實測仍回傳全部 213 則待推 |

收錄範圍固定為 **2026-01-01（含）之後按愛心或珍藏**的內容，以收藏時間為準，不以貼文發布時間為準。2026 年收藏的舊文照常收錄；2026 年以前收藏、之後沒有再次出現在範圍內查詢的內容不收錄。回溯完成後持續增量同步未來新收藏。

## 1. 系統定義與設計原則

本空間把 Instagram 按愛心（Liked）與珍藏（Saved）的貼文、Reels 與圖文，收集成可搜尋、可分類、可批次整理的個人收藏系統。核心索引來自 caption、清單內嵌敘事摘要、Reels 逐字稿與畫面文字。

不變原則：

1. 同一 IG `media_id` 只存一筆；按愛心與珍藏是同一筆上的兩個來源標記與兩個月份欄位。
2. 人工狀態不被同步覆蓋：已看、星號、行動狀態、筆記、手動分類／標籤鎖定後，背景同步與媒體理解不得改派。
3. 不捏造拿不到的資料：IG 不提供精確收藏時間，歷史收藏只顯示月份推估；封面圖只有備援路徑的單張代表縮圖（無原圖、無輪播全集），抓不到時卡片使用分類色佔位設計，不以作者頭像冒充封面。
4. 遇 IG 429 限速立即暫停全部 IG 同步，只接受使用者在介面手動恢復；不自動重試、不設冷卻自動恢復。
5. 使用者在 IG 取消按愛心／珍藏後，本機已收錄內容與整理成果保留；第一版不做取消對帳刪除。
6. caption、逐字稿、畫面文字與筆記只保存在使用者自己的空間與本機資料庫，不公開分享。

## 2. 整體架構

```text
Instagram 連結帳號
  └─ instagram-cli（唯讀查詢）
       └─ 背景 agent 任務：抓一單位資料、分類／摘要／標籤、補媒體理解
            └─ saveSyncResult action
                 └─ SQLite app.db（items / item_contents / categories / tags …）
                      ├─ getState：回傳全部收藏熱資料與狀態，前端篩選排序
                      ├─ getItemContent(id)：展開單則時懶載入冷文
                      ├─ searchItems：FTS5 trigram + LIKE 混合搜尋，回傳符合 ID
                      └─ React 前端：清單／卡片牆、批次整理、回顧、匯出
排程：每 30 分鐘呼叫 syncTick；syncTick 決定增量同步、逐月回溯或媒體理解
```

重要實作特性：

- 空間後端本身不直接持有 IG 憑證，也不直接呼叫 IG。同步 action 啟動背景 agent 任務，由 agent 以已連結帳號的 `instagram-cli` 唯讀抓取，再把整理後的列交回 `saveSyncResult` 入庫。
- 一次背景任務只處理一個有界單位：一個來源的一頁回溯、一個來源的最新頁，或最多 20 則媒體理解，避免單輪請求過量。
- v2.0 起 `getState` 只回傳 `items` 熱表資料與標籤，不再全量回傳 `item_contents` 長文（caption、逐字稿、畫面文字、珍藏分類）；前端展開單則詳情時以 `getItemContent(id)` 按需載入。分類、標籤、來源、時間、狀態篩選與排序仍在前端完成；全文搜尋在後端完成後以 ID 集合與前端篩選取交集。唯 Markdown 匯出（`exportMarkdown`）與外部網站推送佇列（`listExternalPushQueue`）在後端讀取冷資料。以約 633 則規模設計；若未來成長到數千則以上，應改為後端分頁查詢。
- 前端每 30 秒重新讀取狀態，背景同步完成後畫面自動更新。

## 3. 資料夾規劃與放置位置

以下路徑均位於使用者 Muse 工作區 `~/workspace/` 之下。

### 3.1 空間本體

```text
~/workspace/ts-spaces/ig-an-ai-xin-zheng-li/
├── space.json                 空間中繼資料：名稱、slug、runtime、入口
├── package.json               相依套件與 build scripts
├── AGENTS.md                  此空間的建置規則
├── DATA-PLAN.md               資料來源、決策與長期資料行為紀錄
├── app.db                     SQLite 資料庫（實際收藏資料）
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
│       ├── actions.ts         全部後端 actions、同步狀態機、搜尋
│       └── schema.ts          Drizzle 資料表定義
├── drizzle/
│   ├── 0001_initial.sql
│   ├── 0002_ig_organizer_schema.sql
│   ├── 0003_add_fitness_and_hairstyle_categories.sql
│   ├── 0004_add_representative_thumbnail_columns.sql
│   ├── 0005_v2_unified_schema_external_push_state.sql
│   ├── 0006_normalize_post_created_at.sql
│   ├── 0007_v2_1_category_slug_and_indexes.sql
│   └── meta/_journal.json     migration 紀錄
├── .space-build/              已發布前端 bundle（產生檔，勿手改）
├── client/dist/、server/dist/ 建置輸出（產生檔）
└── audits/                    建置驗證截圖與報告（產生檔）
```

放置原則：

- **原始碼**只改 `client/src/`、`server/src/` 與新增 `drizzle/` migration；`.space-build/`、`dist/`、`audits/` 是產生檔，不手動編輯。
- **實際資料**只放在空間目錄的 `app.db`；不要把收藏內容複製到設計文件或一般檔案區。`app.db` 約 1.4 MB（2026-12-13 檢查時），隨回溯完成會再成長。
- **schema 變更**必須同時改 `server/src/schema.ts` 並新增一支 `drizzle/NNNN_*.sql` migration；已套用的 migration 不回頭修改。

### 3.2 設計文件與排程

```text
~/workspace/goals/ig-liked-posts-organizer/files/ig-liked-space-design/
├── ig-liked-space-design.md   本文件（使用者可見的正式規格）
├── ig-v1.4-decision-sheet.md  v1.4 決策單
└── .src/                      歷史版本與建置素材，不作正式交付

~/workspace/cron.d/
├── minutely/ig-collection-sync-30m__interval@30m.md        每 30 分鐘同步
└── hourly/ig-organizer-completion-watch__interval@6h.md   完成／暫停靜默監看

~/workspace/space_data/ig-an-ai-xin-zheng-li/   系統產生的預覽資料，非原始碼、非資料庫
```

## 4. 權限、存取邊界與隱私

### 4.1 誰能存取什麼

| 主體 | 權限 | 說明 |
|---|---|---|
| 使用者本人 | 讀寫空間全部整理資料 | 在空間介面搜尋、分類、標籤、狀態、星號、筆記、批次操作、歸檔設定、匯出、暫停／恢復同步 |
| Muse 背景 agent | 經使用者已連結的 IG 帳號唯讀抓取；把結果寫回本空間 | 只讀按愛心、珍藏、珍藏分類與媒體理解；不按愛心、不珍藏、不留言、不回寫分類 |
| 空間後端 actions | 讀寫 `app.db` | 所有入庫與整理變更都經 actions 驗證後寫入；前端不直接連資料庫 |
| 其他人／公開網路 | 無 | 本空間與設計文件未設定公開分享；匯出 Markdown 是使用者主動下載到自己裝置的檔案，下載後由使用者自行保管 |

帳號憑證不存放在本空間程式碼、設計文件或資料庫欄位中；IG 存取走 Muse 已連結帳號的連接器。資料庫只保存貼文內容、作者帳號、原文連結與整理狀態。

### 4.2 檔案系統權限（2026-12-13 實查）

| 路徑 | 權限 | 解讀 |
|---|---|---|
| `ts-spaces/ig-an-ai-xin-zheng-li/` 及其 `client/`、`server/`、`drizzle/` | `755`（`rwxr-xr-x`） | 工作區 VM 內目錄可讀與進入；這是 VM 內部檔案權限，不代表公開到網際網路 |
| `app.db`、`space.json`、多數原始碼 | `644`（`rw-r--r--`） | VM 內程序可讀；空間對外存取仍由 Muse 帳號與空間發布機制控制 |
| `goals/ig-liked-posts-organizer/files/ig-liked-space-design/` | `2770`（`rwxrws---`） | 僅擁有者與群組可存取，其他本機使用者不可讀 |
| 本設計文件與排程檔 | `660`（`rw-rw----`） | 僅擁有者與群組可讀寫 |

維運規則：不要為了「方便」把 `app.db` 或設計文件改成全域可寫，也不要直接用 SQLite 工具改 `app.db`；資料修正應經後端 action 或新 migration，否則容易破壞搜尋索引與同步游標一致性。需要備份時，備份對象是整個空間目錄（含 `app.db` 與 `drizzle/`），且備份檔比照私人資料保管。

### 4.3 操作權限分級

- **一般整理**（分類、標籤、狀態、筆記、批次）：使用者在介面直接執行；批次超過 50 則需二次確認，批次預設略過星號精選。
- **同步控制**（立即同步、暫停、限速後恢復、補齊媒體理解）：使用者在介面觸發；排程只呼叫 `syncTick`，限速暫停時排程不會自行恢復。
- **結構變更**（新增分類欄位、改 schema、改回溯下限）：屬於程式變更，須改原始碼並新增 migration；目前介面不提供改下限或刪分類功能。
- **IG 寫入**：完全不啟用。即使連接器支援建立珍藏分類或加入分類，本空間也不呼叫。

## 5. 資料來源與第 0 期實測前提

| 來源 | 連接器讀取 | 用途 |
|---|---|---|
| 按愛心 | `recently-liked-posts`，支援 `--since`、`--until`、`--limit`、`--after` | 逐月回溯、增量同步 |
| 珍藏 | `saved-posts`，未指定分類時支援日期參數 | 逐月回溯、增量同步 |
| 珍藏分類 | `saved-collections`＋`saved-posts --collection-id` | 回溯完成後建立 membership 標籤 |
| 媒體理解 | `media-understanding`，一批最多 20 個 media ID | 逐字稿、畫面文字、敘事摘要 |

2026-12-13 唯讀實測結論（設計前提）：

- 日期參數指**收藏時間**而非發布時間；12 月收藏的 10、11 月舊文可被正確收錄。
- 2026 年至今按愛心 618 則、珍藏 15 則，來源計數合計 633；去重後總數可能略少。全量背景數字為按愛心 2,310、珍藏 473，本空間不抓 2026 年以前收藏。
- 雙來源可用同一 `media_id` 去重；實測樣本重疊 0 則，但程式必須處理重疊。
- 媒體理解抽樣 10 則：逐字稿 8、畫面文字 9、敘事摘要 9；清單列本身內嵌摘要，入庫即可分類。
- 清單與單則詳情的封面欄位恆為空（`media_thumbnail_url`／`media_url` 皆 null，只有約 150×150 作者頭像）；但 2026-12-13 後續實測確認備援查詢 `hatch-zeitgeist --raw --post-url` 可逐則取得單張代表縮圖 `thumbnail_url`：Reels 封面 640×1136 約 76 KB、輪播代表圖 3024×4032 約 4.3 MB（僅一張，`is_carousel: true`，其餘子圖抓不到）、單圖貼文本圖 1080×1080 約 274 KB。連結為簽名 CDN、約 4 天到期，必須下載保存、不可熱連結；原圖與輪播全部圖片不可抓。抓取規範見第 8.6 節。
- 回傳資料沒有精確收藏時間欄位；歷史回溯只能以查詢月份標記。
- 最近 50 則按愛心有 49 則 Reels；新收藏速度低，增量同步通常一頁足夠，但程式仍處理爆量分頁。

## 6. 分類與標籤

### 6.1 八大主分類

分類存於 `categories` 資料表，`items.category_id` 只存外鍵；程式啟動時以 seed 補齊缺少的分類。實際名稱、顏色與順序如下：

| 順序 | 主分類 | slug（v2.1） | 顏色 | 範疇 |
|---|---|---|---|---|
| 0 | AI／Agent／開發工具 | `ai-agent-devtools` | `#7c3aed` | AI 模型、Agent、開發工具、程式與產品實作 |
| 1 | 語言學習 | `language-learning` | `#0d9488` | 多益、英日語方法、單字文法與資源 |
| 2 | Karina／aespa | `karina-aespa` | `#e11d48` | Karina 與 aespa 相關內容 |
| 3 | 健身運動 | `fitness-sports` | `#65a30d` | 健身、跑步、瑜珈、訓練與體能（v1.6 決策新增） |
| 4 | 髮型／造型 | `hairstyle-fashion` | `#c026d3` | 髮型、剪染燙、造型與穿搭（v1.6 決策新增） |
| 5 | 台北活動／美食／旅遊 | `taipei-food-travel` | `#d97706` | 台北活動、餐廳、旅遊攻略 |
| 6 | 金融與其他學習 | `finance-learning` | `#0284c7` | 金融投資與未被其他分類涵蓋的學習主題 |
| 7 | 娛樂／生活／其他 | `life-entertainment` | `#78716c` | 生活、娛樂、雜項；同時是預設分類 |

`slug` 為跨庫／外部網站的穩定分類識別鍵，與 Threads v3.1 八大類 slug 完全相同；本地 `categories.id` 兩庫 sort_order 3–7 對映不同且**不重排**（D1 定案），任何跨庫或推送程式不得以本地 `category_id` 識別分類，一律輸出分類名稱與 slug。日後新增自訂分類時自動產生唯一 slug（migration 0007 對既有非八大類列回填 `custom-<id>`）。

規則：每則恰有一個主分類；無法判斷時歸預設分類。使用者手動改分類或改標籤後，該則 `category_custom = 1`（鎖定），背景分類與媒體理解重算不得改派。新增分類的既有資料重分類由 migration `0003` 以摘要／標籤關鍵字規則執行，只處理原本在「金融與其他學習」或「娛樂／生活／其他」且未鎖定的項目；之後新入庫項目由背景 agent 直接依八大類分類。

### 6.2 標籤

- `tags` 保存標籤名稱與來源（`ai`／`user`／`ig_collection`）；`item_tags` 保存貼文與標籤的關聯。實作上來源記在標籤列本身，同一標籤名稱全域只一列，不區分同一標籤的不同來源關聯。
- AI 每則給 2–3 個繁中短標籤，最多保存 5 個；同步任務會帶入目前高頻 40 個標籤作為受控詞彙，優先重用既有標籤，避免近義詞碎片化。標籤入庫前去除 `#` 與首尾空白並去重。
- 使用者手動改標籤後整組取代並鎖定分類；批次「加標籤」是附加而非取代，同樣鎖定。
- 珍藏分類名稱在對映時寫入 `item_contents.saved_collections`（v2.0 冷表）；若該則尚無任何標籤且未鎖定，另取前 3 個分類名稱作初始標籤。
- 前端顯示全域 Top 24 標籤供篩選；標籤篩選為單選，與分類、來源、時間、搜尋條件取交集。

## 7. 資料庫設計

資料庫為單一 SQLite 檔 `app.db`，以 Drizzle ORM 存取（`server/src/schema.ts`），結構變更以 `drizzle/` migration 套用。v2.0 起與 Threads 統一為（v2.1 對 Threads v3.1） **7 表正規化結構**（`categories`、`items`、`item_contents`、`tags`＋`item_tags`、`external_push_state`、`sync_cursors`＋`app_settings`、`items_fts`），共 8 張一般資料表＋1 張 FTS5 虛擬表。不含 v1.4 理想規格中的 `search_documents`、`source_month_state`、`connector_state`、`job_leases`、`job_runs`、`daily_review_sessions`、`item_embeddings` 等表；那些狀態改以欄位或 `app_settings` 鍵值保存（對照見第 14 節）。平台專屬輕量欄位保留於 `items`（IG：`source_liked`、`source_saved`、`liked_month`、`saved_month`、`understanding_status`，及 v2.1 定案為 IG 媒體理解／AI 流程專屬的 `retry_count`，Threads 不新增對應欄位，D5）。

系統表（D6 補齊，非應用 schema）：`__drizzle_migrations`（migration 紀錄）、`hatch_refresh_status`（背景任務狀態）、`sqlite_sequence`（AUTOINCREMENT 內部表），以及 FTS5 影子表 `items_fts_config`／`items_fts_content`／`items_fts_data`／`items_fts_docsize`／`items_fts_idx`。這些表由 runtime／SQLite 維護，應用程式不直接寫入。

欄位物理順序（D11 定案）：兩庫 `items` 物理順序不同（IG 縮圖欄位與 `media_count` 為後加欄位位於表尾），**不重建表調整順序**；所有共用查詢與推送程式一律明列欄位名稱，禁止 `SELECT *` 後依位置取值。

### 7.1 關聯總覽

```text
categories 1 ──< items >── item_tags ──< tags
                  ├─ 1:1 item_contents（冷文，懶載入）
                  └─ 1:1 external_push_state（外部網站推送水位）
sync_cursors（每來源一列：ig_liked / ig_saved）
app_settings（鍵值設定與每日回顧快取）
items_fts（FTS5 trigram 虛擬表，rowid = items.id）
```

外鍵以欄位慣例維護（`category_id`、`item_id`、`tag_id`），migration 未宣告 `FOREIGN KEY` 約束；一致性由 actions 程式保證。刪除貼文功能未提供，因此沒有 cascade 刪除路徑。

### 7.2 `categories` 主分類

| 欄位 | 型別 | 說明 |
|---|---|---|
| `id` | INTEGER PK AUTOINCREMENT | 分類主鍵 |
| `name` | TEXT NOT NULL UNIQUE | 分類名稱，seed 與比對以名稱為準 |
| `color` | TEXT NOT NULL，預設 `#78716c` | 卡片色點／色帶 |
| `sort_order` | INTEGER NOT NULL，預設 0 | 顯示順序 |
| `slug` | TEXT NOT NULL，預設 `''`，UNIQUE 索引 `categories_slug_unique` | v2.1 新增（migration 0007）：跨庫穩定分類鍵，八大類固定值見 6.1；自訂分類自動產生唯一 slug。本地 `id` 不重排，推送輸出 `categoryName`／`categorySlug`（`category_name`／`category_slug`），不用本地 `category_id` 作跨庫識別 |

### 7.3 `items` 收藏主表（熱資料）

一列一則貼文，以 `media_id` UNIQUE 去重。`getState` 只回傳本表熱資料與標籤；長文在 `item_contents`（7.4），展開時以 `getItemContent(id)` 懶載入。欄位與 Threads v3.1 `items` 對齊，平台專屬欄位以 ★ 標示。

| 欄位 | 型別／預設 | 說明 |
|---|---|---|
| `id` | INTEGER PK AUTOINCREMENT | 本地主鍵；FTS `rowid` 與冷表／推送表外鍵皆指此 |
| `media_id` | TEXT NOT NULL UNIQUE | IG media ID，跨來源（愛心／珍藏）去重鍵 |
| `url` | TEXT NOT NULL，預設 `''` | IG 原文連結 |
| `author_username` | TEXT NOT NULL，預設 `''` | 作者帳號 |
| `author_name` | TEXT NOT NULL，預設 `''` | 作者顯示名稱 |
| `post_type` | TEXT NOT NULL，預設 `''` | 貼文型態（如 Reels／輪播／單圖） |
| `media_type` | TEXT NOT NULL，預設 `''` | 媒體型態；IG 預設 `''`＝來源未提供型態（不代表純文字）。共用語意定案（D3）：`media_type = 'TEXT_ONLY'` 才代表純文字無媒體附件（Threads 適用，IG 不產生此值） |
| `media_count` | INTEGER NOT NULL，預設 1 | 媒體數量（輪播子圖數，來源未提供時為 1）；v2.0 新增。共用語意定案（D2）：`media_count = 0` 且 `media_type = 'TEXT_ONLY'`＝純文字無媒體（Threads）；有媒體時 `media_count >= 1`，IG 恆 `>= 1`，migration 0007 已將既有 `< 1` 列修正為 1 |
| `post_created_at` | TEXT NOT NULL，預設 `''` | 貼文發布時間，v2.0 起標準化 ISO 8601（如 `2026-12-01T08:00:00Z`，migration 0006 轉換舊 `YYYY-MM-DD HH:MM:SS`）；只供顯示與排序，不參與收錄下限 |
| ★ `source_liked`／`source_saved` | INTEGER NOT NULL，預設 0 | 來源標記（0/1）；只在查詢證明時標記，不推測範圍外來源 |
| ★ `liked_month`／`saved_month` | TEXT，可空 | 各來源首次證明月份 `YYYY-MM`，寫入後不覆寫（7.7） |
| `collected_sort_key` | TEXT NOT NULL，預設 `''` | 收藏順序排序鍵（7.7）；列表預設 `collected_sort_key DESC, id DESC` |
| `collection_precision` | TEXT NOT NULL，預設 `month_estimated` | `month_estimated` 月份推估／`exact_observed` 精確觀測 |
| `category_id` | INTEGER，可空 | 主分類外鍵 → `categories.id` |
| `category_custom` | INTEGER NOT NULL，預設 0 | 1＝使用者手動鎖定分類，背景流程不得改派 |
| `summary` | TEXT NOT NULL，預設 `''` | 繁中摘要 |
| `status` | TEXT NOT NULL，預設 `inbox` | `inbox` 待看／`actionable` 待實作／`reference` 永久參考／`archived` 封存（無冗餘 archived 布林欄位） |
| `is_read` | INTEGER NOT NULL，預設 0 | 已看標記 |
| `is_starred` | INTEGER NOT NULL，預設 0 | 星號精選 |
| `note` | TEXT NOT NULL，預設 `''` | 使用者筆記（介面上限 1,000 字） |
| ★ `understanding_status` | TEXT NOT NULL，預設 `pending` | 媒體理解狀態：`pending`／`completed`／`empty`／`failed`（8.3） |
| `ai_status` | TEXT NOT NULL，預設 `pending` | `pending`／`basic_done`／`enriched_done`／`failed` |
| ★ `retry_count` | INTEGER NOT NULL，預設 0 | IG 媒體理解／AI 流程專屬重試計數（D5 定案，Threads 不新增） |
| `last_reviewed_at` | INTEGER（ms），可空 | 每日回顧檢視時間，14 天冷卻 |
| `thumbnail_status` | TEXT NOT NULL，預設 `pending` | 代表縮圖狀態：`pending` 待補／`done` 已存／`missing` 無圖／`failed` 失敗（8.6） |
| `thumbnail_blob_key` | TEXT，可空 | 空間 blob 靜態檔案 key（如 `thumbnails/<mediaId>.webp`）；圖檔本體不進 SQLite |
| `thumbnail_width`／`thumbnail_height` | INTEGER，可空 | 壓縮後實際尺寸（檔頭驗證值）；推送 metadata 必帶 |
| `thumbnail_bytes` | INTEGER，可空 | 壓縮後檔案大小 |
| `thumbnail_content_type` | TEXT NOT NULL，預設 `''` | 如 `image/webp`／`image/jpeg` |
| `thumbnail_is_representative_only` | INTEGER NOT NULL，預設 0 | 1＝輪播僅一張代表圖，介面標註「代表縮圖」；推送 metadata 對應 `is_representative_only` |
| `thumbnail_attempts` | INTEGER NOT NULL，預設 0 | 抓取嘗試次數，上限 3 次後不再自動重試 |
| `thumbnail_fetched_at` | INTEGER（ms），可空 | 縮圖抓取完成時間 |
| `search_text` | TEXT NOT NULL，預設 `''` | 正規化可搜尋文字，FTS 與 LIKE 共同來源（7.8） |
| `imported_at` | INTEGER（ms）NOT NULL | 首次入庫時間 |
| `updated_at` | INTEGER（ms）NOT NULL | 最後更新時間；同時是外部推送增量水位比對基準（7.10） |

索引（v2.1，D4 補齊）：`media_id` UNIQUE、`items_collected_sort_key_idx (collected_sort_key DESC)`（取代舊 `items_sort_key_idx`，名稱與 DESC 方向與 Threads 對齊）、`items_category_id_idx (category_id)`、`items_status_idx (status)`。

### 7.4 `item_contents` 長內容（1:1 冷資料）

`item_id` PK 對應 `items.id`；欄位：`caption`、`hashtags`、`mentions`、`location_name`、`media_summary`（敘事摘要）、`transcript`、`transcript_truncated`、`on_screen_text`、`extracted_urls`、`extracted_entities`、`saved_collections`（v2.0 由 `items` 無損搬入，JSON 名稱陣列）。陣列欄位以 JSON 字串保存。欄位型別與預設（D8 補齊，與 DB 實查一致）：`item_id` INTEGER PK；`caption`／`location_name`／`media_summary`／`transcript`／`on_screen_text` 為 TEXT NOT NULL 預設 `''`；`hashtags`／`mentions`／`extracted_urls`／`extracted_entities`／`saved_collections` 為 TEXT NOT NULL 預設 `'[]'`（JSON 陣列字串）；`transcript_truncated` 為 INTEGER NOT NULL 預設 0。長文字與主表分離，`getState` 不回傳本表；前端展開單則以 `getItemContent(id)` 懶載入，唯 `exportMarkdown` 與 `listExternalPushQueue` 在後端讀取。入庫上限由 action 驗證：caption 20,000 字、逐字稿與敘事摘要各 6,000 字、畫面文字最多 50 條、外部連結與實體各最多 20 項。

### 7.5 `tags` 與 `item_tags`

| 資料表 | 欄位 | 說明 |
|---|---|---|
| `tags` | `id` PK、`name` UNIQUE、`origin`（預設 `ai`） | 標籤詞彙表；`origin` 記首次建立來源 |
| `item_tags` | `item_id`、`tag_id`，複合 PK | 貼文—標籤多對多關聯 |

Top 標籤統計在讀取時以關聯計數計算，不另存 `usage_count`。

### 7.6 `sync_cursors` 與 `app_settings`

`sync_cursors` 每來源一列（`ig_liked`、`ig_saved`）：

| 欄位 | 說明 |
|---|---|
| `source_key` PK | 來源鍵 |
| `current_month` | 目前回溯月份 `YYYY-MM` |
| `next_cursor` | 該月份內的分頁游標 |
| `month_seq` | 該月已分配的排序序號計數 |
| `backfill_status` | `idle`／`running`／`paused`／`paused_rate_limit`／`completed` |
| `backfill_done` | 該來源是否已回溯到 2026-01 並耗盡 |
| `target_count` | 查詢回傳的範圍內總數，僅供進度估算 |
| `last_latest_sync_at` | 最近一次增量同步時間，決定 6 小時到期 |
| `last_error`、`updated_at` | 最近錯誤訊息與更新時間 |

欄位型別與預設（D8 補齊，與 DB 實查一致）：`source_key` TEXT PK；`current_month`／`next_cursor` TEXT 可空；`month_seq` INTEGER NOT NULL 預設 0；`backfill_status` TEXT NOT NULL 預設 `idle`；`backfill_done` INTEGER NOT NULL 預設 0；`target_count`／`last_latest_sync_at` INTEGER 可空；`last_error` TEXT NOT NULL 預設 `''`；`updated_at` INTEGER NOT NULL。`app_settings` 為 `key` TEXT PK、`value` TEXT NOT NULL 預設 `''`。

`app_settings` 為鍵值表（`key` PK、`value` 字串），目前使用：

| key | 內容 |
|---|---|
| `auto_archive_before_days` | 自動歸檔天數門檻；空值＝關閉 |
| `auto_archive_action` | `read` 標已讀／`archive` 封存 |
| `daily_review` | JSON：`{date, ids}` 當日回顧快取，同日不換題 |
| `last_collection_sync_at` | 珍藏分類最近對映時間，控制每週頻率 |
| `sync_turn` | 回溯／補圖逐輪交替的輪次標記（第 8 節決策 3） |
| `fts_rebuild_required` | 一次性遷移旗標（D7 補齊）：`1`＝下次讀取時全量重算 `search_text`＋FTS5 rebuild，重建完成後歸 `0`；v2.1 已驗證歸零（13.8） |

### 7.7 收藏時間與排序鍵

IG 不給精確收藏時間，實作以單一字串排序鍵 `collected_sort_key` 同時表達時間與同月順序：

- **逐月回溯**：`YYYY-MM-00T00:00:00#NNNNNN`，序號由 `999999 - month_seq` 遞減分配，完整保留 API 回傳的新舊順序；`collection_precision = month_estimated`，介面顯示「約 YYYY-MM 收藏」。
- **增量同步新發現**：完整 ISO 觀測時間＋反序號；`collection_precision = exact_observed`，介面顯示觀測日期。此日期是「同步發現日」，與實際按愛心時間誤差在同步間隔內。
- 同一貼文被另一來源或重新收藏時，排序鍵只往較新方向更新（取最近一次收藏活動），不倒退；精確觀測可把精度由月份推估升級，月份資料不會把精確精度降級。
- `liked_month`／`saved_month` 只在首次證明該來源時寫入，之後不覆寫；卡片時間標籤以兩者較晚月份或精確觀測日呈現。

### 7.8 搜尋索引 `items_fts`

- `items.search_text` 是唯一搜尋文字來源：作者帳號／名稱、分類、摘要、筆記、標籤、珍藏分類、caption、敘事摘要、逐字稿、地點、畫面文字、hashtag、實體、外部連結，串接後轉小寫並截斷至 20,000 字。
- `items_fts` 為 FTS5 虛擬表 `fts5(search_text, tokenize='trigram')`，`rowid = items.id`。它**不在 migration 中建立**，而是第一次長詞搜尋時由程式懶建立；若 runtime SQLite 不支援 FTS5，自動降級為 LIKE 搜尋，功能不中斷。
- 建立或發現 FTS 列數與 `items` 不一致時，全量由 `search_text` 重建；單則內容、分類、標籤、筆記變更時同步更新該列 `search_text` 與 FTS 列。
- migration `0003` 重分類時同步改寫 `search_text` 中的分類名稱，舊分類詞曾可能殘留在 FTS 索引。v2.0 migration `0005` 寫入 `app_settings.fts_rebuild_required = 1`，遷移後一次性 `search_text` 全量重算＋FTS5 rebuild 清除舊分類詞殘留。**v2.1 落盤驗證（D10）**：正式庫已實際觸發混合搜尋，`items_fts` 虛擬表與 5 張影子表已實體建立、FTS 列數 213 與 `items` 一致、`fts_rebuild_required` 已歸 `0`（13.8）。兩空間統一採相同混合搜尋策略（第 9 節）。

### 7.9 Migration 歷程

| Migration | 內容 |
|---|---|
| `0001_initial.sql` | 空間模板初始表（已被 0002 取代） |
| `0002_ig_organizer_schema.sql` | 建立六張表與排序索引，刪除模板表 |
| `0003_add_fitness_and_hairstyle_categories.sql` | 新增「健身運動」「髮型／造型」、調整順序、以關鍵字規則重分類未鎖定既有項目並改寫 `search_text` 分類詞 |
| `0004_add_representative_thumbnail_columns.sql` | `items` 新增代表縮圖欄位：`thumbnail_status`（pending／done／missing／failed）、`thumbnail_blob_key`、`thumbnail_width`、`thumbnail_height`、`thumbnail_bytes`、`thumbnail_content_type`、`thumbnail_is_representative_only`、`thumbnail_attempts`、`thumbnail_fetched_at`；圖檔本體存 blob 靜態檔案，不進 `app.db` |
| `0005_v2_unified_schema_external_push_state.sql` | v2.0 統一重構：`items` 新增 `media_count`；`saved_collections` 複製至 `item_contents` 後自 `items` 移除（無損）；新建 `external_push_state`；寫入 `fts_rebuild_required = 1` 觸發一次性搜尋重建 |
| `0006_normalize_post_created_at.sql` | `post_created_at` 舊格式 `YYYY-MM-DD HH:MM:SS` 轉 ISO 8601（`T` 分隔＋`Z`） |
| `0007_v2_1_category_slug_and_indexes.sql` | v2.1 收尾對齊：`categories` 新增 `slug`（TEXT NOT NULL 預設 `''`）並回填八大類固定 slug、非八大類回填 `custom-<id>`、建 `categories_slug_unique` UNIQUE 索引；補 `items_category_id_idx`／`items_status_idx`，排序索引改為 `items_collected_sort_key_idx (collected_sort_key DESC)`；`media_count < 1` 修正為 1。不重排 `categories.id`、不重建 `items` 調整欄位順序 |

### 7.10 `external_push_state` 外部網站推送狀態（v2.0 新增）

與 `items` 1:1 的獨立表，記錄推送至外部網站（GCP Cloud Run＋PostgreSQL＋Cloud Storage）的水位。分表原因：更新推送時間不得誤觸 `items.updated_at`，因為 `items.updated_at` 本身就是增量推送的比對基準。

| 欄位 | 型別 | 說明 |
|---|---|---|
| `item_id` | INTEGER PK | 對應 `items.id` |
| `pushed_item_updated_at` | INTEGER（ms），可空 | 上次成功推送時的 `items.updated_at` 水位 |
| `thumbnail_pushed_at` | INTEGER（ms），可空 | 代表縮圖成功推送時間 |
| `push_attempts` | INTEGER NOT NULL，預設 0 | 推送嘗試計數 |
| `last_push_error` | TEXT NOT NULL，預設 `''` | 最近一次推送錯誤訊息 |

增量推送查詢條件：`items.updated_at > COALESCE(pushed_item_updated_at, 0)`，或 `thumbnail_status = 'done' AND thumbnail_pushed_at IS NULL`。**防漏推定案（D9）**：`listExternalPushQueue` 一律 `LEFT JOIN external_push_state` 搭配 `COALESCE(pushed_item_updated_at, 0)` 並明列欄位名稱（D11），兼容「已預建列」（Threads）與「未建列」（IG 目前 0 列）兩種狀態，禁止 INNER JOIN；IG 實測在 0 列狀態下仍回傳全部 213 則待推（13.8）。`listExternalPushQueue`（上限 500、預設 100）回傳待推列的熱欄位、標籤、冷文、縮圖 metadata 與 `categoryName`／`categorySlug`（wire 格式 `category_name`／`category_slug`，不用本地 `category_id` 作跨庫識別）；`recordExternalPush` 回寫結果，成功推進水位、失敗累計嘗試並存錯誤，全程不修改 `items.updated_at`。推送傳輸與公開／私人分流見 8.6。

## 8. 同步狀態機

排程每 30 分鐘呼叫 `syncTick`；使用者按「立即同步」呼叫 `requestSync`。兩者共用同一決策邏輯 `runSyncDecision`，且同一時間只允許一個背景任務執行（已在跑時回 `already-running`）。

決策優先序：

1. 任一來源 `paused_rate_limit` → 不啟動任何 IG 工作，回 `paused-rate-limit`。
2. 任一來源增量同步逾期（距 `last_latest_sync_at` 超過 6 小時或從未同步），或使用者強制最新同步 → 對該來源做增量同步。手動暫停回溯期間，增量同步仍可執行。
3. 否則若有來源未完成回溯且未手動暫停 → 抓一頁逐月回溯與一批代表縮圖（30 則）逐輪交替（`app_settings.sync_turn` 記錄輪次），使封面圖在回溯期間同步補齊；回溯雙來源交替，挑最久未更新的來源。
4. 回溯都完成後 → 先補媒體理解佇列，再補代表縮圖佇列；皆無待補項目回 `up-to-date`。使用者按「補封面圖」可隨時手動啟動一批（限速暫停或同步進行中時不啟動）。

### 8.1 逐月回溯

- 每來源獨立狀態：`current_month` 從啟動當月開始，每次以 `--since YYYY-MM-01 --until 次月-01 --limit 50` 抓一頁，必要時帶 `--after next_cursor`；回傳順序即收藏新舊順序，必須原樣保留。
- 本頁入庫後推進游標：有下一頁留在同月；無下一頁（或空頁）進到前一個月並重置 `month_seq`；走到 2026-01 且該月耗盡才標 `backfill_done = 1`、`backfill_status = completed`。
- **完成判定只看 2026-01 窗口耗盡**；`target_count`（618／15 類數字）只供進度估算，達到或未達到都不提前／延後完成，避免回溯期間新收藏造成漏抓。
- 若回傳宣稱有下一頁但本頁不足 50 則，視為回傳不完整：不推進游標、保留原游標下輪重抓同一頁，已入庫者合併、缺漏者補入。
- 游標失效／過期錯誤視為該月窗口耗盡，往前一個月推進並在報告註明。
- 已入庫貼文在回溯中再次出現時，只合併來源標記與月份、必要時更新排序鍵，不重新分類、不覆蓋人工狀態；背景任務對已知貼文只回傳最小列 `{mediaId, known: true}`。

### 8.2 增量同步（6 小時）

- 以 `--since 2026-01-01 --limit 50` 抓該來源最新頁。新貼文完整入庫並標 `exact_observed`；已知貼文只合併來源。
- 爆量處理：若整頁都是新貼文且有下一頁，續抓下一頁，最多 3 頁，直到某頁出現已知貼文為止，避免兩次同步之間的新收藏被截斷。
- 完成後更新 `last_latest_sync_at` 與 `target_count`。實作不保存 frontier ID 清單，以「已知 media_id 集合」作為新舊邊界；已知集合取最近 2,000 則傳給背景任務比對。

### 8.3 媒體理解與 AI 狀態

- 新貼文入庫時，背景 agent 已用清單內嵌摘要完成分類、2–3 標籤與繁中摘要（`ai_status = basic_done`）；同批最多再對 20 則新貼文呼叫一次 `media-understanding`。
- `understanding_status`：`pending` 待補／`completed` 有逐字稿或畫面文字／`empty` 已檢查但無儲存結果／`failed` 保留狀態值（目前流程以 `pending` 重試為主）。
- 補齊批次每次最多 20 則 `pending`，依收藏排序由新到舊；結果寫入逐字稿、畫面文字與敘事摘要。若新文字帶來實質資訊且未鎖定，重寫摘要並重估分類／標籤，`ai_status = enriched_done`；空結果標 `empty` 後不再自動重試。
- 空結果不代表影片沒有語音或文字，只代表連接器沒有可用的已儲存理解結果。

### 8.4 珍藏分類對映

- 啟動條件：雙來源回溯皆完成、距上次對映超過 7 天，且當輪是珍藏來源的增量同步。回溯期間不對映。
- 流程：讀 `saved-collections`，逐分類分頁讀成員 media_id（每分類最多 4 頁、每頁 50），只標記已入庫貼文，不匯入未知貼文，避免帶入 2026 年以前珍藏。
- 結果寫入 `item_contents.saved_collections`（v2.0 冷表）；尚無標籤且未鎖定者以分類名稱作初始標籤。對映完成時間記入 `last_collection_sync_at`。

### 8.5 限速與錯誤

- 任一步驟遇 429：背景任務停止抓取並以 `outcome = rate_limited` 回報；已抓到的列照常入庫，雙來源游標一併標 `paused_rate_limit`，介面顯示暫停與「恢復同步」按鈕。恢復只由使用者手動觸發，恢復當下立即啟動下一單位同步。
- 其他錯誤：以 `outcome = error` 回報，記錄 `last_error`，並把增量同步時間先行標記，避免失敗來源堵住每一輪排程；回溯於下一輪重試。錯誤不推進回溯游標、不刪除資料。
- 手動暫停（`paused`）只停回溯；增量同步與本機整理功能不受影響。限速暫停期間搜尋、分類、批次、回顧、匯出照常可用。

### 8.6 代表縮圖抓取規範（v1.8 新增，已實作）

**來源與界線**

- 唯一可用路徑：備援查詢 `/opt/hatch/bin/hatch-zeitgeist --raw --post-url '<貼文 URL>'` 回傳的 `thumbnail_url`（及 `is_carousel` 標記）。按愛心／珍藏清單、單則詳情、公開頁面皆無圖片欄位，不再嘗試。
- 每則只有**一張代表圖**：Reels 為封面、輪播為 best image（`is_representative_only = true`）、單圖為貼文本圖。原圖、輪播全部子圖、影片檔皆不可抓，介面與文案一律稱「代表縮圖」，不稱原圖。
- `thumbnail_url` 為簽名 CDN 連結、約 4 天到期：取得後**立即下載**，連結本身不保存、不熱連結、不傳給外部網站。

**批次與限速**

- 每批 30 則（使用者規範 20–50 則），依收藏排序由新到舊取 `thumbnail_status = pending`（或 `failed` 且嘗試 <3 次）者；新收藏入庫即為 `pending`，自動進入佇列。
- 排程上與逐月回溯逐輪交替（第 8 節決策 3）；回溯完成後接在媒體理解之後；也可由介面「補封面圖」手動啟動。
- 任一步驟遇 429：立即停止本批、不自動重試，已存圖片保留，雙來源游標標 `paused_rate_limit`，與同步共用同一暫停／手動恢復機制（第 8.5 節）。
- 無 `thumbnail_url` → 標 `missing`，維持分類色卡，不以作者頭像替代；下載／轉檔失敗 → 標 `failed` 並累計 `thumbnail_attempts`，上限 3 次後不再自動重試。

**壓縮與儲存（一次抓取、雙邊共用）**

- 下載後立即壓縮：**長邊上限 1600px、WebP 品質 82**（WebP 失敗時 JPEG 品質 82），等比例縮小、不放大。例：3024×4032、4.3 MB 的輪播代表圖 → 1200×1600 WebP 約 612 KB；640×1136 Reels 封面不放大，約 64 KB。此尺寸保留 Karina／髮型等分類的檢視細節；外部網站收到後自行再切列表小縮圖。
- 壓縮檔先存共用存檔 `~/workspace/your_files/ig-collection-thumbnails/<mediaId>.webp`，再經 `saveThumbnail` action 存入空間 blob 靜態檔案（key `thumbnails/<mediaId>.webp`）。**圖檔不進 SQLite `app.db`**，避免拖慢 `getState`；`items` 只存 blob key 與 metadata，`getState` 只回 blob URL 字串。
- `saveThumbnail` 以圖片檔頭（PNG IHDR／JPEG SOF／WebP VP8・VP8L・VP8X）驗證實際 `width`／`height`，長邊 >1600px 或檔案 >2.5 MB 直接拒絕，metadata 不信任回報值。
- 同一份壓縮圖檔供本空間顯示與後續推送外部網站共用；推送時讀共用存檔／blob 與 `thumbnailManifest` 清單，**不對 IG 重複發請求**。

**推送 metadata（外部網站：GCP Cloud Run＋PostgreSQL＋Cloud Storage）**

- `thumbnailManifest` action 回傳每則：`mediaId`、`url`、作者、`categoryName`、`categorySlug`（v2.1，不輸出本地 `category_id` 作跨庫識別）、`postType`、`status`、`blobKey`、`width`、`height`、`isRepresentativeOnly`（輪播為 `true`）、`bytes`、`contentType`、`fetchedAt`，支援分頁。
- 推送圖片時 metadata 必須一併帶 `width`、`height`、`is_representative_only`；網站後端驗證後存入**私有** GCS Bucket 並自行產生列表小縮圖，資料庫只存路徑與 metadata。傳輸方式與 API 合約見 `collection-website-api-contract-draft.md`。

**公開／私人分流（外部網站）**

- 未登入（公開）狀態：只顯示分類色卡、摘要與原文連結，不載入縮圖、不顯示 caption／逐字稿等全文。
- 登入（本人）狀態：才載入私有縮圖（經後端授權或短效簽名 URL）與全文。
- 本空間本身為私人空間，縮圖直接顯示；分享空間時等同分享已抓取的代表圖，分享前應知悉。

**介面呈現**

- 卡片牆：有圖顯示真封面（4:5 裁切、lazy loading），輪播右下角標註「代表縮圖」；無圖維持分類色卡。清單模式顯示小封面（輪播同樣標註）。展開顯示大圖，輪播附「代表縮圖（輪播貼文僅顯示一張，完整內容請回 IG 查看）」說明。
- 頁首顯示封面縮圖進度（已補／待補／無圖則數）與「補封面圖」按鈕。

## 9. 混合搜尋（實作定案）

查詢先以空白切成關鍵詞（最多取 8 詞），逐詞依字元數分流，多詞結果取交集：

| 詞長 | 路徑 | 實作 |
|---|---|---|
| ≥3 字元 | FTS5 trigram | `SELECT rowid FROM items_fts WHERE items_fts MATCH '"詞"' LIMIT 2000`；詞內雙引號加倍跳脫，以 phrase 形式查詢，避免 FTS 語法注入 |
| 1–2 字元 | LIKE 子字串 | `SELECT id FROM items WHERE search_text LIKE '%詞%' ESCAPE '\' LIMIT 2000`；`%`、`_`、`\` 先跳脫，詞轉小寫比對 |
| ≥3 字元但 FTS 不可用或查詢失敗 | 降級 LIKE | 同上 LIKE 路徑，確保搜尋不中斷 |

定案數字：**每詞單次上限 `LIMIT 2000`**（FTS 與 LIKE 相同）。v1.6 寫的「每頁 50、單次上限 200、另以 COUNT 回傳總數」未實作，正式廢止。回傳 `total` 為交集後 ID 數，受每詞 2,000 上限影響；在約 633 則規模下不會觸頂。回傳 `mode` 為實際使用路徑：`fts`／`like`／`hybrid`，介面在搜尋框下方顯示模式與符合筆數。

搜尋範圍即 `search_text` 內容（作者、分類、摘要、筆記、標籤、珍藏分類、caption、敘事摘要、逐字稿、地點、畫面文字、hashtag、實體、連結）。結果順序由前端目前排序決定，不使用 FTS rank。若後端搜尋 action 本身失敗，前端退回本機子字串比對（作者、分類、摘要、caption、標籤）。

## 10. 後端 actions（實際清單）

| Action | 功能 |
|---|---|
| `getState` | 回傳全部收藏**熱資料**與標籤、分類與計數、雙來源游標進度、縮圖進度、每日回顧 ID、媒體理解待補數、自動歸檔設定、同步狀態；不含冷文 |
| `getItemContent` | 以 `id` 懶載入單則冷文（caption、逐字稿、畫面文字、珍藏分類等） |
| `exportMarkdown` | 後端讀冷資料產生 Markdown 匯出（全部或選取） |
| `listExternalPushQueue` | 列出待推送外部網站的增量列（含冷文、縮圖 metadata 與 `categoryName`／`categorySlug`，上限 500）；`LEFT JOIN`＋`COALESCE` 防漏推、明列欄位名（D9／D11） |
| `recordExternalPush` | 回寫推送結果至 `external_push_state`，不觸發 `items.updated_at` |
| `searchItems` | 混合搜尋，回傳符合 ID、模式、總數 |
| `requestSync` | 手動啟動同步（`auto` 依決策／`latest` 強制最新） |
| `syncTick` | 排程每 30 分鐘呼叫；先套用自動歸檔規則，再跑同步決策 |
| `setSyncPaused` | 手動暫停回溯，或恢復同步（含限速暫停恢復） |
| `saveSyncResult` | 背景任務回寫入口：入庫／合併、推進游標、珍藏分類對映、媒體理解補齊、限速／錯誤結果 |
| `requestUnderstanding` | 手動啟動一批媒體理解補齊（最多 20 則） |
| `requestThumbnails` | 手動啟動一批代表縮圖補齊（30 則，備援查詢逐則抓取） |
| `saveThumbnail` | 存入一張壓縮後代表縮圖（blob 靜態檔案）並驗證／記錄 width、height、is_representative_only |
| `finishThumbnailBatch` | 結束縮圖批次：記錄 missing／failed，或 429 限速暫停 |
| `thumbnailManifest` | 回傳縮圖 metadata 清單供外部網站推送（一次抓取雙邊共用，含 `categoryName`／`categorySlug`） |
| `updateItem` | 單則更新狀態、已看、星號、分類、標籤、筆記；改分類／標籤自動鎖定 |
| `bulkUpdateItems` | 批次更新已看、狀態、分類、加標籤；可略過星號／永久參考；單次 ID 上限 5,000 |
| `updateArchiveSettings` | 保存自動歸檔天數與動作，保存當下立即套用一次 |
| `markReviewed` | 標記每日回顧已檢視，14 天內不重抽 |

輸入皆以 zod schema 驗證（長度、數量、enum 上限）；`saveSyncResult` 對已知貼文、空欄位採「非空才更新」，人工欄位永不覆寫。v1.4 理想規格中的 `getSyncStatus`、`resumeSync`、`backfillNext` 等獨立 action 未拆分，功能分別併入 `getState`、`setSyncPaused`、`requestSync`；`exportMarkdown` 於 v2.0 冷熱分離後獨立為後端 action。

## 11. 前端功能

- **頁首狀態**：已收錄總數、預估總量（`target_count` 合計，註明去重後可能略少）、雙來源回溯月份／完成狀態、媒體理解待補數、限速暫停提示；按鈕包含立即同步、暫停／恢復、補齊理解、設定。
- **檢視分頁**：全部／待看／待實作／永久參考／星號／未讀／封存；封存項目只在封存分頁出現。
- **篩選**：主分類、Top 24 標籤（單選）、來源（按愛心／珍藏）、時間（近 7 天／近 30 天／3 個月以前／6 個月以前／1 年以前／指定日期之前，依 `collected_sort_key` 日期判斷，月份推估列以該月計）、全文搜尋；全部條件取交集。
- **排序**：最新收藏（預設）、最早收藏、貼文最新發布、貼文最早發布。
- **清單／卡片牆**：預設清單（有圖顯示小封面）；卡片牆顯示真封面圖，輪播標註「代表縮圖」，抓不到圖者維持分類色佔位卡。卡片顯示摘要、作者、分類、標籤、來源徽章（愛心／書籤）、收藏時間標籤與狀態；展開時以 `getItemContent(id)` 懶載入 caption、逐字稿、畫面文字、實體、連結與 IG 原文連結，不在空間內播放影片。展開同時標記已看。
- **單則操作**：已看、星號、狀態、分類、標籤、筆記（上限 1,000 字）、封存。
- **批次操作**：逐則勾選、Shift 連選、全選符合篩選條件；底部工具列提供已看／未看、狀態、分類、加標籤、匯出選取。超過 50 則二次確認；預設略過星號精選並回報略過數。
- **每日回顧**：同日固定 2 則，存於 `app_settings.daily_review`，重整不換題。候選為收藏超過 30 天、未封存者，優先待實作／永久參考，其次星號，再其次全部舊收藏；已檢視者 14 天冷卻。點「在 IG 開啟」或「已回顧」寫入 `last_reviewed_at`。
- **自動歸檔設定**：預設關閉。開啟後，未讀、未星號、未封存且收藏超過指定天數者，於保存設定時與每輪 `syncTick` 自動標已讀或封存。
- **Markdown 匯出**：後端 `exportMarkdown` 讀冷資料產生並下載 `ig-collection-YYYY-MM-DD.md`，可匯出全部或選取項目；內容含作者、分類、摘要、連結、來源、收藏時間標籤、發布日期、狀態、標籤、珍藏分類、筆記、caption、逐字稿與畫面文字。不打包圖片。

## 12. 排程

| 排程 | 頻率 | 行為 |
|---|---|---|
| `ig-collection-sync-30m` | 每 30 分鐘 | 呼叫空間 `syncTick`：增量逾期先增量，否則一頁回溯，皆完成後補媒體理解；限速暫停時不動作 |
| `ig-organizer-completion-watch` | 每 6 小時（2026-12-13 20:55 起） | 靜默檢查回溯與媒體理解進度；全部完成或限速需手動恢復時才通知，進行中不打擾；完成或通知後移除，硬性截止 2026-12-16 21:00 |

回溯速度估算：每 30 分鐘一頁（50 則）、雙來源交替，618 則按愛心至少 13 個非空頁，另加空月份與珍藏頁面，整體約需 7–9 小時量級；實際以頁首游標月份為準，不承諾固定完成時間。

## 13. 驗證結果（已套入）

以下為 2026-12-13 實際操作空間與檢查資料的結果；未跑到的流程明確標示待驗證，不宣稱通過。

### 13.1 第 0 期唯讀實測

- 日期參數確認為收藏時間；2026 年至今按愛心 618 則、珍藏 15 則；雙來源去重鍵可行；媒體理解抽樣覆蓋逐字稿 8/10、畫面文字 9/10、敘事摘要 9/10；封面縮圖恆空、無精確收藏時間欄位。結論：核心功能可做；封面圖當時改佔位卡，後續備援路徑實測（13.6）推翻「無圖」前提，v1.8 已補真封面。

### 13.2 初版交付驗證

- 空間建立後已收錄真實資料，交付當下 **213 則**，背景逐月回溯進行中（當時雙來源皆在 2026-11 月份）。
- 搜尋「Karina」可由 50 則篩至 3 則（當時為正規化文字比對路徑）。
- 批次「全選符合條件」後批次工具列正常出現。

### 13.3 混合搜尋驗證（v1.6 決策 1 套用後）

| 查詢 | 預期路徑 | 結果 |
|---|---|---|
| `Karina`（6 字元） | FTS5 trigram | 命中 10 則，模式顯示 FTS |
| `健身`（2 字元） | LIKE 子字串 | 命中 30 則，模式顯示短關鍵字比對 |
| `健身運動`（4 字元） | FTS5 trigram | 命中 28 則，模式顯示 FTS |

三者皆正常，且介面顯示實際模式與符合筆數。短詞與長詞上限同為 2,000 的實作已寫回第 9 節作為正式規格。

### 13.4 新分類與重新分類驗證（v1.6 決策 4B 套用後）

既有 213 則重新分類結果：

| 分類 | 套用前 | 套用後 |
|---|---:|---:|
| 健身運動（新增） | — | 28 |
| 髮型／造型（新增） | — | 34 |
| 金融與其他學習 | 71 | 32 |
| 娛樂／生活／其他 | 64 | 41 |

合計 62 則移入新分類，與兩舊分類減少量（39＋23）一致；使用者手動鎖定的分類未被改派。套用前初步分佈（213 則）：金融與其他學習 71、娛樂／生活／其他 64、台北活動／美食／旅遊 36、語言學習 29、Karina／aespa 10、AI／Agent／開發工具 3；此為回溯未完成、媒體理解未全數跑完時的樣本，後續數字會隨回溯變動。

### 13.5 尚待驗證

- 雙來源逐月回溯走完至 2026-01 的最終收錄總數與 633 估算的落差（靜默監看中）。
- 媒體理解佇列清空後的逐字稿覆蓋率。
- 珍藏分類首次對映（回溯完成後才啟動）與衍生標籤正確性。
- 429 限速暫停與手動恢復的實際觸發路徑（程式已實作，未實際遇到）。
- 自動歸檔開啟後的實際執行（目前依決策保持關閉）。

### 13.6 代表縮圖實測與 v1.8 驗證（2026-12-13）

- 備援查詢實測三種類型皆可抓代表圖並實際下載驗證：Reels 640×1136 約 76 KB、輪播 3024×4032 約 4.3 MB（單張代表圖）、單圖 1080×1080 約 274 KB；簽名連結約 4 天到期。已收錄 213 則類型分佈：Reels 193、輪播 15、單圖 3、一般影片 2。
- 壓縮規範驗證：輪播原圖以長邊 1600px、WebP 品質 82 壓縮為 1200×1600、約 612 KB；Reels 封面 640×1136 不放大、約 64 KB；單圖 1080×1080、約 115 KB。
- 存檔管線驗證（沙盒資料庫）：以已下載的輪播代表圖呼叫 `saveThumbnail`，回傳 blob key `thumbnails/<mediaId>.webp` 與檔頭驗證尺寸 1200×1600；`thumbnailManifest` 正確回傳 `width`、`height`、`isRepresentativeOnly: true` 等 metadata；未壓縮的 4.3 MB 原圖被 schema 上限拒絕。正式資料的第一批補齊於 v1.8 交付後自動啟動，之後由排程與回溯交替推進。
- 尚待驗證：全量補齊的實際覆蓋率（`missing` 比例）、429 於縮圖批次的實際觸發路徑、外部網站推送（網站尚未建立）。

### 13.7 v2.0 統一重構遷移驗證（2026-12-13）

- 遷移方式：本地 SQLite migration（`0005`＋`0006`），未刪庫重抓 API、未遺失雙來源回溯游標；兩空間維持獨立，排程與 429 限速隔離不變。
- 無損驗證：遷移前後已收錄 **213 則**筆數一致，雙來源游標完整保留，**30 張已補代表縮圖**（blob 靜態檔案）完整保留；`saved_collections` 值複製至 `item_contents` 後才自 `items` 移除。
- 新結構驗證：`media_count` 與 `external_push_state` 已建立，`post_created_at` 標準化 ISO 8601；`getState` 只回熱資料、展開走 `getItemContent`，`exportMarkdown` 與外部推送佇列在後端讀冷資料。
- 搜尋重建：一次性 `search_text`＋FTS5 全量重建已安排（`fts_rebuild_required` 旗標），清除舊分類詞殘留；已於 v2.1 驗證完成（13.8）。
- 尚待驗證：外部網站實際推送（Next.js 網站尚未動工，`listExternalPushQueue`／`recordExternalPush` 待網站端點就緒後驗證）；其餘待驗證項同 13.5、13.6。

### 13.8 v2.1 收尾對齊驗證（2026-12-13，依 db-schema-crosscheck 對帳報告）

- **D1 slug**：正式庫 `categories` 已新增 `slug`＋`categories_slug_unique` UNIQUE 索引，八列回填與 6.1 固定值一致（`ai-agent-devtools`／`language-learning`／`karina-aespa`／`fitness-sports`／`hairstyle-fashion`／`taipei-food-travel`／`finance-learning`／`life-entertainment`）；本地 `id` 未重排（健身運動 id 7、髮型／造型 id 8、台北活動／美食／旅遊 id 4、金融與其他學習 id 5、娛樂／生活／其他 id 6）。推送佇列與 `thumbnailManifest` 輸出 `categoryName`／`categorySlug`，自訂分類自動產生唯一 slug。
- **D2／D3 媒體語意**：正式庫 213 則 `media_count` 最小值 1、`< 1` 列數 0；`media_count = 0`＋`media_type = 'TEXT_ONLY'`＝純文字（Threads）、有媒體 `media_count >= 1`、IG 恆 `>= 1` 已寫入 7.3。
- **D4 索引**：`items_category_id_idx (category_id)`、`items_status_idx (status)`、`items_collected_sort_key_idx (collected_sort_key DESC)` 已於正式庫建立（舊 `items_sort_key_idx` 已移除）。
- **D5／D11 維持現狀**：`retry_count` 定案 IG 專屬；欄位物理順序不重建調整，共用查詢／推送明列欄位名、不用 `SELECT *` 位置。
- **D9 防漏推**：`listExternalPushQueue` 改明列欄位＋`LEFT JOIN external_push_state`＋`COALESCE(pushed_item_updated_at, 0)`，實測 `external_push_state` 0 列時仍回傳全部 213 則待推，不漏推。
- **D6／D7／D8 文件補齊**：系統表清單、冷表與游標表欄位型別／預設、`fts_rebuild_required`／`sync_turn` key 已補入第 7 節。
- **FTS 落盤（D10）**：正式庫實際觸發混合搜尋——「健身運動」FTS 命中 28 筆、「健身」LIKE 命中 30 筆、「Karina」FTS 命中 10 筆；`items_fts` 與 5 張影子表已實體建立、FTS 列數 213、`fts_rebuild_required = 0` 已清除。
- 遷移方式：本地 migration `0007`，未刪庫、未重抓 API、未遺失雙來源游標與既有資料。尚待驗證項同 13.5／13.6（回溯最終總數、珍藏分類對映、429 路徑、外部網站實際推送）。

## 14. 與 v1.4 理想規格的差異對照與已知限制

實作採務實子集，以下差異為正式定案，不是待修 bug；日後若要補齊，逐項討論後以新 migration／新版規格處理。

| 面向 | v1.4 理想設計 | 實際實作 |
|---|---|---|
| 搜尋文件 | 獨立 `search_documents` 表 | `items.search_text` 欄位 |
| 搜尋上限 | 短詞每頁 50、單次 200、COUNT 總數 | 每詞 `LIMIT 2000`，總數為交集 ID 數 |
| 排序鍵 | 雙來源各一組 sort_at／seq＋合併欄位 | 單一 `collected_sort_key` 字串，取最近活動 |
| 精度 | 雙來源各一精度，含 `provisional_gap` | 單一 `collection_precision`（`month_estimated`／`exact_observed`） |
| 增量邊界 | frontier ID 清單與 gap 狀態機 | 已知 media_id 集合比對，整頁全新時最多續抓 3 頁 |
| 珍藏分類 | `ig_saved_collections`＋`item_saved_collections` 關聯表 | `item_contents.saved_collections` JSON 名稱陣列（v2.0 搬入冷表） |
| 標籤來源 | `item_tags.origin` 區分同名標籤來源 | `tags.origin` 記首次建立來源 |
| 同步狀態 | `sync_cursors` 完整欄位＋`connector_state`＋`job_leases`＋`job_runs` | 精簡 `sync_cursors`；單任務互斥由背景 refresh 機制保證；無 job 紀錄表 |
| 每日回顧 | `daily_review_sessions` 表、曝光／檢視雙冷卻 | `app_settings` 快取；只有檢視後 14 天冷卻 |
| 其他欄位 | `platform`、`duration_sec`、愛心／留言數、詳情修復狀態 | 未實作；Reels 不顯示秒數，缺欄位不補抓單則詳情 |
| 查詢方式 | 後端多條件查詢＋分頁 | `getState` 回熱資料、前端篩選，冷文 `getItemContent` 懶載入；搜尋後端回 ID |
| embedding | 選配附表 | 未建表，未啟用語意搜尋 |

已知限制：

1. 封面圖為單張代表縮圖（非原圖、輪播僅一張）；抓不到者維持分類色卡。看完整畫面連回 IG 原文。
2. 歷史收藏時間只有月份；時間篩選對月份推估列以該月 00 日計，邊界附近可能差一個月內的日數。
3. 媒體理解是既有儲存結果而非即時分析；空值不代表內容不存在。
4. 取消收藏不自動對帳；作者刪文或轉私人後原文連結可能失效，本機內容保留。
5. migration `0003` 後 FTS 索引曾可能殘留舊分類詞；v2.0 一次性 `search_text`＋FTS5 全量重建已於 v2.1 驗證完成（`fts_rebuild_required = 0`、FTS 列數 213，13.8），此限制已解除。
6. `getState` 熱資料全量回傳在數千則規模下會變慢；目前 633 則量級無虞，冷文已懶載入。

## 15. 維運要點

- **看進度**：空間頁首顯示雙來源目前月份與已收錄數；完成後顯示回溯完成，之後每 6 小時增量同步。
- **限速**：頁首出現限速暫停時，按「恢復同步」即可；不要反覆按立即同步。
- **改分類體系**：新增分類需改 `server/src/actions.ts` 的 seed 並視需要新增 migration 重分類；介面目前只能把項目改派到既有八類。
- **改搜尋上限**：`searchItems` 中兩處 `LIMIT 2000` 同步修改，並回寫本文件第 9 節。
- **備份**：備份整個 `ts-spaces/ig-an-ai-xin-zheng-li/` 目錄（含 `app.db` 與 blob 圖檔）；還原時以同一 slug 放回。共用縮圖存檔另在 `~/workspace/your_files/ig-collection-thumbnails/`，推送外部網站時讀該處與 `thumbnailManifest`，不要重新向 IG 抓圖。匯出 Markdown 是內容備份的輕量替代，但不含同步游標與整理狀態的完整結構，也不打包圖片。
- **規格回寫**：之後逐項討論有結論時，更新本文件並升版號，註明驗證結果；不要只改程式不改規格，也不要只改規格不改程式。

## 16. 驗收清單狀態

| # | 項目 | 狀態 |
|---|---|---|
| 1 | 逐月回溯推進至 2026-01 耗盡才完成 | 程式已實作；回溯進行中，待完成確認 |
| 2 | 分母不作終止條件 | 已實作（`target_count` 僅估算） |
| 3 | 雙來源重疊去重、月份分開記錄 | 已實作；樣本重疊 0，待實際重疊案例 |
| 4 | 跨年不推測來源 | 已實作 |
| 5 | 同月順序保留 API 順序 | 已實作（排序鍵反序號） |
| 6 | 增量同步新收藏標精確觀測 | 已實作；爆量續抓上限 3 頁 |
| 7 | 珍藏分類對映不匯入未知貼文 | 已實作；待回溯完成後首次執行驗證 |
| 8 | 429 全域暫停、手動恢復 | 已實作；未實際觸發 |
| 9 | AI basic／enriched 與人工鎖定 | 已實作；鎖定不被改派已於重新分類驗證 |
| 10 | 混合搜尋長／短詞分流 | **已驗證**（13.3） |
| 11 | 每日回顧同日固定、檢視冷卻 | 已實作 |
| 12 | 批次全選、超過 50 確認、略過星號 | 工具列已驗證；其餘已實作 |
| 13 | 無幽靈欄位（cooldown、主表 embedding、單一 collection_month） | 已確認不存在 |
| 14 | 新分類與重新分類 | **已驗證**（13.4） |
| 15 | 代表縮圖分批補齊（每批 30、429 暫停） | 已實作；存檔管線已驗證（13.6），全量覆蓋率待補齊完成確認 |
| 16 | 縮圖壓縮長邊 ≤1600px、WebP／JPEG q82、不進 app.db | **已驗證**（13.6） |
| 17 | 輪播標註「代表縮圖」、無圖維持分類色卡 | 已實作 |
| 18 | 一次抓取雙邊共用＋推送 metadata（width／height／is_representative_only） | 已實作（共用存檔＋`thumbnailManifest`）；外部網站推送待網站建立 |
| 19 | 公開／私人分流（未登入只顯示色卡、摘要、原文連結） | 已寫入規範（8.6）；由外部網站實作 |
| 20 | v2.0 統一 7 表 Schema（與 Threads v3.0 對齊） | **已驗證**（13.7）：213 則、游標、30 張縮圖無損遷移 |
| 21 | 冷熱分離：`getState` 熱資料＋`getItemContent` 懶載入 | 已實作（13.7） |
| 22 | `external_push_state` 推送水位分表 | 已實作；實際推送待外部網站建立 |
| 23 | FTS 一次性全量重建清除舊分類詞 | **已驗證**（13.8）：旗標歸零、FTS 落盤 213 列 |
| 24 | 分類 slug＋UNIQUE、本地 id 不重排、推送用名稱／slug（D1） | **已驗證**（13.8） |
| 25 | 媒體預設語意：0＋TEXT_ONLY＝純文字、IG 恆 ≥1（D2／D3） | **已驗證**（13.8）：213 則最小值 1 |
| 26 | IG 補 category／status 索引、排序索引 DESC（D4） | **已驗證**（13.8） |
| 27 | 推送佇列 LEFT JOIN＋COALESCE 防漏推、明列欄位名（D9／D11） | **已驗證**（13.8）：0 列狀態回傳 213 則 |
| 28 | retry_count 為 IG 專屬（D5）、系統表與預設值文件補齊（D6–D8） | 已寫入第 7 節 |

---

*文件版本：v2.1 實作對齊版（2026-12-13）。本版依 db-schema-crosscheck 對帳報告完成最後一輪收尾對齊（Threads 同步 v3.1）：categories 新增 slug＋UNIQUE 索引、本地 id 不重排、推送改用 category_name／category_slug；媒體預設語意定案（0＋TEXT_ONLY＝純文字、IG 恆 ≥1）；補齊 category_id／status 索引與排序索引 DESC；retry_count 定案 IG 專屬；欄位物理順序不調整、共用查詢明列欄位名；推送佇列 LEFT JOIN＋COALESCE 防漏推並實測 0 列回傳 213 則；系統表、冷表與游標表預設值補齊第 7 節；FTS5 正式庫落盤 213 列、重建旗標歸零、混合搜尋命中數已實測（13.8）。遷移以本地 migration 0007 執行，未刪庫、未重抓 API。回溯完成總數、珍藏分類對映、429 路徑與外部網站實際推送仍待驗證，結果將回寫下一版。*
