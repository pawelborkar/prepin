-- Server-side session revocation & single-use Tauri auth ticket tracking
ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS used_auth_tickets (
	jti TEXT PRIMARY KEY,
	expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_used_auth_tickets_expires ON used_auth_tickets (expires_at);
