# 📑 LikeStash 架構規格與上游基準文件索引 (Documentation Index)

本目錄分層收錄 **LikeStash (`likestash`)** 網站核心架構規格書，以及上游 **Meta Muse** 雙空間唯讀對帳基準文件（Single Source of Truth, SSOT）。

## 1. `architecture/` — 網站主架構規格 (Website Architecture Specifications)

- [`architecture/collection-website-architecture-spec.md`](architecture/collection-website-architecture-spec.md)  
  **IG & Threads 跨平台個人收藏網站 — 完整架構與資料庫設計規格 (`v1.1.0`)**：涵蓋 Next.js 15 + Google Cloud Run + Neon PostgreSQL + Google Cloud Storage (GCS) + Firebase Auth 技術選型、公開／私人版權分流矩陣、6 張 PostgreSQL 核心資料表 DDL、冪等 Upsert 規則、`sharp` 雙尺寸縮圖管線、Push API 合約與雲端部署檢核表。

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
