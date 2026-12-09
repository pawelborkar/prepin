/**
 * POST /api/accountability/pacts
 * Creates a cooperative Study Pact (max 3 active pacts per user) with a random 8-char invite code.
 */
import {
	buildAccountabilitySummary,
	clampInt,
	generateInviteCode,
	getIsoWeekKeyUtc,
	MAX_PACTS_PER_USER,
	sanitizeDisplayAlias
} from '../../_lib/accountability.js';
import { enforceRateLimit, isPlainObject, readJsonBodyWithLimit } from '../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';
import { captureServerEvent } from '../../_lib/posthog.js';

const MAX_BODY_BYTES = 4096;

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `acc:${userId}:create_pact`);
	if (limited) return limited;

	const parsed = await readJsonBodyWithLimit(request, MAX_BODY_BYTES);
	if (parsed.error) return parsed.error;
	const body = parsed.data;
	if (!isPlainObject(body)) {
		return jsonResponse({ error: 'Invalid pact payload.' }, 400);
	}

	const rawTitle = String(body.title ?? '')
		.replace(/[\r\n\t\0<>]/g, '')
		.trim()
		.slice(0, 40);
	const title = rawTitle.length >= 2 ? rawTitle : 'Weekly Prep Pact';
	const weeklyGoalDays = clampInt(body.weeklyGoalDays, 1, 7, 5);
	const weeklyDaysHit = clampInt(body.weeklyDaysHit, 0, 7, 0);
	const calibrationScore = clampInt(body.calibrationScore, 0, 100, 0);

	const countRow = await env.DB.prepare(
		'SELECT COUNT(*) AS cnt FROM study_pact_members WHERE user_id = ?'
	)
		.bind(userId)
		.first();
	if (Number(countRow?.cnt ?? 0) >= MAX_PACTS_PER_USER) {
		return jsonResponse(
			{ error: `You can join at most ${MAX_PACTS_PER_USER} active Study Pacts.` },
			400
		);
	}

	const now = Date.now();
	const weekKey = getIsoWeekKeyUtc();
	const pactId = crypto.randomUUID();
	const inviteCode = generateInviteCode();
	const defaultAlias = sanitizeDisplayAlias(body.displayAlias, auth.userRow?.login || 'Learner');

	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO accountability_profiles
			 (user_id, opted_in, display_alias, weekly_goal_days, daily_review_target, consistency_7d, retention_30d, calibration_score, pact_streak, updated_at)
			 VALUES (?, 0, ?, ?, 10, ?, 100, ?, 0, ?)
			 ON CONFLICT(user_id) DO NOTHING`
		).bind(userId, defaultAlias, weeklyGoalDays, weeklyDaysHit, calibrationScore, now),
		env.DB.prepare(
			`INSERT INTO study_pacts (id, invite_code, title, week_key, pact_streak, created_by, created_at, updated_at)
			 VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
		).bind(pactId, inviteCode, title, weekKey, userId, now, now),
		env.DB.prepare(
			`INSERT INTO study_pact_members (pact_id, user_id, joined_at, week_key, weekly_days_hit, goal_days, calibration_score, last_checkin_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(pactId, userId, now, weekKey, weeklyDaysHit, weeklyGoalDays, calibrationScore, now)
	]);

	const summary = await buildAccountabilitySummary(env.DB, userId, auth.userRow);
	await captureServerEvent(context, {
		distinctId: userId,
		event: 'api_pact_created',
		properties: {
			pact_id: pactId,
			weekly_goal_days: weeklyGoalDays,
			pacts_count: summary.pacts.length
		}
	});
	return jsonResponse(summary, 201);
}
