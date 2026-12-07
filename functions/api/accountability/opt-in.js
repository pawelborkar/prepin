/**
 * POST /api/accountability/opt-in
 * Updates opt-in status, display alias, and syncs sanitized weekly/calibration metrics to D1
 * for anonymized cohort benchmarking and Study Pact check-ins.
 */
import {
	buildAccountabilitySummary,
	clampInt,
	getIsoWeekKeyUtc,
	rolloverPactWeekIfNeeded,
	sanitizeDisplayAlias
} from '../../_lib/accountability.js';
import { enforceRateLimit, isPlainObject, readJsonBodyWithLimit } from '../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';
import { captureServerEvent } from '../../_lib/posthog.js';

const MAX_BODY_BYTES = 8192;

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `acc:${userId}:optin`);
	if (limited) return limited;

	const parsed = await readJsonBodyWithLimit(request, MAX_BODY_BYTES);
	if (parsed.error) return parsed.error;
	const body = parsed.data;
	if (!isPlainObject(body)) {
		return jsonResponse({ error: 'Invalid accountability payload.' }, 400);
	}

	const optedIn = Boolean(body.optedIn) ? 1 : 0;
	const displayAlias = sanitizeDisplayAlias(body.displayAlias, auth.userRow?.login || 'Learner');
	const weeklyGoalDays = clampInt(body.weeklyGoalDays, 1, 7, 5);
	const dailyReviewTarget = clampInt(body.dailyReviewTarget, 1, 100, 10);
	const consistency7d = clampInt(body.consistency7d, 0, 7, 0);
	const retention30d = clampInt(body.retention30d, 0, 100, 100);
	const calibrationScore = clampInt(body.calibrationScore, 0, 100, 0);
	const weeklyDaysHit = clampInt(body.weeklyDaysHit, 0, 7, consistency7d);
	const now = Date.now();
	const currentWeekKey = getIsoWeekKeyUtc();

	await env.DB.prepare(
		`INSERT INTO accountability_profiles
		 (user_id, opted_in, display_alias, weekly_goal_days, daily_review_target, consistency_7d, retention_30d, calibration_score, pact_streak, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
		 ON CONFLICT(user_id) DO UPDATE SET
		   opted_in = excluded.opted_in,
		   display_alias = excluded.display_alias,
		   weekly_goal_days = excluded.weekly_goal_days,
		   daily_review_target = excluded.daily_review_target,
		   consistency_7d = excluded.consistency_7d,
		   retention_30d = excluded.retention_30d,
		   calibration_score = excluded.calibration_score,
		   updated_at = excluded.updated_at`
	)
		.bind(
			userId,
			optedIn,
			displayAlias,
			weeklyGoalDays,
			dailyReviewTarget,
			consistency7d,
			retention30d,
			calibrationScore,
			now
		)
		.run();

	// Rollover any joined pacts before updating this week's member check-in
	const userPacts = await env.DB.prepare(
		`SELECT p.id, p.week_key, p.pact_streak
		 FROM study_pacts p
		 INNER JOIN study_pact_members m ON m.pact_id = p.id
		 WHERE m.user_id = ?`
	)
		.bind(userId)
		.all();

	for (const pactRow of userPacts?.results ?? []) {
		if (pactRow.week_key !== currentWeekKey) {
			const membersRes = await env.DB.prepare(
				'SELECT user_id, weekly_days_hit, goal_days FROM study_pact_members WHERE pact_id = ?'
			)
				.bind(pactRow.id)
				.all();
			await rolloverPactWeekIfNeeded(
				env.DB,
				pactRow,
				membersRes?.results ?? [],
				currentWeekKey,
				now
			);
		}
	}

	await env.DB.prepare(
		`UPDATE study_pact_members
		 SET week_key = ?, weekly_days_hit = ?, goal_days = ?, calibration_score = ?, last_checkin_at = ?
		 WHERE user_id = ?`
	)
		.bind(currentWeekKey, weeklyDaysHit, weeklyGoalDays, calibrationScore, now, userId)
		.run();

	const summary = await buildAccountabilitySummary(env.DB, userId, auth.userRow);
	await captureServerEvent(context, {
		distinctId: userId,
		event: 'api_accountability_opt_in',
		properties: {
			opted_in: Boolean(optedIn),
			weekly_goal_days: weeklyGoalDays,
			daily_review_target: dailyReviewTarget,
			consistency_7d: consistency7d,
			retention_30d: retention30d,
			calibration_score: calibrationScore,
			pacts_count: summary.pacts.length
		}
	});
	return jsonResponse(summary);
}
