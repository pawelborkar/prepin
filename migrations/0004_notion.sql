-- Notion OAuth connections & two-way note sync mappings

CREATE TABLE IF NOT EXISTS notion_connections (
	user_id TEXT PRIMARY KEY,
	workspace_id TEXT NOT NULL,
	workspace_name TEXT,
	workspace_icon TEXT,
	bot_id TEXT NOT NULL,
	access_token_enc TEXT NOT NULL,
	target_database_id TEXT,
	target_database_title TEXT,
	target_parent_page_id TEXT,
	target_title_prop TEXT,
	last_sync_at INTEGER,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_note_links (
	user_id TEXT NOT NULL,
	note_key TEXT NOT NULL,
	notion_page_id TEXT NOT NULL,
	notion_url TEXT,
	content_hash TEXT NOT NULL,
	notion_last_edited_at INTEGER NOT NULL DEFAULT 0,
	prepin_updated_at INTEGER NOT NULL DEFAULT 0,
	archived INTEGER NOT NULL DEFAULT 0,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, note_key)
);

CREATE INDEX IF NOT EXISTS idx_notion_links_page ON notion_note_links (user_id, notion_page_id);
