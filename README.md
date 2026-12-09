# Prepin (`prepin`)

Standalone SvelteKit + Tauri v2 (macOS & iOS) interview prep workbench extracted from `os.pawel.in` (`interview-questions.html`).

## Stack
- **Frontend:** Svelte 5, SvelteKit (`@sveltejs/adapter-static`), TypeScript, Dexie (`IndexedDB`), `ts-fsrs`
- **Backend / Cloud Sync:** Cloudflare Workers with Static Assets (`functions/` compiled via `wrangler pages functions build`), Cloudflare D1 (`migrations/0001_init.sql`), Google & GitHub OAuth (`oauth4webapi` + `jose` HttpOnly session cookies)
- **Desktop & Mobile (macOS / iOS):** Tauri v2 (`src-tauri/`), `tauri-plugin-http` (Rust `reqwest` + persistent cookie jar), `tauri-plugin-deep-link` (`preppo://auth/callback`), `tauri-plugin-opener`, `tauri-plugin-single-instance`

## Local Development

### Web + Cloudflare Workers (D1 & OAuth)
```bash
bun install
bun run check
bun run test
bun run cf:dev
```

Before deploying to Cloudflare Workers:
1. Create a D1 database (`wrangler d1 create prepin-sync`) and update `database_id` in `wrangler.jsonc`.
2. Apply migrations: `wrangler d1 migrations apply prepin-sync --remote`.
3. Configure OAuth secrets (`SESSION_SECRET`, `ALLOWED_ORIGINS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`) in `.dev.vars` locally or via `wrangler secret put`.
4. Point your Google/GitHub OAuth App callback URLs to `https://prepin.pawel.in/api/auth/google/callback` and `https://prepin.pawel.in/api/auth/github/callback`, and set your Google OAuth Consent Screen homepage (`https://prepin.pawel.in/`), Privacy Policy (`https://prepin.pawel.in/privacy`), and Terms (`https://prepin.pawel.in/terms`).

### Tauri Desktop (macOS) & Mobile (iOS)
Set `VITE_API_BASE_URL` in `.env` (see `.env.example`) to your Cloudflare Workers origin (or `http://127.0.0.1:8788` for local `cf:dev`):
```bash
bun run tauri dev
bun run tauri ios dev
```

### Tauri OAuth + Cookie Flow
1. Clicking **Google** or **GitHub** in Tauri opens `${VITE_API_BASE_URL}/api/auth/<provider>?platform=tauri` in the system browser (`tauri-plugin-opener`).
2. After OAuth callback verification, `functions/_lib/oauth.js` mints a 120s HMAC ticket and redirects to `preppo://auth/callback?ticket=...&provider=...`.
3. Tauri catches the deep link via `tauri-plugin-deep-link` and calls `POST ${VITE_API_BASE_URL}/api/auth/exchange` via `tauri-plugin-http`.
4. `tauri-plugin-http`'s persistent Rust cookie jar captures the `HttpOnly` session cookie and sends it automatically on `/api/auth/me` and `/api/sync`.
