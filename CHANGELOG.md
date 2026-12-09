# Changelog

All notable changes to Prepin are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) with [Conventional Commits](https://www.conventionalcommits.org/).

## [Unreleased]

### Changed
- **Cloudflare Workers migration** (`feature/010-migrate-pages-to-workers`):
  - Migrated [wrangler.jsonc](wrangler.jsonc) from Cloudflare Pages (`pages_build_output_dir`) to Cloudflare Workers with Static Assets (`main: "./.wrangler/pages-functions/index.js"`, `ASSETS` binding, `not_found_handling: "404-page"`, `run_worker_first` for `/api`, `/api/*`, `/ingest`, `/ingest/*`, `nodejs_compat`, `upload_source_maps`, and explicit `previews: {}`).
  - Added [static/.assetsignore](static/.assetsignore) to exclude `.DS_Store`, `.git`, and `node_modules` from static asset uploads.
  - Updated [package.json](package.json) (`build:worker`, `build:cf`, `cf:dev`, `deploy:cf`), [justfile](justfile), [README.md](README.md), and [.env.example](.env.example) for `wrangler dev` / `wrangler deploy`.
  - Enabled Workers `observability` with `redact_query_string: true`, full invocation logs, and 10% trace sampling.

### Fixed
- **Rate limiting & API hardening**:
  - Restored Wrangler `ratelimits` bindings (`RL_AUTH` at 15 req/60s, `RL_SYNC` at 60 req/60s) in [wrangler.jsonc](wrangler.jsonc).
  - Updated [functions/_middleware.js](functions/_middleware.js) to enforce `RL_AUTH` on `/api/accountability/pacts` and `/api/accountability/pacts/join`, `RL_SYNC` fallback across all other `/api/*` routes, and a `try/catch` error boundary returning structured JSON `500` responses with security headers.
  - Added/tightened per-user rate limits across [pacts.js](functions/api/accountability/pacts.js), [join.js](functions/api/accountability/pacts/join.js), [connect-intent.js](functions/api/notion/connect-intent.js), [disconnect.js](functions/api/notion/disconnect.js), [sync.js](functions/api/notion/sync.js), [target.js](functions/api/notion/target.js), and [targets.js](functions/api/notion/targets.js).
  - Upgraded `readJsonBodyWithLimit` in [functions/_lib/security.js](functions/_lib/security.js) to stream-read `request.body` and abort early above `maxBytes`, and added `X-Robots-Tag`, `Cross-Origin-Resource-Policy: same-origin`, and `Permissions-Policy` to `applyApiSecurityHeaders`.
  - Added `AbortSignal.timeout` guards to GitHub `/user` and Notion API fetches plus structured OAuth error logging in [functions/_lib/oauth.js](functions/_lib/oauth.js) and [functions/_lib/notion.js](functions/_lib/notion.js).

### Tests
- Added unit tests in [src/lib/security-hardening.test.ts](src/lib/security-hardening.test.ts) covering early-abort streaming body limits, middleware `RL_AUTH`/`RL_SYNC` enforcement, and unhandled error boundary headers.

---

## [1.0.0] - 2026-12-07

### Added
- **Two-way Notion Integration** (`#4`):
  - Added D1 schema migration (`0004_notion.sql`) for encrypted Notion workspace connections and note sync mappings.
  - Implemented AES-256-GCM at-rest token encryption, OAuth state/connect tickets, bidirectional Markdown ↔ Notion block conversion, and incremental sync engine (`functions/_lib/notion*.js`).
  - Added `/api/notion/*` endpoints (`connect-intent`, `connect`, `callback`, `status`, `targets`, `target`, `sync`, `disconnect`) with rate-limiting and JSON validation.
  - Integrated Notion connect flow, target page/database picker, and sync controls into the client UI (`notionStore`, `BackupSyncDialog`).
- **FSRS Modal Redesign, Notes Hub & UI Polish** (`#3`):
  - Redesigned FSRS review modal, sheet dialogs, and sidebar layout, plus added the `/notes` Notes Hub route and upgraded `NotesDrawer` / `NoteEditor`.
  - Added Amazon-style `StarRating` component, floating ClipBook-inspired capsule toolbar, hover `SectionInfoTip` popovers, and user avatar sync indicator.
  - Unified GitHub dark palette, `color-scheme`, chart tokens, and compact difficulty pills.
- **Pomodoro Focus Timer** (`feature/001-pomodoro-embed-timer`):
  - Added `focusSessions` Dexie schema, `pomodoro.in` embed protocol (`POMODORO_SET_CONFIG`), persistent `FocusTimerDock`, inline timer customizer, conflict modal, and live theme sync.
  - Wired focus triggers and time badges across study views, and updated SvelteKit/Tauri CSP `frame-src` for `pomodoro.in`.
- **Progress Dashboard, Gamification & Accountability** (`#1`):
  - Added `/dashboard` analytics view with Chart.js charts and goals store.
  - Added confidence calibration scoring, habit commitment store, repair quests, and backup merge support.
  - Added D1 schema and `/api/accountability/*` endpoints for opt-in cohort percentiles and cooperative Study Pacts.
- **Core App, Cloud Sync & Security Foundation** (`2026-12-04` – `2026-12-06`):
  - Initialized standalone Svelte 5 / SvelteKit (`@sveltejs/adapter-static`) + Tauri v2 (macOS & iOS) interview prep workbench with Dexie IndexedDB and `ts-fsrs` flashcards.
  - Added Cloudflare D1 delta sync (`/api/sync`), Google & GitHub OAuth (`oauth4webapi` + `jose` HS256 `HttpOnly` cookies), Tauri deep-link ticket exchange (`preppo://auth/callback`), and `ExportRestoreDialog`.
  - Added CSRF/Origin guards, bounded JSON parsing, markdown/export XSS sanitization, CSP headers, and daily automated D1 → R2 encrypted backups (`.github/workflows/backup-d1.yml`).

### Changed
- Updated `prepin-sync` D1 `database_id` in [wrangler.jsonc](wrangler.jsonc) (`6b64b07`) and added `just prod` deployment recipe (`ce4ecea`).
- Added repository Git conventions in [GEMINI.md](GEMINI.md) for numbered `feature/<nnn>-<short-description>` branches and Conventional Commits.

### Fixed
- Fixed heatmap tooltip clamping/scroll dismissal, difficulty badge wrapping/card overflow, `FocusTimerDock` render-time state mutation, and auth session JSON parsing guards.
