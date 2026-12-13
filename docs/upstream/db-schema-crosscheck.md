# IG／Threads SQLite Schema 與規格書對帳報告（收尾對齊後重跑）

- 對帳日期：2026-12-13（Asia/Taipei）
- 方法：SQLite URI `mode=ro` 唯讀開啟；讀取 `sqlite_master.sql`、`PRAGMA table_info`、`PRAGMA foreign_key_list`、`PRAGMA index_list/index_xinfo`、各表筆數與指定聚合；`categories` 僅讀 `id/slug/name/color/sort_order`。未讀取貼文內容列，未修改資料庫、空間或規格書。
- IG DB：`~/workspace/ts-spaces/ig-an-ai-xin-zheng-li/app.db`
- IG 規格：`~/workspace/goals/ig-liked-posts-organizer/files/ig-liked-space-design/ig-liked-space-design.md`（v2.1，第 6.1、7 節，含 7.3）
- Threads DB：`~/workspace/ts-spaces/threads-an-ai-xin-zheng-li/app.db`
- Threads 規格：`~/workspace/your_files/threads-liked-space-spec/threads-liked-space-spec.md`（v3.1，第 6.1、7 節，含 7.3）
- 完整 DDL：[ig-schema.sql](ig-schema.sql)、[threads-schema.sql](threads-schema.sql)。含應用／系統表、FTS5 虛擬表與 5 張影子表、明示索引；PK／UNIQUE autoindex 的 `sqlite_master.sql` 為空，約束包含在 `CREATE TABLE` 內。

## 1. 結論摘要

### 1.1 總體判定

上一輪 D1–D11 收尾項目已實質落盤，兩庫 Schema 與最新規格高度一致：

- 兩庫各有 8 張應用表、17 張物理表；IG 應用表 77 欄、Threads 79 欄，差異仍是 Threads `item_contents` 多 `raw_text`、`root_text`。
- 兩庫 `categories.slug` 均已建立、八大 slug 值正確，且各有 UNIQUE 索引；分類 `name/color/sort_order/slug` 八列完全相同，本地 `id` 對映差異依 D1 定案維持。
- IG 已補齊 `items_category_id_idx`、`items_status_idx`，排序索引已對齊 `items_collected_sort_key_idx (collected_sort_key DESC)`。
- Threads `items_fts` 虛擬表與 5 張影子表均已實體建立，FTS 列數 1,521，與 `items` 一致；IG FTS 213 列，亦與 `items` 一致。
- media 語意聚合驗證零違規：Threads `TEXT_ONLY` 647 則全為 `media_count=0`，非 `TEXT_ONLY` 874 則全為 `media_count>=1`；IG 213 則 `media_count` 最小值 1、`<1` 為 0 則。
- `retry_count` 仍僅 IG 有，符合 D5 平台專屬定案；兩庫均無 SQLite `FOREIGN KEY` 約束，符合規格的欄位慣例。
- 本次只發現 1 項規格文字與 DB 不一致（IG `item_contents.on_screen_text` 預設值寫錯），以及 1 項低嚴重度的跨庫索引命名不一致（slug UNIQUE 索引名稱不同，功能等價且各自規格有記載）。未發現規格明列應用欄位缺失，也未發現型別、NOT NULL、PK、UNIQUE 的實質矛盾。

### 1.2 數量總覽

| 項目 | IG | Threads | 說明 |
|---|---:|---:|---|
| 應用表 | 8 | 8 | 統一 7 表規格實際為 8 張一般表 |
| 應用表欄位 | 77 | 79 | Threads 冷表多 `raw_text`、`root_text` |
| 系統表（不含 `sqlite_sequence`） | 2 | 2 | `__drizzle_migrations`、`hatch_refresh_status` |
| FTS 虛擬表＋影子表 | 6 | 6 | 兩庫均已落盤 |
| `sqlite_sequence` | 1 表／2 欄 | 1 表／2 欄 | AUTOINCREMENT 內部表 |
| 物理表總數 | 17 | 17 | 8＋2＋6＋1 |
| 物理欄位總數 | 100 | 102 | 含系統表、FTS 與 `sqlite_sequence` |
| 明示索引（`origin='c'`） | 4 | 4 | slug UNIQUE＋items 三支索引 |
| SQLite FK 約束 | 0 | 0 | 與規格一致 |
| `items`／`item_contents` | 213／213 | 1,521／1,521 | 冷熱表筆數各自一致 |
| `external_push_state` | 0 | 1,521 | D9 狀態差異，規格已定案以 LEFT JOIN 兼容 |
| `items_fts` 列數 | 213 | 1,521 | 與各自 `items` 一致 |

### 1.3 差異計數

| 類別 | 數量 | 明細 |
|---|---:|---|
| 規格／DB 不一致 | 1 | N1：IG 規格把 `on_screen_text` 預設寫為 `''`，DB 實際為 `'[]'` |
| 應統一但不一致（真差異） | 1 | N2：slug UNIQUE 索引名稱 IG `categories_slug_unique`、Threads `categories_slug_idx`；功能等價 |
| 已定案／預期差異 | 不計錯誤 | 平台專屬欄位、media 與 collection precision 預設語意、分類本地 id、欄位物理順序、推送列起始狀態、來源列數 |

## 2. D1–D11 落盤驗證

| ID | 本次實查 | 判定 |
|---|---|---|
| D1 slug／id | 兩庫 `categories.slug TEXT NOT NULL DEFAULT ''`，各有 UNIQUE 索引；八大 slug 值正確；`id` 仍為 IG 1,2,3,7,8,4,5,6、Threads 1–8 | 已落盤；id 不重排為定案 |
| D2 `media_count` | 預設 IG `1`、Threads `0`；Threads TEXT_ONLY 647 則全 0、IMAGE 307／VIDEO 154 全 1、CAROUSEL 413 則為 2–20；IG `<1` 為 0、最小 1 | 語意已定案且資料零違規 |
| D3 `media_type` | 預設 IG `''`、Threads `'TEXT_ONLY'`，兩份規格均已明寫語意；IG 現有分布 CAROUSEL 15、IMAGE 3、VIDEO 195 | 已落盤／文件化 |
| D4 IG 索引 | IG 與 Threads 均有 category/status 索引及 `collected_sort_key DESC` 排序索引，名稱相同 | 已落盤 |
| D5 `retry_count` | IG `items.retry_count INTEGER NOT NULL DEFAULT 0`；Threads 無此欄 | 平台專屬定案 |
| D6 系統表 | 兩庫均有 `__drizzle_migrations`、`hatch_refresh_status`、`sqlite_sequence` 與 FTS 影子表，規格均已列明 | 已補齊 |
| D7 FTS 旗標文件 | 兩份規格均已列旗標 key 與清除語意；本次依範圍未讀 `app_settings` key/value，只驗證 FTS 表已落盤 | 文件已補；旗標值未重讀 |
| D8 預設／索引文件 | Threads 已明寫 media 預設與排序 DESC；兩庫冷表、游標表型別與預設已補入規格 | 已補齊，惟另發現 N1 |
| D9 推送列 | IG `external_push_state=0`、Threads `1,521`；規格均明定 LEFT JOIN＋COALESCE | 狀態維持；程式查詢不在 DB-only 範圍 |
| D10 Threads FTS | `items_fts`＋`config/content/data/docsize/idx` 五影子表存在，FTS 1,521 列 | 已落盤 |
| D11 物理順序 | 兩庫 `items` 與 `item_contents` 順序仍不同；規格明定不重建、明列欄位名 | 維持定案 |

縮圖狀態聚合：IG `done=30`、`pending=183`；Threads `missing=120`、`pending=1,401`、`done=0`。與 v2.1／v3.1 規格記載一致。

## 3. 逐表對帳

### 3.1 IG v2.1 規格 vs IG DB

| 資料表 | DB 欄位／筆數 | 對帳結果 |
|---|---:|---|
| `categories` | 5／8 | 一致。`id/name/color/sort_order/slug` 型別、NOT NULL、預設、PK、`name` UNIQUE、`categories_slug_unique` UNIQUE 均符合 6.1／7.2 |
| `items` | 38／213 | 一致。7.3 欄位全數存在，含 6 個 IG 專屬欄位、9 個縮圖欄位、`media_count`、`search_text`；型別、NOT NULL、預設、PK、`media_id` UNIQUE 與三支 items 索引均一致 |
| `item_contents` | 12／213 | 欄位全數存在；僅 N1：規格 7.4 把 `on_screen_text` 歸入預設 `''`，DB 實際為 `TEXT NOT NULL DEFAULT '[]'`。其餘型別、NOT NULL、預設、PK 一致 |
| `tags` | 3／428 | 一致。`id/name/origin`、PK、`name` UNIQUE、`origin DEFAULT 'ai'` |
| `item_tags` | 2／638 | 一致。兩欄 NOT NULL、複合 PK `(item_id,tag_id)` |
| `external_push_state` | 5／0 | 一致。7.10 五欄、PK、可空水位、預設均符合；0 列為 D9 已文件化狀態 |
| `sync_cursors` | 10／2 | 一致。7.6 十欄型別、NOT NULL、預設、PK 均符合；雙來源兩列 |
| `app_settings` | 2／5 | 表結構一致：`key TEXT PK`、`value TEXT NOT NULL DEFAULT ''`。依範圍未讀 key/value，不驗證 key 集合 |
| `items_fts`＋影子表 | 6 表／FTS 213 列 | 一致。DDL 為 `fts5(search_text, tokenize='trigram')`，五影子表齊全 |
| 系統表 | 3 表（含 `sqlite_sequence`） | 一致，規格已列明 |

IG `items` 物理順序仍為縮圖欄位與 `media_count` 在表尾；規格呈現順序不同，屬 D11 資訊項。

### 3.2 Threads v3.1 規格 vs Threads DB

| 資料表 | DB 欄位／筆數 | 對帳結果 |
|---|---:|---|
| `categories` | 5／8 | 一致。五欄型別、NOT NULL、預設、PK、`name` UNIQUE、`categories_slug_idx` UNIQUE 均符合 6.1／7.2 |
| `items` | 38／1,521 | 一致。7.2 欄位群＋7.3 新增欄位全數存在，含 6 個 Threads 專屬欄位與 9 個縮圖欄位；型別、NOT NULL、預設、PK、`media_id` UNIQUE 與三支索引均一致 |
| `item_contents` | 14／1,521 | 一致。`raw_text/root_text` 加 12 個對齊欄位，型別、NOT NULL、預設、PK 均符合 7.4；`on_screen_text DEFAULT '[]'` |
| `tags` | 3／170 | 一致。`id/name/origin`、PK、`name` UNIQUE、`origin DEFAULT 'ai'` |
| `item_tags` | 2／3,495 | 一致。兩欄 NOT NULL、複合 PK |
| `external_push_state` | 5／1,521 | 一致。7.6 五欄與預建列狀態符合 |
| `sync_cursors` | 10／1 | 一致。7.7 十欄型別、NOT NULL、預設、PK 均符合；單來源一列 |
| `app_settings` | 2／4 | 表結構一致。依範圍未讀 key/value，不驗證 key 集合或旗標值 |
| `items_fts`＋影子表 | 6 表／FTS 1,521 列 | 一致。虛擬表與五影子表已落盤，DDL 為 trigram |
| 系統表 | 3 表（含 `sqlite_sequence`） | 一致，規格已列明 |

Threads `items` 物理順序把型態、收藏順序與縮圖欄位排在分類欄位之前；`item_contents` 把 `saved_collections` 排在 `extracted_urls/entities` 之前。均屬 D11 資訊項。

## 4. 兩庫互相比對

### 4.1 同名表

| 資料表 | IG | Threads | 結論 |
|---|---:|---:|---|
| `categories` | 5 欄 | 5 欄 | 欄位定義與順序完全相同；僅 slug UNIQUE 索引名稱不同（N2） |
| `items` | 38 欄 | 38 欄 | 32 個同名共用欄位；29 個定義完全相同，3 個預設語意不同；各 6 個平台專屬欄位 |
| `item_contents` | 12 欄 | 14 欄 | 12 個同名欄位定義完全相同；Threads 多 `raw_text/root_text`；物理順序不同 |
| `tags` | 3 欄 | 3 欄 | 完全相同 |
| `item_tags` | 2 欄 | 2 欄 | 完全相同 |
| `external_push_state` | 5 欄 | 5 欄 | 定義完全相同；列數狀態不同 |
| `sync_cursors` | 10 欄 | 10 欄 | 定義完全相同；列數不同 |
| `app_settings` | 2 欄 | 2 欄 | 定義完全相同；列數 IG 5、Threads 4，key 未讀 |
| `items_fts`＋影子表 | 已建立 | 已建立 | DDL 與表集合相同；列數隨 items |
| 系統表 | 相同 | 相同 | 定義相同 |

### 4.2 `items` 差異

平台專屬欄位：

| 僅 IG | 僅 Threads | 判定 |
|---|---|---|
| `source_liked`、`source_saved`、`liked_month`、`saved_month`、`understanding_status`、`retry_count` | `author_id`、`like_count`、`repost_count`、`quote_count`、`thread_parts`、`thread_checked` | 預期差異；`retry_count` 已由 D5 定案 |

同名欄位預設不同：

| 欄位 | IG | Threads | 判定 |
|---|---|---|---|
| `collection_precision` | `'month_estimated'` | `'sequence_estimated'` | 平台精度語意，規格已明寫 |
| `media_type` | `''` | `'TEXT_ONLY'` | D3 已定案：IG 空值＝來源未提供，Threads 純文字 |
| `media_count` | `1` | `0` | D2 已定案：IG 恆有媒體，Threads 0＋TEXT_ONLY＝純文字 |

其餘 29 個同名共用欄位的型別、NOT NULL、預設與 PK 屬性完全相同。

### 4.3 `categories` 八列逐列比對

| sort_order | slug | name | color | IG id | Threads id |
|---:|---|---|---|---:|---:|
| 0 | `ai-agent-devtools` | AI／Agent／開發工具 | `#7c3aed` | 1 | 1 |
| 1 | `language-learning` | 語言學習 | `#0d9488` | 2 | 2 |
| 2 | `karina-aespa` | Karina／aespa | `#e11d48` | 3 | 3 |
| 3 | `fitness-sports` | 健身運動 | `#65a30d` | 7 | 4 |
| 4 | `hairstyle-fashion` | 髮型／造型 | `#c026d3` | 8 | 5 |
| 5 | `taipei-food-travel` | 台北活動／美食／旅遊 | `#d97706` | 4 | 6 |
| 6 | `finance-learning` | 金融與其他學習 | `#0284c7` | 5 | 7 |
| 7 | `life-entertainment` | 娛樂／生活／其他 | `#78716c` | 6 | 8 |

`slug/name/color/sort_order` 八列完全相同；sort_order 3–7 的本地 id 不同，已定案不重排，跨庫識別使用 slug。

### 4.4 索引與外鍵

| 項目 | IG | Threads | 判定 |
|---|---|---|---|
| slug UNIQUE | `categories_slug_unique(slug)` | `categories_slug_idx(slug)` | 功能相同、名稱不同（N2，低） |
| `items.media_id` | UNIQUE | UNIQUE | 相同 |
| 收藏排序 | `items_collected_sort_key_idx(collected_sort_key DESC)` | 同名同方向 | 已對齊 |
| 分類／狀態 | `items_category_id_idx`、`items_status_idx` | 同名 | 已對齊 |
| `categories.name`／`tags.name` | UNIQUE | UNIQUE | 相同 |
| `item_tags` | 複合 PK | 複合 PK | 相同 |
| FK 約束 | 無 | 無 | 相同且符合規格 |

## 5. 差異清單與建議

| ID | 差異 | 嚴重度 | 建議 |
|---|---|---|---|
| N1 | IG 規格 7.4 將 `item_contents.on_screen_text` 預設寫為 `''`；IG DB 與 Threads DB／規格均為 `'[]'` | 低 | 只修 IG 規格文字：把 `on_screen_text` 移到 JSON 陣列預設 `'[]'` 群組；不要改 DB |
| N2 | slug UNIQUE 索引名稱不同：IG `categories_slug_unique`、Threads `categories_slug_idx` | 低／資訊 | 功能等價且各自規格記載正確；若追求命名完全統一，未來 migration 再改名，不值得單獨重建索引 |
| D9 狀態 | `external_push_state` IG 0 列、Threads 1,521 列 | 資訊 | 維持定案；推送查詢必須 LEFT JOIN＋COALESCE，程式層另行驗證 |
| D11 順序 | `items`、`item_contents` 物理順序不同 | 資訊 | 維持定案；共用查詢明列欄位名 |
| 平台預設 | `collection_precision/media_type/media_count` 預設不同 | 資訊 | 已由 D2／D3 與精度語意定案；推送層依規格解讀 |

## 6. 與上一輪對帳的變化

| 上一輪 | 本次結果 |
|---|---|
| D1 無 slug、id 對映風險 | slug 與 UNIQUE 已落盤；id 維持不重排 |
| D2／D3 media 預設未定案、Threads 文件未明寫 | 語意與預設已寫入兩份規格，聚合驗證零違規 |
| D4 IG 缺索引、排序名稱／方向不同 | IG 三支索引已與 Threads 同名同方向 |
| D5 `retry_count` 歸屬未定 | 定案 IG 專屬，DB 維持僅 IG 有 |
| D6／D7／D8 文件落差 | 系統表、旗標 key、冷表／游標表預設與索引方向已補；新發現 N1 一處預設文字錯誤 |
| D9 推送列狀態 | 維持 IG 0、Threads 1,521；規格已明定 LEFT JOIN 防漏推 |
| D10 Threads FTS 未建立 | 虛擬表與五影子表已落盤，1,521 列 |
| D11 欄位順序 | 維持不重建，規格明定明列欄位名 |
| 應用欄位 IG 76／Threads 78、物理表 17／11 | slug 各加 1 欄，Threads FTS 落盤；現為應用欄位 77／79、物理表 17／17 |

## 7. 驗證範圍與未驗證事項

已驗證：所有物理表欄位名、順序、型別、NOT NULL、預設、PK；明示與 autoindex 組成；FK 清單；表筆數；categories 八列；media 與 thumbnail 聚合；FTS 表集合與列數；規格第 7 節明列欄位與定義。

未驗證：`app_settings` key/value（包含 FTS 旗標實際值）、`sync_cursors` 游標值、貼文內容欄位值、actions 程式行為、blob 圖檔本體、規格第 7 節以外行為。這些不在本次唯讀 schema 對帳範圍。

## 8. 附件

- [ig-schema.sql](ig-schema.sql)：IG 完整 DDL。
- [threads-schema.sql](threads-schema.sql)：Threads 完整 DDL。

## 附錄 A：IG 應用表逐欄清單

### `categories`（5 欄、8 列）

- `id` INTEGER NULL DEFAULT — PK#1
- `name` TEXT NOT NULL DEFAULT —
- `color` TEXT NOT NULL DEFAULT `'#78716c'`
- `sort_order` INTEGER NOT NULL DEFAULT `0`
- `slug` TEXT NOT NULL DEFAULT `''`

### `items`（38 欄、213 列）

- `id` INTEGER NULL DEFAULT — PK#1
- `media_id` TEXT NOT NULL DEFAULT —
- `author_username` TEXT NOT NULL DEFAULT `''`
- `author_name` TEXT NOT NULL DEFAULT `''`
- `url` TEXT NOT NULL DEFAULT `''`
- `post_type` TEXT NOT NULL DEFAULT `''`
- `media_type` TEXT NOT NULL DEFAULT `''`
- `post_created_at` TEXT NOT NULL DEFAULT `''`
- `source_liked` INTEGER NOT NULL DEFAULT `0`
- `source_saved` INTEGER NOT NULL DEFAULT `0`
- `liked_month` TEXT NULL DEFAULT —
- `saved_month` TEXT NULL DEFAULT —
- `collected_sort_key` TEXT NOT NULL DEFAULT `''`
- `collection_precision` TEXT NOT NULL DEFAULT `'month_estimated'`
- `category_id` INTEGER NULL DEFAULT —
- `category_custom` INTEGER NOT NULL DEFAULT `0`
- `summary` TEXT NOT NULL DEFAULT `''`
- `status` TEXT NOT NULL DEFAULT `'inbox'`
- `is_read` INTEGER NOT NULL DEFAULT `0`
- `is_starred` INTEGER NOT NULL DEFAULT `0`
- `note` TEXT NOT NULL DEFAULT `''`
- `understanding_status` TEXT NOT NULL DEFAULT `'pending'`
- `ai_status` TEXT NOT NULL DEFAULT `'pending'`
- `retry_count` INTEGER NOT NULL DEFAULT `0`
- `last_reviewed_at` INTEGER NULL DEFAULT —
- `search_text` TEXT NOT NULL DEFAULT `''`
- `imported_at` INTEGER NOT NULL DEFAULT —
- `updated_at` INTEGER NOT NULL DEFAULT —
- `thumbnail_status` TEXT NOT NULL DEFAULT `'pending'`
- `thumbnail_blob_key` TEXT NULL DEFAULT —
- `thumbnail_width` INTEGER NULL DEFAULT —
- `thumbnail_height` INTEGER NULL DEFAULT —
- `thumbnail_bytes` INTEGER NULL DEFAULT —
- `thumbnail_content_type` TEXT NOT NULL DEFAULT `''`
- `thumbnail_is_representative_only` INTEGER NOT NULL DEFAULT `0`
- `thumbnail_attempts` INTEGER NOT NULL DEFAULT `0`
- `thumbnail_fetched_at` INTEGER NULL DEFAULT —
- `media_count` INTEGER NOT NULL DEFAULT `1`

### `item_contents`（12 欄、213 列）

- `item_id` INTEGER NULL DEFAULT — PK#1
- `caption` TEXT NOT NULL DEFAULT `''`
- `hashtags` TEXT NOT NULL DEFAULT `'[]'`
- `mentions` TEXT NOT NULL DEFAULT `'[]'`
- `location_name` TEXT NOT NULL DEFAULT `''`
- `media_summary` TEXT NOT NULL DEFAULT `''`
- `transcript` TEXT NOT NULL DEFAULT `''`
- `transcript_truncated` INTEGER NOT NULL DEFAULT `0`
- `on_screen_text` TEXT NOT NULL DEFAULT `'[]'`
- `extracted_urls` TEXT NOT NULL DEFAULT `'[]'`
- `extracted_entities` TEXT NOT NULL DEFAULT `'[]'`
- `saved_collections` TEXT NOT NULL DEFAULT `'[]'`

### `tags`（3 欄、428 列）

- `id` INTEGER NULL DEFAULT — PK#1
- `name` TEXT NOT NULL DEFAULT —
- `origin` TEXT NOT NULL DEFAULT `'ai'`

### `item_tags`（2 欄、638 列）

- `item_id` INTEGER NOT NULL DEFAULT — PK#1
- `tag_id` INTEGER NOT NULL DEFAULT — PK#2

### `external_push_state`（5 欄、0 列）

- `item_id` INTEGER NULL DEFAULT — PK#1
- `pushed_item_updated_at` INTEGER NULL DEFAULT —
- `thumbnail_pushed_at` INTEGER NULL DEFAULT —
- `push_attempts` INTEGER NOT NULL DEFAULT `0`
- `last_push_error` TEXT NOT NULL DEFAULT `''`

### `sync_cursors`（10 欄、2 列）

- `source_key` TEXT NULL DEFAULT — PK#1
- `current_month` TEXT NULL DEFAULT —
- `next_cursor` TEXT NULL DEFAULT —
- `month_seq` INTEGER NOT NULL DEFAULT `0`
- `backfill_status` TEXT NOT NULL DEFAULT `'idle'`
- `backfill_done` INTEGER NOT NULL DEFAULT `0`
- `target_count` INTEGER NULL DEFAULT —
- `last_latest_sync_at` INTEGER NULL DEFAULT —
- `last_error` TEXT NOT NULL DEFAULT `''`
- `updated_at` INTEGER NOT NULL DEFAULT —

### `app_settings`（2 欄、5 列）

- `key` TEXT NULL DEFAULT — PK#1
- `value` TEXT NOT NULL DEFAULT `''`

## 附錄 B：Threads 應用表逐欄清單

### `categories`（5 欄、8 列）

- `id` INTEGER NULL DEFAULT — PK#1
- `name` TEXT NOT NULL DEFAULT —
- `color` TEXT NOT NULL DEFAULT `'#78716c'`
- `sort_order` INTEGER NOT NULL DEFAULT `0`
- `slug` TEXT NOT NULL DEFAULT `''`

### `items`（38 欄、1521 列）

- `id` INTEGER NULL DEFAULT — PK#1
- `media_id` TEXT NOT NULL DEFAULT —
- `author_username` TEXT NOT NULL DEFAULT `''`
- `author_name` TEXT NOT NULL DEFAULT `''`
- `author_id` TEXT NOT NULL DEFAULT `''`
- `url` TEXT NOT NULL DEFAULT `''`
- `post_type` TEXT NOT NULL DEFAULT `''`
- `media_type` TEXT NOT NULL DEFAULT `'TEXT_ONLY'`
- `media_count` INTEGER NOT NULL DEFAULT `0`
- `post_created_at` TEXT NOT NULL DEFAULT `''`
- `collected_sort_key` TEXT NOT NULL DEFAULT `''`
- `collection_precision` TEXT NOT NULL DEFAULT `'sequence_estimated'`
- `thumbnail_status` TEXT NOT NULL DEFAULT `'pending'`
- `thumbnail_blob_key` TEXT NULL DEFAULT —
- `thumbnail_width` INTEGER NULL DEFAULT —
- `thumbnail_height` INTEGER NULL DEFAULT —
- `thumbnail_bytes` INTEGER NULL DEFAULT —
- `thumbnail_content_type` TEXT NOT NULL DEFAULT `''`
- `thumbnail_is_representative_only` INTEGER NOT NULL DEFAULT `0`
- `thumbnail_attempts` INTEGER NOT NULL DEFAULT `0`
- `thumbnail_fetched_at` INTEGER NULL DEFAULT —
- `category_id` INTEGER NULL DEFAULT —
- `category_custom` INTEGER NOT NULL DEFAULT `0`
- `summary` TEXT NOT NULL DEFAULT `''`
- `status` TEXT NOT NULL DEFAULT `'inbox'`
- `is_read` INTEGER NOT NULL DEFAULT `0`
- `is_starred` INTEGER NOT NULL DEFAULT `0`
- `note` TEXT NOT NULL DEFAULT `''`
- `ai_status` TEXT NOT NULL DEFAULT `'pending'`
- `last_reviewed_at` INTEGER NULL DEFAULT —
- `like_count` INTEGER NOT NULL DEFAULT `0`
- `repost_count` INTEGER NOT NULL DEFAULT `0`
- `quote_count` INTEGER NOT NULL DEFAULT `0`
- `thread_parts` INTEGER NOT NULL DEFAULT `1`
- `thread_checked` INTEGER NOT NULL DEFAULT `0`
- `search_text` TEXT NOT NULL DEFAULT `''`
- `imported_at` INTEGER NOT NULL DEFAULT —
- `updated_at` INTEGER NOT NULL DEFAULT —

### `item_contents`（14 欄、1521 列）

- `item_id` INTEGER NULL DEFAULT — PK#1
- `raw_text` TEXT NOT NULL DEFAULT `''`
- `root_text` TEXT NOT NULL DEFAULT `''`
- `caption` TEXT NOT NULL DEFAULT `''`
- `hashtags` TEXT NOT NULL DEFAULT `'[]'`
- `mentions` TEXT NOT NULL DEFAULT `'[]'`
- `location_name` TEXT NOT NULL DEFAULT `''`
- `media_summary` TEXT NOT NULL DEFAULT `''`
- `transcript` TEXT NOT NULL DEFAULT `''`
- `transcript_truncated` INTEGER NOT NULL DEFAULT `0`
- `on_screen_text` TEXT NOT NULL DEFAULT `'[]'`
- `saved_collections` TEXT NOT NULL DEFAULT `'[]'`
- `extracted_urls` TEXT NOT NULL DEFAULT `'[]'`
- `extracted_entities` TEXT NOT NULL DEFAULT `'[]'`

### `tags`（3 欄、170 列）

- `id` INTEGER NULL DEFAULT — PK#1
- `name` TEXT NOT NULL DEFAULT —
- `origin` TEXT NOT NULL DEFAULT `'ai'`

### `item_tags`（2 欄、3495 列）

- `item_id` INTEGER NOT NULL DEFAULT — PK#1
- `tag_id` INTEGER NOT NULL DEFAULT — PK#2

### `external_push_state`（5 欄、1521 列）

- `item_id` INTEGER NULL DEFAULT — PK#1
- `pushed_item_updated_at` INTEGER NULL DEFAULT —
- `thumbnail_pushed_at` INTEGER NULL DEFAULT —
- `push_attempts` INTEGER NOT NULL DEFAULT `0`
- `last_push_error` TEXT NOT NULL DEFAULT `''`

### `sync_cursors`（10 欄、1 列）

- `source_key` TEXT NULL DEFAULT — PK#1
- `current_month` TEXT NULL DEFAULT —
- `next_cursor` TEXT NULL DEFAULT —
- `month_seq` INTEGER NOT NULL DEFAULT `0`
- `backfill_status` TEXT NOT NULL DEFAULT `'idle'`
- `backfill_done` INTEGER NOT NULL DEFAULT `0`
- `target_count` INTEGER NULL DEFAULT —
- `last_latest_sync_at` INTEGER NULL DEFAULT —
- `last_error` TEXT NOT NULL DEFAULT `''`
- `updated_at` INTEGER NOT NULL DEFAULT —

### `app_settings`（2 欄、4 列）

- `key` TEXT NULL DEFAULT — PK#1
- `value` TEXT NOT NULL DEFAULT `''`
