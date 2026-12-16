# 📑 LikeStash 架構規格與上游基準文件索引 (Documentation Index)

本目錄分層收錄 **LikeStash (`likestash`)** 網站核心架構規格書，以及上游 **Meta Muse** 雙空間唯讀對帳基準文件（Single Source of Truth, SSOT）。

## 1. `architecture/` & `DEPLOYMENT.md` — 網站核心架構與雲端部署指南

- [`architecture/collection-website-architecture-spec.md`](architecture/collection-website-architecture-spec.md)  
  **跨平台個人知識收藏網站 (`LikeStash`) — 完整架構與資料庫設計規格 (`v1.2.1`)**：100% 相容 Meta Muse IG (`v2.1`)／Threads (`v3.1`) MVP 推送合約，並解耦預留一般網頁書籤、技術 Blog、X、YouTube 多網站擴充、`visibility` 公開展示／私密控制、內容原型驅動 UI 與三段式漸進豐富化設計。
- [`architecture/design.md`](architecture/design.md)  
  **設計語言與全頁互動規格書 (`Tactile Editorial Stationery Desk`)**：定義胡桃木書桌、巴川紙方眼手帳、六色莫蘭迪和紙便利貼、三種文具原型卡片（拍立得／目錄索引卡／牛皮紙打孔書籤）與活頁閱讀抽屜之完整 Design Tokens 與互動狀態矩陣。
- [`DEPLOYMENT.md`](DEPLOYMENT.md)  
  **完整雲端部署與本地設定指南**：對齊最新 GCP Cloud Run 介面選項（`Allow public access`、`Request-based` 計費、`Auto scaling`）、Neon 設定，以及透過自建 `likestash-runner` 專屬服務帳號消除首次部署的 IAM 順序死結。

## 2. `upstream/` — 上游 Meta Muse 基準規格與 SQLite DDL (Upstream Baselines & Schemas)

- [`upstream/ig-liked-space-design.md`](upstream/ig-liked-space-design.md)  
  **IG 按愛心／珍藏整理空間規格 (`v2.1`)**：統一 7 表＋FTS5 正規化架構、八大分類 `slug`、冷熱分離懶載入、代表縮圖補齊與外部推送佇列設計。
- [`upstream/threads-liked-space-spec.md`](upstream/threads-liked-space-spec.md)  
  **Threads 按愛心整理空間規格 (`v3.1`)**：無損正規化遷移、作者串文自動合併、純文字本地預篩補圖管線與外部推送 Actions 對齊規範。
- [`upstream/db-schema-crosscheck.md`](upstream/db-schema-crosscheck.md)  
  **IG／Threads SQLite Schema 唯讀對帳報告 (`D1–D11`)**：雙空間物理表、欄位型別、預設值、索引、FTS5 落盤與媒體語意查核結論。
- [`upstream/ig-schema.sql`](upstream/ig-schema.sql)  
  **IG 空間 SQLite 正式庫 DDL (`v2.1`)**：`sqlite_master` 唯讀匯出完整資料表、FTS5 虛擬表與索引定義。
- [`upstream/threads-schema.sql`](upstream/threads-schema.sql)  
  **Threads 空間 SQLite 正式庫 DDL (`v3.1`)**：`sqlite_master` 唯讀匯出完整資料表、FTS5 虛擬表與索引定義。
