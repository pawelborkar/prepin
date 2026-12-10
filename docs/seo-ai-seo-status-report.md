# Prepin SEO & AI-SEO Status Report

**Date:** 2026-12-10  
**Repository:** `/Volumes/Kaizen/Products/prepin`  
**Canonical Target Domain:** `https://prepin.pawel.in` (migrating from `https://prepin.pages.dev`)

---

## 1. Executive Summary

Prepin has a strong static-first SvelteKit SEO architecture (591 deduplicated question routes, 11 category hubs, 28 indexable DSA pattern hubs, 14 data structure hubs, JSON-LD graphs, and dynamic `sitemap.xml`), **but its SEO and AI-SEO work is currently fragmented across three git branches, and production (`main`) does not yet have the main SEO/AI-SEO overhaul**:

| Surface / Capability | Active `HEAD` (`feature/007-update-d1-database-id`, `6b64b07`) | Production Branch (`main`, `2fff833`) | Unmerged Branch (`feature/008-gta-vice-gamification`, `4c6c6a7`) & `build/` on Disk |
|---|---|---|---|
| **Canonical `SITE_URL`** | `https://prepin.pages.dev` (stale) | `https://prepin.pawel.in` | `https://prepin.pawel.in` |
| **Trust / E-E-A-T Pages** | None (`/about`, `/privacy`, `/terms` missing) | `/privacy`, `/terms` (richer legal copy); no `/about` | `/about`, `/privacy`, `/terms` (linked in footer) |
| **Stub Question `noindex` Gating** | Disabled (all 591 indexed) | Disabled (all 591 indexed) | **Enabled** (`159` answered = `index,follow`; `432` stubs = `noindex,follow`) |
| **`sitemap.xml` URL Count** | ~647 URLs (includes 432 stubs) | ~649 URLs (includes 432 stubs + `/privacy`, `/terms`) | **216 URLs** (excludes 432 stubs, includes `/about`, omits `/privacy` & `/terms`) |
| **Question JSON-LD Schema** | `QAPage` (answered) / `LearningResource` (unanswered) | `QAPage` / `LearningResource` | `LearningResource` + `FAQPage` (answered) + `Person` author |
| **Title / Description Length Guards** | Unbounded question titles (`>60` chars on long titles) | Unbounded question titles | `formatQuestionTitle` (`<=60`) & `formatQuestionDescription` (`<=158`) |
| **`llms.txt` (AI Discovery)** | Missing | Missing | Present (`static/llms.txt`, **not linked from any HTML page**) |
| **`robots.txt` AI Search Bots** | `User-agent: *` only (`prepin.pages.dev`) | `User-agent: *` only (`prepin.pawel.in`) | Explicit `Googlebot`, `Bingbot`, `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `meta-webindexer` + `*` |
| **`404.html` `noindex` + `<title>`** | Missing | Missing (relies on Workers `not_found_handling: "404-page"`) | Added via `scripts/postbuild-seo.mjs` + `_headers` `X-Robots-Tag` |
| **Footer Boilerplate Scoping** | Duplicated on all 600+ routes | Duplicated on all 600+ routes | Scoped to hub pages only (hidden on `/questions/*`, `/about`, `/privacy`, `/terms`, `/dashboard`, `/notes`) |

> **Deployment note:** `just prod` in [`justfile`](file:///Volumes/Kaizen/Products/prepin/justfile#L31-L34) deploys from `main`. Because the three SEO/AI-SEO commits (`8432a10`, `0f1569d`, `4c6c6a7`) live only on `feature/008-gta-vice-gamification`, **live production on `main` is still missing `llms.txt`, `/about`, `noindex` gating on 432 stub pages, `LearningResource + FAQPage` JSON-LD, AI crawler rules, and `404.html` metadata**, even though the local `build/` directory was built from `feature/008`.

---

## 2. Dataset & Indexability Baseline

Measured directly from [`src/lib/data/interviewQuestions.json`](file:///Volumes/Kaizen/Products/prepin/src/lib/data/interviewQuestions.json) and [`src/lib/seo/catalog.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/catalog.ts):

- **Total modules:** 67
- **Total raw question items:** 773 (includes cross-listed DSA items across Blind 75, NeetCode 150, MeetAPro FG 300)
- **Deduplicated unique question routes (`/questions/[slug]`):** 591
  - **With model answer (`answer` populated):** **159 (26.9%)** — `indexable: true` on `feature/008`
  - **Without model answer (`answer` empty):** **432 (73.1%)** — `indexable: false` (`noindex,follow`) on `feature/008`
    - DSA problems (`slug` present, `answer` absent): **338** (0 have model answers)
    - Non-DSA coding/UI prompts without `answer`: **94** (across `javascript`, `react`, `machine`)
- **Taxonomy & Hub routes:**
  - Category routes: **11** (`/`, `/javascript`, `/react`, `/machine-coding`, `/blind-75`, `/neetcode-150`, `/dsa`, `/python`, `/postgresql-redis`, `/applied-ai`, `/system-design`)
  - Directory routes: **3** (`/questions`, `/patterns`, `/data-structures`)
  - Pattern hubs (`/patterns/[slug]`): **28** indexable (`>= 3` problems each; thinner tags are excluded from prerendering/sitemap and linked to single problems on `/patterns`)
  - Data structure hubs (`/data-structures/[slug]`): **14** indexable (all `>= 3` problems)
  - Utility app routes (`/dashboard`, `/notes`): **2** (`noindex,follow` via [`SeoHead.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/SeoHead.svelte))

---

## 3. Traditional & Technical SEO Status (`seo-audit`)

### 3.1 What Is Working Well

1. **Full Static Prerendering (HTML-First):**  
   [`src/routes/+layout.ts`](file:///Volumes/Kaizen/Products/prepin/src/routes/+layout.ts) sets `export const prerender = true` and `trailingSlash = 'never'` with `@sveltejs/adapter-static` ([`svelte.config.js`](file:///Volumes/Kaizen/Products/prepin/svelte.config.js)). Built HTML pages in `build/` contain real semantic landmarks (`<main>`, `<nav>`, `<article>`), a single `<h1>` per page, canonical `<link>`, Open Graph/Twitter tags, and `<script type="application/ld+json">` without requiring client-side JS execution.
2. **Canonical URLs & Trailing Slash Consistency:**  
   `buildCanonical()` in [`src/lib/seo/head.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/head.ts#L19-L23) enforces root `/` and strips trailing slashes on all subpaths.
3. **Internal Linking & Hub-and-Spoke Taxonomy:**  
   - Deduplicated question entries in [`src/lib/seo/catalog.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/catalog.ts#L349-L471) merge multi-list appearances (`Blind 75`, `NeetCode 150`, `MeetAPro FG 300`) onto one canonical `/questions/[slug]` URL and populate up to 6 related questions per page.
   - Pattern and data-structure hubs have a `>= 3` problem threshold (`indexable: sorted.length >= 3`) preventing thin tag pages.
4. **Private / App-Only Routes Protected:**  
   - `/dashboard` ([`DashboardView.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/DashboardView.svelte#L265-L271)) and `/notes` ([`NotesHubView.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/NotesHubView.svelte#L208-L214)) emit `noindex,follow`.
   - `/api/*` sends `X-Robots-Tag: noindex, nofollow` in [`static/_headers`](file:///Volumes/Kaizen/Products/prepin/static/_headers#L10-L13).
5. **Security & Caching Headers:**  
   [`static/_headers`](file:///Volumes/Kaizen/Products/prepin/static/_headers) sets `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, immutable caching for `/_app/immutable/*`, and `public, max-age=3600` for `/sitemap.xml` (and `/llms.txt` on `feature/008`).
6. **Unit Test Coverage:**  
   Running `bun run test:unit src/lib/seo/seo.test.ts` on the current checkout (`feature/007`) passes all **9 test files / 77 tests** (8 SEO tests in [`src/lib/seo/seo.test.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/seo.test.ts)); `feature/008` extends `seo.test.ts` to assert `prepin.pawel.in`, title/description length caps, `indexable` gating, and `LearningResource + FAQPage` JSON-LD.

### 3.2 Technical & On-Page SEO Issues Found

| # | Issue | Severity | Where Observed | Fix |
|---|---|---|---|---|
| 1 | **SEO overhaul unmerged from `feature/008` + merge conflict risk with `main`** | **High** | `feature/008` (`8432a10`, `0f1569d`, `4c6c6a7`) vs `main` (`198d472`, `2fff833`) | Reconcile `feature/008` onto `main`: keep `main`'s Workers [`wrangler.jsonc`](file:///Volumes/Kaizen/Products/prepin/wrangler.jsonc) and fuller `/privacy` & `/terms` pages (`198d472`), and land `feature/008`'s `/about`, `noindex` gating, JSON-LD refactor, `llms.txt`, `robots.txt`, `postbuild-seo.mjs`, and footer scoping. |
| 2 | **432 stub pages (`73.1%`) indexed on `main` (and unenriched everywhere)** | **High** | `main` [`sitemap.xml`](file:///Volumes/Kaizen/Products/prepin/src/routes/sitemap.xml/+server.ts) & [`questions/[slug]/+page.svelte`](file:///Volumes/Kaizen/Products/prepin/src/routes/questions/[slug]/+page.svelte) | Land `feature/008`'s `noindex,follow` + sitemap exclusion immediately so Google doesn't waste crawl budget or downgrade site quality on 432 answerless stubs. Longer-term, enrich high-priority DSA (Blind 75) and Machine Coding prompts with approach breakdowns / model solutions so they become indexable. |
| 3 | **Category hub pages collapse answers out of initial HTML** | **Medium** | [`RoadmapWorkbench.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/RoadmapWorkbench.svelte#L1225), `build/python.html` (`cr-q-answer: false`) | Category hubs render question titles, briefs, and real `<a href="/questions/...">` links in SSR HTML, while full answers render only inside `{#if isOpen}` on click. This is fine when `/questions/[slug]` is the canonical target for full Q&A, provided category hubs focus on curated intro + links. |
| 4 | **`/privacy` and `/terms` missing from `sitemap.xml` on `feature/008` (present on `main`)** | **Low** | `build/sitemap.xml` (216 URLs; includes `/about`, omits `/privacy` & `/terms`) | Keep `/about`, `/privacy`, and `/terms` consistently aligned between `main` and `feature/008` (either include `/privacy` & `/terms` at low priority `0.3` as `main` did, or intentionally omit). |
| 5 | **Shared generic OG image across all 600+ routes & obsolete `<meta name="keywords">`** | **Low** | [`SeoHead.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/SeoHead.svelte#L48-L70), [`og-interview-questions.png`](file:///Volumes/Kaizen/Products/prepin/static/assets/og/og-interview-questions.png) (325 KB) | `<meta name="keywords">` is ignored by Google and can be dropped. Optionally generate per-category OG cards or dynamic text OG cards for top tracks. |
| 6 | **Static `LAST_MODIFIED` constant (`2026-12-04` / `2026-12-10`) applied uniformly to all 216 sitemap URLs** | **Low** | [`src/lib/seo/catalog.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/catalog.ts#L8) | Update `LAST_MODIFIED` only on substantive content edits per Google's byline-date guidance, or track per-module/per-question modification dates as content expands. |
| 7 | **`FAQPage` JSON-LD on category hubs & question pages** | **Info** | [`src/lib/seo/head.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/head.ts#L129-L142) | Google restricted `FAQPage` rich results to government/health sites in 2023, so it won't yield Google FAQ rich snippets; however, it remains valid schema.org markup and still helps non-Google AI engines (e.g., Perplexity). |

---

## 4. AI-SEO & Agent Readiness Status (`ai-seo`)

Evaluated against `ai-seo` pillars (Structure, Authority, Presence, Machine-Readable Files, and Agent Readiness `find -> read -> act`):

### 4.1 Access & Crawler Policy (`AR-FIND-01`)

- **On `HEAD` (`feature/007`) and `main`:** `static/robots.txt` only defines `User-agent: *` (`Allow: /`, `Disallow: /api/`, `Disallow: /*.csv$`).
- **On `feature/008` / `build/robots.txt`:** Explicitly allows `Googlebot`, `Bingbot`, `OAI-SearchBot` (ChatGPT search), `PerplexityBot`, `Claude-SearchBot`, and `meta-webindexer` alongside `User-agent: * Allow: /`.
- **Gaps & Risks:**
  1. **Model training vs. search discovery is not explicitly decided/documented:** `User-agent: * Allow: /` currently permits training crawlers (`GPTBot`, `ClaudeBot`, `meta-externalagent`, `Google-Extended`) by default. If training opt-out is desired while keeping AI search citations, add explicit `Disallow: /` blocks for training tokens (`GPTBot`, `ClaudeBot`, `meta-externalagent`, `Google-Extended`) while keeping search discovery bots allowed.
  2. **Cloudflare WAF / Bot Fight Mode unverified:** Even with permissive `robots.txt`, Cloudflare security settings on `prepin.pawel.in` can challenge or 403 `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, or user-triggered fetchers (`ChatGPT-User`, `Claude-User`, `Perplexity-User`). **Not yet verified against live HTTP responses.**
  3. **Search engine index coverage unverified:** ChatGPT & Copilot depend on **Bing's index** (Bing Webmaster Tools + IndexNow), Claude uses **Brave Search** (`search.brave.com`), and Google AI Overviews/AI Mode depend on **Google Search Console**. None of these external indexes can be verified from the repository alone.

### 4.2 Discovery Files (`llms.txt` & Emerging Standards)

- **Present on `feature/008` (`build/llms.txt`):** A clean 30-line [`llms.txt`](file:///Volumes/Kaizen/Products/prepin/build/llms.txt) covering canonical URL (`https://prepin.pawel.in/`), `/about`, `/sitemap.xml`, all 8 non-DSA tracks with question counts, Blind 75 / NeetCode 150 / FG 300, `/patterns` (28), `/data-structures` (14), `/questions` (591), and trust pages. [`static/_headers`](file:///Volumes/Kaizen/Products/prepin/build/_headers#L27-L29) serves it with `Content-Type: text/plain; charset=utf-8`.
- **Critical Gap — `llms.txt` Is Orphaned:**  
  Searching the entire `build/` output shows **`0` links to `/llms.txt` in any HTML file** (not in the footer in `AppShell.svelte`, not on `/about`, and not as a `<link>` in `src/app.html`). Per the `ai-seo` agent-readiness reference, 86–100% of agent visits to `llms.txt` arrive via an explicit link on a crawled page rather than path guessing.
- **Missing / Unimplemented Discovery Surfaces:**
  - **`/llms-full.txt`** (single-file dump of the 159 answered Q&As + track summaries): not implemented.
  - **Per-page Markdown mirrors** (`Accept: text/markdown` content negotiation or `<link rel="alternate" type="text/markdown">`): not implemented.
  - **`/.well-known/ai-catalog.json`** and **`robots.txt` Content-Usage** headers: not implemented (optional/emerging).
  - **`llms.txt` note on stub pages:** `llms.txt` links to `/questions` ("591 unique interview questions"), while 432 of those `/questions/[slug]` pages are `noindex` stubs on `feature/008`. Adding a brief note or prioritizing the 159 answered Q&A tracks helps agents set expectations.

### 4.3 Parseability, Content Structure & E-E-A-T (`AR-READ-01`, `AR-READ-02`)

- **Initial HTML content (`AR-READ-01`):** Verified on `build/questions/asyncio-concurrency-and-the-gil.html` — full question brief, model explanation (`Global Interpreter Lock`, etc.), bulleted key points, follow-up question, module context, and related links are all rendered in the initial static HTML without JS.
- **HTTP status codes (`AR-READ-02`):** `wrangler.jsonc` on `main` uses `"not_found_handling": "404-page"` with Workers Static Assets, paired with `build/404.html` (`noindex,follow` on `feature/008`). Verify live `curl -I https://prepin.pawel.in/nonexistent` returns HTTP `404` rather than `200`.
- **Schema & Visible Fact Parity:** `feature/008` emits `LearningResource` + `FAQPage` (for answered items) + `BreadcrumbList` + `Person` author (`Pawel`, `/about`).
- **E-E-A-T & Citation-Worthiness Gaps:**
  1. **Minimal Author Credentials / Bio:** `/about` identifies "Pawel (`os.pawel.in`)" but lacks role/engineering background details or methodology specifics (how frequency scores or 80/20 selections were curated), and there is no `Organization` / `Person` rich `sameAs` graph beyond `os.pawel.in`.
  2. **No Visible Update Dates on Question Pages:** `datePublished` (`2026-11-25`) and `dateModified` (`2026-12-10`) exist in JSON-LD, but question pages do not show a visible "Last updated" date.
  3. **Limited External Citations / Benchmarks in Q&A Copy:** Pages link to official docs (`item.ref`, `BFE.dev`), which is good, but Q&A explanations rarely cite primary specs/RFCs/benchmarks inline with dates—one of the highest-impact drivers of AI citation in GEO studies.

---

## 5. Prioritized Action Plan

### P0 — Unblock & Ship Existing Work to Production (`main`)
1. **Merge & Reconcile `feature/008` SEO commits onto `main`:**
   - Port `8432a10`, `0f1569d`, and `4c6c6a7` cleanly onto `main` (without dropping `main`'s Workers [`wrangler.jsonc`](file:///Volumes/Kaizen/Products/prepin/wrangler.jsonc), PostHog instrumentation, or `src/routes/privacy/+page.svelte` / `src/routes/terms/+page.svelte` legal depth on `main`).
   - Ensure `/about`, `/privacy`, and `/terms` are all in `sitemap.xml` (or `/about` in sitemap and `/privacy`/`/terms` consistently handled) and all three are linked in `AppShell.svelte` footer.
   - Include `scripts/postbuild-seo.mjs` in `main`'s `package.json` `"build"` script.
2. **Deploy `main` and Verify Live Edge Behavior:**
   - Check HTTP status and headers on `https://prepin.pawel.in/`:
     - `/llms.txt` returns `200` with `text/plain; charset=utf-8`
     - `/robots.txt` returns `200` with `prepin.pawel.in/sitemap.xml`
     - `/sitemap.xml` returns `200` with 216–218 URLs
     - `/nonexistent-test-path` returns HTTP `404` with `<meta name="robots" content="noindex,follow" />` and `X-Robots-Tag: noindex, follow`

### P1 — High-Impact AI-SEO & Indexation Fixes
3. **De-orphan `/llms.txt`:**
   - Add an `llms.txt` link in `AppShell.svelte` footer (and optionally `<link rel="alternate" type="text/plain" title="LLM Context" href="/llms.txt" />` in `src/app.html` `<head>`), and mention it on `/about`.
4. **Verify Search Indexes & Bot Access:**
   - Submit `https://prepin.pawel.in/sitemap.xml` to **Google Search Console** and **Bing Webmaster Tools** (critical for ChatGPT & Copilot; optionally enable **IndexNow**).
   - Check `site:prepin.pawel.in` in **Brave Search** (`search.brave.com`) and submit URLs via `search.brave.com/submit-url` if missing (feeds Claude).
   - Test `curl -A "OAI-SearchBot"` / `PerplexityBot` / `Claude-SearchBot` against live `https://prepin.pawel.in/` to confirm Cloudflare WAF is not serving challenge pages (`403` / JS challenge).
5. **Decide & Document Training Bot Policy in `robots.txt`:**
   - Explicitly allow or disallow `GPTBot`, `ClaudeBot`, `meta-externalagent`, and `Google-Extended` in `static/robots.txt` rather than leaving training crawlers ambiguous under `User-agent: *`.

### P2 — Unlock the Remaining 73% of Pages & Strengthen Authority
6. **Enrich High-Intent Unanswered Pages (`432` stubs):**
   - Start with the **94 non-DSA JS/React/Machine Coding prompts** and **75 Blind 75 DSA problems**: add structured 40–60 word approach summaries, time/space complexity breakdowns, edge cases, and starter/reference patterns so they pass `indexable` gating and enter `sitemap.xml`.
7. **Generate `/llms-full.txt` at Build Time:**
   - Emit `build/llms-full.txt` (or `static/llms-full.txt` via a build script) compiling the 159 answered Q&As in clean Markdown so AI coding/research agents can ingest the core knowledge base in a single fetch.
8. **Strengthen E-E-A-T & Visible Freshness:**
   - Expand `src/routes/about/+page.svelte` (from `feature/008`) with concrete author credentials, curation methodology, and `Organization` / `Person` schema links.
   - Display a visible "Updated" date on `/questions/[slug]` matching `LAST_MODIFIED` (only bumped on substantive content edits).

### P3 — Longer-Term Monitoring & Enhancements
9. **Monitor AI Citations Monthly:**
   - Track 15–20 high-intent queries (e.g., *"javascript debounce polyfill interview question"*, *"react stale closure interview question"*, *"rag hybrid search reranking interview"*) across Google AI Overviews, ChatGPT, Perplexity, and Claude (3–5 runs per query to measure citation rate).
10. **Optional Polish:**
    - Drop `<meta name="keywords">` from `SeoHead.svelte`.
    - Add track-specific OG images or dynamic social cards.
    - Add `/.well-known/ai-catalog.json` if additional agent surfaces (`/llms-full.txt`, Markdown mirrors, or an API/MCP) are added.

---

## 6. Resolution Implemented on `feature/011-seo-ai-seo-hardening`

Branched cleanly from `main` (`2fff833`) per repository Git conventions and unified all fragmented SEO & AI-SEO work while fixing the remaining gaps:

- **Reconciled & Enhanced SEO Core:**
  - `LAST_MODIFIED` bumped to `2026-12-10`, `indexable: Boolean(rec.item.answer?.trim())` added to [`src/lib/seo/catalog.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/catalog.ts), `formatQuestionTitle` (`<=60` chars) & `formatQuestionDescription` (`<=158` chars) added in [`src/lib/seo/head.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/head.ts).
  - Upgraded question JSON-LD to `LearningResource` + `FAQPage` (for answered items) + `Organization` + `Person` author (`/about`) + `BreadcrumbList`; dropped obsolete `<meta name="keywords">` from [`SeoHead.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/SeoHead.svelte) and set description clamp to `160`.
  - Preserved `main`'s Workers [`wrangler.jsonc`](file:///Volumes/Kaizen/Products/prepin/wrangler.jsonc), PostHog instrumentation, and detailed [`src/routes/privacy/+page.svelte`](file:///Volumes/Kaizen/Products/prepin/src/routes/privacy/+page.svelte) & [`src/routes/terms/+page.svelte`](file:///Volumes/Kaizen/Products/prepin/src/routes/terms/+page.svelte) (updated to December 10, 2026), while adding [`src/routes/about/+page.svelte`](file:///Volumes/Kaizen/Products/prepin/src/routes/about/+page.svelte) with definition block, stats, `AboutPage` + `Organization` + `Person` schema, and links to discovery files.
- **Indexability, Freshness & Boilerplate Scoping:**
  - Enforced `noindex={!entry.indexable}` and visible `Curated by Pawel · Updated 2026-12-10` attribution on [`src/routes/questions/[slug]/+page.svelte`](file:///Volumes/Kaizen/Products/prepin/src/routes/questions/[slug]/+page.svelte).
  - Filtered [`src/routes/sitemap.xml/+server.ts`](file:///Volumes/Kaizen/Products/prepin/src/routes/sitemap.xml/+server.ts) to **218 indexable URLs** (including `/about`, `/privacy`, `/terms`, and excluding 432 answerless stubs).
  - Fixed [`src/lib/components/AppShell.svelte`](file:///Volumes/Kaizen/Products/prepin/src/lib/components/AppShell.svelte) `showTopicOverview` to check `page.url.pathname` (instead of `activePath`, which is `primaryCategory.path` on question pages), ensuring the repeated topic-overview block is genuinely hidden on `/questions/*`, `/about`, `/privacy`, `/terms`, `/dashboard`, and `/notes`.
- **AI-SEO & Agent Discovery:**
  - Added [`static/llms.txt`](file:///Volumes/Kaizen/Products/prepin/static/llms.txt), prerendered [`src/routes/llms-full.txt/+server.ts`](file:///Volumes/Kaizen/Products/prepin/src/routes/llms-full.txt/+server.ts) (`159` answered Q&As, ~147 KB), and [`static/.well-known/ai-catalog.json`](file:///Volumes/Kaizen/Products/prepin/static/.well-known/ai-catalog.json), all linked from [`src/app.html`](file:///Volumes/Kaizen/Products/prepin/src/app.html) `<head>` and the footer (`/llms.txt`) and `/about` so zero discovery files are orphaned.
  - Updated [`static/robots.txt`](file:///Volumes/Kaizen/Products/prepin/static/robots.txt) with explicit search-discovery (`Googlebot`, `Bingbot`, `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Perplexity-User`, `Claude-SearchBot`, `Claude-User`, `meta-webindexer`, `facebookexternalhit`) and model-training (`GPTBot`, `ClaudeBot`, `Google-Extended`, `meta-externalagent`) groups, each carrying `Disallow: /api/` and `Disallow: /*.csv$`.
  - Added [`scripts/postbuild-seo.mjs`](file:///Volumes/Kaizen/Products/prepin/scripts/postbuild-seo.mjs) + [`static/_headers`](file:///Volumes/Kaizen/Products/prepin/static/_headers) rules for `/llms.txt`, `/llms-full.txt`, `/.well-known/ai-catalog.json`, and `/404.html`.
- **Verified Checks:**
  - `bun run check`: 0 errors, 0 warnings.
  - `bun run test`: 12 test files / 95 tests passed (including 10 SEO tests in [`src/lib/seo/seo.test.ts`](file:///Volumes/Kaizen/Products/prepin/src/lib/seo/seo.test.ts)).
  - `bun run build`: built `build/` with verified `218`-URL `sitemap.xml`, `146.8 KB` `llms-full.txt`, `404.html` `noindex` metadata, and HTML checks.
- **Remaining External / Content Follow-ups (out of repo scope or future content sprints):**
  - Merge `feature/011-seo-ai-seo-hardening` into `main` and deploy, then verify live HTTP responses (`200` for `/llms.txt`, `/llms-full.txt`, `/.well-known/ai-catalog.json`, `404` for unknown paths), Cloudflare WAF crawler access, and indexation in Google Search Console, Bing Webmaster Tools, and Brave Search.
  - Enrich the 432 answerless prompts (starting with the 94 JS/React/Machine Coding prompts and Blind 75) to unlock additional indexable pages.
