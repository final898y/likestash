-- IG SQLite schema export (read-only; spec v2.1 cross-check)
-- Source: ~/workspace/ts-spaces/ig-an-ai-xin-zheng-li/app.db
-- Exported from sqlite_master.sql via SQLite URI mode=ro on 2026-12-13 (Asia/Taipei).
-- Includes application/system tables, FTS5 virtual table and shadow tables, and explicit indexes.
-- PK/UNIQUE autoindexes have NULL sqlite_master.sql; their constraints are in CREATE TABLE.
-- Note: FTS shadow tables are created by the virtual table; this is a design export, not a replay script.

-- table: __drizzle_migrations
CREATE TABLE "__drizzle_migrations" (
			id SERIAL PRIMARY KEY,
			hash text NOT NULL,
			created_at numeric
		);

-- table: app_settings
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- table: categories
CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#78716c',
  sort_order INTEGER NOT NULL DEFAULT 0
, slug TEXT NOT NULL DEFAULT '');

-- table: external_push_state
CREATE TABLE external_push_state (
  item_id INTEGER PRIMARY KEY,
  pushed_item_updated_at INTEGER,
  thumbnail_pushed_at INTEGER,
  push_attempts INTEGER NOT NULL DEFAULT 0,
  last_push_error TEXT NOT NULL DEFAULT ''
);

-- table: hatch_refresh_status
CREATE TABLE hatch_refresh_status (
      key TEXT PRIMARY KEY NOT NULL, as_of TEXT, attempted_at TEXT, running_until TEXT, error TEXT, task_id TEXT);

-- table: item_contents
CREATE TABLE item_contents (
  item_id INTEGER PRIMARY KEY,
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '[]',
  mentions TEXT NOT NULL DEFAULT '[]',
  location_name TEXT NOT NULL DEFAULT '',
  media_summary TEXT NOT NULL DEFAULT '',
  transcript TEXT NOT NULL DEFAULT '',
  transcript_truncated INTEGER NOT NULL DEFAULT 0,
  on_screen_text TEXT NOT NULL DEFAULT '[]',
  extracted_urls TEXT NOT NULL DEFAULT '[]',
  extracted_entities TEXT NOT NULL DEFAULT '[]'
, saved_collections TEXT NOT NULL DEFAULT '[]');

-- table: item_tags
CREATE TABLE item_tags (
  item_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (item_id, tag_id)
);

-- table: items
CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  media_id TEXT NOT NULL UNIQUE,
  author_username TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  post_type TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT '',
  post_created_at TEXT NOT NULL DEFAULT '',
  source_liked INTEGER NOT NULL DEFAULT 0,
  source_saved INTEGER NOT NULL DEFAULT 0,
  liked_month TEXT,
  saved_month TEXT,
  collected_sort_key TEXT NOT NULL DEFAULT '',
  collection_precision TEXT NOT NULL DEFAULT 'month_estimated',
  category_id INTEGER,
  category_custom INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'inbox',
  is_read INTEGER NOT NULL DEFAULT 0,
  is_starred INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  understanding_status TEXT NOT NULL DEFAULT 'pending',
  ai_status TEXT NOT NULL DEFAULT 'pending',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_reviewed_at INTEGER,
  search_text TEXT NOT NULL DEFAULT '',
  imported_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, thumbnail_status TEXT NOT NULL DEFAULT 'pending', thumbnail_blob_key TEXT, thumbnail_width INTEGER, thumbnail_height INTEGER, thumbnail_bytes INTEGER, thumbnail_content_type TEXT NOT NULL DEFAULT '', thumbnail_is_representative_only INTEGER NOT NULL DEFAULT 0, thumbnail_attempts INTEGER NOT NULL DEFAULT 0, thumbnail_fetched_at INTEGER, media_count INTEGER NOT NULL DEFAULT 1);

-- table: items_fts
CREATE VIRTUAL TABLE items_fts USING fts5(search_text, tokenize='trigram');

-- table: items_fts_config
CREATE TABLE 'items_fts_config'(k PRIMARY KEY, v) WITHOUT ROWID;

-- table: items_fts_content
CREATE TABLE 'items_fts_content'(id INTEGER PRIMARY KEY, c0);

-- table: items_fts_data
CREATE TABLE 'items_fts_data'(id INTEGER PRIMARY KEY, block BLOB);

-- table: items_fts_docsize
CREATE TABLE 'items_fts_docsize'(id INTEGER PRIMARY KEY, sz BLOB);

-- table: items_fts_idx
CREATE TABLE 'items_fts_idx'(segid, term, pgno, PRIMARY KEY(segid, term)) WITHOUT ROWID;

-- table: sqlite_sequence
CREATE TABLE sqlite_sequence(name,seq);

-- table: sync_cursors
CREATE TABLE sync_cursors (
  source_key TEXT PRIMARY KEY,
  current_month TEXT,
  next_cursor TEXT,
  month_seq INTEGER NOT NULL DEFAULT 0,
  backfill_status TEXT NOT NULL DEFAULT 'idle',
  backfill_done INTEGER NOT NULL DEFAULT 0,
  target_count INTEGER,
  last_latest_sync_at INTEGER,
  last_error TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

-- table: tags
CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  origin TEXT NOT NULL DEFAULT 'ai'
);

-- index: categories_slug_unique
CREATE UNIQUE INDEX categories_slug_unique ON categories (slug);

-- index: items_category_id_idx
CREATE INDEX items_category_id_idx ON items (category_id);

-- index: items_collected_sort_key_idx
CREATE INDEX items_collected_sort_key_idx ON items (collected_sort_key DESC);

-- index: items_status_idx
CREATE INDEX items_status_idx ON items (status);
