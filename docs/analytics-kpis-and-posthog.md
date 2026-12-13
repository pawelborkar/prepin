# Prepin Analytics, KPIs & PostHog Specification

Canonical KPI tree, verified **Study Action** filters, event & person-trait contract, and PostHog dashboard blueprint for Prepin. Domain terms are defined in [GLOSSARY.md](../../GLOSSARY.md); identity and authority boundaries are recorded in [ADR 0001](./adr/0001-analytics-identity-and-event-authority.md).

---

## 1. North Star & Verified Study Action Filter

**North Star KPI — Weekly Active Learners (WAL)**  
Distinct `distinct_id` (merged automatically across devices for **Synced Accounts**) performing `>= 1` **Verified Study Action** in a rolling 7-day window.

A **Verified Study Action** is strictly one of the following four client events + property filters:

| Study Action | Canonical Event | Required Property Filter | Excluded Noise |
| :--- | :--- | :--- | :--- |
| Question Solved | `question_completion_toggled` | `completed = true` | Unchecking (`completed = false`) |
| FSRS Review | `srs_card_reviewed` | `suspect_speed = false` | Fast-clicks (`< 1.5s`, `suspect_speed = true`) |
| Substantive Note | `note_saved` | `deleted = false AND char_count >= 20` | Deletions (`deleted = true`), stubs `< 20` chars |
| Focus Block | `focus_session_completed` OR `focus_session_saved_early` | `mode = 'focus' AND duration_minutes >= 5` | Breaks (`shortBreak`/`longBreak`), `< 5` min aborts |

> **Rule:** Never count `page_context_viewed`, `$pageview`, `app_initialized`, filter resets, or tab switches toward WAL or DAL.

---

## 2. Acquisition & Activation Funnel

4-step conversion funnel from organic arrival to durable study habit:

1. **SEO / Landing Visit**: `$pageview` or `page_context_viewed` (broken down by `route_group` ∈ `question | pattern | data_structure | category | index`).
2. **First Study Action**: First occurrence of any **Verified Study Action** above.
3. **Activated Learner**: Performs `>= 1` **Verified Study Action** on **at least 2 distinct calendar days within 7 days** of first visit.
4. **Retained Learner (D7 / D30)**: Cohort retention from Step 2 (**First Study Action**) returning to perform any **Verified Study Action** on Day 7 (`[6, 8]`d) and Day 30 (`[27, 33]`d).

---

## 3. Six-Pillar KPI Catalog

Each KPI designates **one** canonical source (`Client` or `Server`) to prevent double-counting.

### Pillar 1 — Acquisition & SEO
- **Organic Landing Traffic**: Unique visitors & sessions by `route_group`, `category`, `track`, `$referring_domain` (`Client`: `page_context_viewed`).
- **SEO Visitor → First Study Action Conversion**: Funnel from `page_context_viewed` (`route_group` ∈ `question, pattern, data_structure, category`) to any **Verified Study Action** (`Client`).
- **Question Detail Engagement**: `question_external_link_clicked` rate per `question` page view (`Client`).

### Pillar 2 — Core Study & Retention
- **WAL (North Star)** & **DAL / WAL Stickiness**: Rolling 1d / 7d ratio of Learners performing **Verified Study Actions** (`Client`).
- **D7 & D30 Learner Retention**: Cohort return on **Verified Study Actions** (`Client`).
- **Study Depth per WAL**:
  - Verified FSRS reviews per Learner (`srs_card_reviewed` where `suspect_speed = false`).
  - Focus minutes per Learner (`sum(duration_minutes)` on `focus_session_completed` / `focus_session_saved_early` where `mode = 'focus'`).
  - Substantive notes saved per Learner (`note_saved` where `deleted = false AND char_count >= 20`).

### Pillar 3 — Habit, Calibration & Vice Gamification
- **Habit Contract Adoption**: Share of WAL with `habit_contract_saved` or `daily_review_floor` person trait set (`Client`).
- **Brier Calibration Quality & Suspect-Click Guardrail**: Average `brier_score` and `% suspect_speed = true` among `srs_card_reviewed` events where `confidence_predicted IS NOT NULL` (`Client`).
- **Repair Quest Completion**: Count & completion rate of `repair_quest_completed` (`Client`).
- **Vice Crew Engagement**:
  - HUD / Companion adoption (`vice_hud_toggled`, `vice_companion_toggled` with `enabled = true`).
  - Daily contract completion (`vice_daily_contract_completed` by `contract_id`).
  - Weekly Heist claim rate (`vice_heist_claimed` / WAL).

### Pillar 4 — Cloud Sync & Cross-Platform (Web vs Tauri)
- **Learner → Synced Account Conversion**: Funnel from **First Study Action** to `api_auth_oauth_completed` (`Server` canonical for completed sign-in).
- **Runtime Mix (Web vs Tauri)**: Breakdown of WAL and `app_initialized` by super property `runtime` (`web` vs `tauri`).
- **Tauri Desktop Auth Exchange Rate**: `api_auth_tauri_exchange` (`Server`).
- **Cloud Sync Volume**: `api_sync_completed` by `mode` (`merge` vs `replace`) (`Server`).

### Pillar 5 — Integrations & Study Pacts
- **Notion Connect Funnel**: `notion_connect_started` (`Client`) → `api_notion_connected` (`Server`) → `api_notion_target_selected` (`Server`) → `api_notion_sync_completed` (`Server`).
- **Study Pact Adoption**: `api_accountability_opt_in` (`Server`), `api_pact_created` (`Server`), `api_pact_joined` (`Server`), `api_pact_left` (`Server`).

### Pillar 6 — Reliability & Performance
- **Web Vitals (LCP, INP, CLS)**: PostHog `$web_vitals` by `route_group` (`Client`).
- **Client & Server Exception Rate**: `$exception` (`Client`) and `api_unhandled_error` (`Server`).
- **Focus Embed Failure Rate**: `focus_embed_status` (`status = 'load_failed'`) / `focus_timer_requested` (`Client`).
- **Auth / Sync / Notion Failure Rates**:
  - `oauth_callback_failed` (`Server`) & `auth_login_failed` (`Client` for Tauri/redirect UX errors).
  - `cloud_sync_failed` (`Client`, includes offline/network failures that never reach `api_sync_completed`).
  - `api_notion_connect_failed` (`Server`) & `notion_sync_failed` (`Client`).

---

## 4. Event & Property Contract

### Super Properties (registered on every Client event)
`app_name`, `app_version`, `runtime` (`web | tauri`), `theme_preference` (`light | dark | system | vice`), `resolved_theme` (`light | dark | vice`), `is_authenticated`, `auth_provider` (`google | github | null`), `notion_connected`, `enrolled_cards_count`, `notes_count`, `completed_questions_count`, `route_group`, `active_category`, `active_track`.

### Person Traits (`AnalyticsPersonTraits`, **Synced Accounts** only via `identifyUser` / `setPersonProperties`)
`auth_provider`, `runtime`, `theme_preference`, `enrolled_cards_count`, `due_cards_count`, `notes_count`, `completed_questions_count`, `focus_sessions_count`, `total_focus_minutes`, `notion_connected`, `notion_has_target`, `daily_review_floor`, `daily_solve_floor`, `weekly_active_days_target`, `strict_calibration_mode`, `shields_count`, `streak_days`.

### Client Events by Domain
- **App & Navigation**: `app_initialized`, `page_context_viewed`, `error_page_viewed`, `theme_changed`, `sidebar_toggled`, `analytics_opt_out_changed`.
- **Core Study**: `question_completion_toggled`, `progress_reset_confirmed`, `srs_card_enrolled`, `srs_card_removed`, `srs_starter_batch_enrolled`, `srs_pack_enrolled`, `srs_card_revealed`, `srs_card_reviewed`, `srs_card_buried`, `srs_cards_unburied`, `srs_card_suspended`, `srs_review_undone`, `srs_study_ahead_started`, `srs_study_ahead_exited`, `srs_deck_card_selected`, `srs_scratchpad_toggled`, `note_saved`, `note_editor_action`, `notes_hub_note_selected`, `notes_hub_new_note_created`, `notes_hub_exported`, `notes_drawer_opened`, `notes_drawer_switched`, `notes_drawer_new_note`, `inline_note_opened`.
- **Focus Timer**: `focus_timer_requested`, `focus_timer_started`, `focus_timer_paused`, `focus_distraction_logged`, `focus_session_discarded`, `focus_session_completed`, `focus_session_saved_early`, `focus_conflict_modal_shown`, `focus_conflict_resolved`, `focus_dock_opened`, `focus_dock_toggled`, `focus_customizer_changed`, `focus_embed_status`.
- **Workbench, Search & Dashboard**: `workbench_filters_changed`, `workbench_filters_reset`, `workbench_format_changed`, `module_toggled`, `module_enrolled_to_srs`, `question_details_toggled`, `question_answer_revealed`, `practice_next_clicked`, `concept_queue_answer_submitted`, `all_questions_filters_changed`, `all_questions_filters_reset`, `taxonomy_filters_changed`, `taxonomy_filters_reset`, `question_external_link_clicked`, `review_dialog_opened`, `review_dialog_closed`, `review_tab_switched`, `dashboard_goals_saved`, `dashboard_goals_reset`, `dashboard_chart_controls_changed`, `dashboard_section_tab_changed`, `heatmap_cell_inspected`, `sync_dialog_opened`, `export_dialog_opened`, `workspace_exported`, `workspace_imported`, `accountability_dialog_opened`, `accountability_tab_switched`.
- **Habit, Calibration & Vice Crew**: `habit_contract_saved`, `habit_shield_changed`, `repair_quest_completed`, `vice_hud_toggled`, `vice_companion_toggled`, `vice_settings_changed`, `vice_daily_contract_completed`, `vice_trophy_unlocked`, `vice_heist_claimed`.
- **Client Auth / Sync / Notion UX**: `auth_login_started`, `auth_login_completed`, `auth_login_failed`, `auth_signed_out`, `cloud_sync_completed`, `cloud_sync_failed`, `notion_connect_started`, `notion_connected`, `notion_connect_failed`, `notion_target_selected`, `notion_sync_completed`, `notion_sync_failed`, `notion_disconnected`, `cohort_opt_in_updated`, `study_pact_created`, `study_pact_joined`, `study_pact_join_failed`, `study_pact_left`, `study_pact_invite_copied`.

### Server Events (`functions/`, authoritative backend mutations)
`api_auth_oauth_completed`, `oauth_callback_failed`, `api_auth_tauri_exchange`, `api_auth_logout`, `api_sync_completed`, `api_notion_connected`, `api_notion_connect_failed`, `api_notion_target_selected`, `api_notion_sync_completed`, `api_notion_disconnected`, `api_accountability_opt_in`, `api_pact_created`, `api_pact_joined`, `api_pact_left`, `api_unhandled_error`.

---

## 5. PostHog Dashboard & Alerting Blueprint

Create **4 Dashboards** in PostHog (`us.posthog.com`):

### Dashboard 1 — Prepin Executive North Star & Retention
1. **Weekly Active Learners (WAL)** — *Trends* (Rolling 7-day unique users): Union of the 4 Verified Study Action filters above; breakdown by `runtime`.
2. **DAL / WAL Stickiness** — *Stickiness* or *Trends formula*: `DAL / WAL` on the 4 Verified Study Action filters.
3. **SEO Visitor → Activated Learner Funnel** — *Funnel* (7-day window):
   - Step 1: `page_context_viewed` (`route_group` ∈ `question, pattern, data_structure, category, index`)
   - Step 2: Any Verified Study Action
   - Step 3: **Activated Learner** (HogQL insight below for `>= 2` distinct study days within 7d of first seen)
4. **D7 & D30 Learner Retention** — *Retention*: Cohort entry = any Verified Study Action; Returning event = any Verified Study Action (daily/weekly intervals).

#### HogQL Snippet: Weekly Active Learners (WAL) & Activated Learners (2+ Days in 7d)
```sql
-- WAL by week (Verified Study Actions only)
SELECT
    dateTrunc('week', timestamp) AS week,
    count(DISTINCT person_id) AS wal
FROM events
WHERE timestamp >= now() - INTERVAL 12 WEEK
  AND (
    (event = 'question_completion_toggled' AND properties.completed = true)
    OR (event = 'srs_card_reviewed' AND properties.suspect_speed = false)
    OR (event = 'note_saved' AND properties.deleted = false AND toInt64OrZero(toString(properties.char_count)) >= 20)
    OR (event IN ('focus_session_completed', 'focus_session_saved_early')
        AND properties.mode = 'focus'
        AND toFloat64OrZero(toString(properties.duration_minutes)) >= 5)
  )
GROUP BY week
ORDER BY week DESC
```

### Dashboard 2 — Study Depth, Calibration & Vice Gamification
1. **Verified Study Mix** — *Trends* (Stacked bar): Question solves vs Verified SRS reviews vs Substantive notes vs Focus blocks (`>= 5m`).
2. **Calibration Integrity** — *Trends*: Avg `brier_score` + `% suspect_speed = true` on `srs_card_reviewed`.
3. **Habit & Repair Adoption** — *Trends*: `habit_contract_saved`, `repair_quest_completed`, `habit_shield_changed` (broken down by `kind`).
4. **Vice Crew Funnel & Milestones** — *Trends*: `vice_hud_toggled` (`enabled=true`), `vice_daily_contract_completed` (by `contract_id`), `vice_heist_claimed`, `vice_trophy_unlocked` (by `tier`).

### Dashboard 3 — Sync, Notion, Study Pacts & Cross-Platform
1. **Learner → Synced Account Conversion** — *Funnel*: First Verified Study Action → `api_auth_oauth_completed` (broken down by `provider` / `runtime`).
2. **D1 Sync Latency (p50 / p95)** — *Trends* (`api_sync_completed`, property `duration_ms`, broken down by `mode`).
3. **Notion End-to-End Funnel** — *Funnel*: `notion_connect_started` → `api_notion_connected` → `api_notion_target_selected` → `api_notion_sync_completed`.
4. **Study Pacts Activity** — *Trends*: `api_accountability_opt_in`, `api_pact_created`, `api_pact_joined`, `api_pact_left`.

### Dashboard 4 — Reliability, Errors & Web Vitals
1. **API & Client Error Volume** — *Trends*: `api_unhandled_error` (by `path` / `status`), `$exception`.
2. **Sync & Auth Failure Rates** — *Trends formula*: `cloud_sync_failed / (api_sync_completed + cloud_sync_failed)` and `oauth_callback_failed / (api_auth_oauth_completed + oauth_callback_failed)`.
3. **Focus Embed Load Reliability** — *Trends formula*: `focus_embed_status (status='load_failed') / focus_timer_requested`.
4. **Core Web Vitals** — *Web Analytics / Trends*: `$web_vitals` LCP, INP, CLS p75 by `route_group`.

### Recommended PostHog Alerts
- `api_unhandled_error` > 5 events in 15 min → Slack/Email alert.
- `oauth_callback_failed` > 3 events in 1 hour → Auth alert.
- `cloud_sync_failed` rate > 5% over 1 hour (min 10 sync attempts) → Sync alert.
- `focus_embed_status` (`status = 'load_failed'`) rate > 10% over 1 hour → Focus timer alert.
