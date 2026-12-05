-- Opt-in peer accountability profiles, anonymized cohort stats, and cooperative study pacts

CREATE TABLE IF NOT EXISTS accountability_profiles (
	user_id TEXT PRIMARY KEY,
	opted_in INTEGER NOT NULL DEFAULT 0,
	display_alias TEXT NOT NULL,
	weekly_goal_days INTEGER NOT NULL DEFAULT 5,
	daily_review_target INTEGER NOT NULL DEFAULT 10,
	consistency_7d INTEGER NOT NULL DEFAULT 0,
	retention_30d INTEGER NOT NULL DEFAULT 100,
	calibration_score INTEGER NOT NULL DEFAULT 0,
	pact_streak INTEGER NOT NULL DEFAULT 0,
	updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_acc_profiles_opted_in ON accountability_profiles (opted_in, updated_at);

CREATE TABLE IF NOT EXISTS study_pacts (
	id TEXT PRIMARY KEY,
	invite_code TEXT NOT NULL UNIQUE,
	title TEXT NOT NULL,
	week_key TEXT NOT NULL,
	pact_streak INTEGER NOT NULL DEFAULT 0,
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS study_pact_members (
	pact_id TEXT NOT NULL,
	user_id TEXT NOT NULL,
	joined_at INTEGER NOT NULL,
	week_key TEXT NOT NULL,
	weekly_days_hit INTEGER NOT NULL DEFAULT 0,
	goal_days INTEGER NOT NULL DEFAULT 5,
	calibration_score INTEGER NOT NULL DEFAULT 0,
	last_checkin_at INTEGER NOT NULL,
	PRIMARY KEY (pact_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_pact_members_user ON study_pact_members (user_id);
