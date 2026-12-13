# Analytics Identity and Event Authority

Prepin keeps PostHog in `person_profiles: 'identified_only'` mode with cookieless `localStorage` persistence via the `/ingest` first-party proxy, creating Person Profiles only for OAuth-authenticated **Synced Accounts** while tracking unauthenticated local-first **Learners** and **SEO Visitors** under anonymous device IDs. In addition, every KPI designates a single authoritative event source: Client Events own UI intent and offline-capable **Study Actions**, whereas Server Events (`api_*`) own authoritative backend mutations, OAuth/sync reliability, and API latency.

## Considered Options

- **Option 1 (`person_profiles: 'always'` or synthetic local device `identify()`):** Rejected because Prepin serves large organic SEO traffic on public reference pages; identifying every anonymous visitor would inflate PostHog person-profile volume and pollute account traits with unlinked bounce traffic.
- **Option 2 (Unified single-side tracking):** Rejected because local-first study actions (FSRS reviews, notes, focus blocks) work offline and without sign-in, while OAuth, D1 sync, Notion, and Study Pact reliability/latency can only be measured authoritatively on Cloudflare Pages Functions.

## Consequences

- Multi-device retention and full `AnalyticsPersonTraits` sync apply only to **Synced Accounts**, while single-device **Learners** retain longitudinal funnel/retention continuity via `localStorage` `distinct_id`.
- Flows that emit both client UX events and server `api_*` events (OAuth, D1 sync, Notion, Study Pacts) must never be summed together in dashboards; each KPI in [analytics-kpis-and-posthog.md](../analytics-kpis-and-posthog.md) specifies its one canonical event.
