/**
 * POST /api/accountability/pacts/join
 * Joins a cooperative Study Pact by 8-char invite code (capped at 4 members per pact).
 */
import {
	buildAccountabilitySummary,
	clampInt,
	getIsoWeekKeyUtc,
	MAX_PACT_MEMBERS,
	MAX_PACTS_PER_USER,
	sanitizeDisplayAlias
} from '../../../_lib/accountability.js';
import { enforceRateLimit, isPlainObject, readJsonBodyWithLimit } from '../../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../../_lib/session.js';
import { captureServerEvent } from '../../../_lib/posthog.js';

const MAX_BODY_BYTES = 4096;

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `acc:${userId}:join_pact`);
	if (limited) return limited;

	const parsed = await readJsonBodyWithLimit(request, MAX_BODY_BYTES);
	if (parsed.error) return parsed.error;
	const body = parsed.data;
	if (!isPlainObject(body)) {
		return jsonResponse({ error: 'Invalid join payload.' }, 400);
	}

	const inviteCode = String(body.inviteCode ?? '')
		.trim()
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, '');
	if (inviteCode.length < 6 || inviteCode.length > 16) {
		return jsonResponse({ error: 'Invalid Study Pact invite code.' }, 400);
	}

	const pactRow = await env.DB.prepare(
		'SELECT id, week_key FROM study_pacts WHERE invite_code = ?'
	)
		.bind(inviteCode)
		.first();
	if (!pactRow) {
		return jsonResponse({ error: 'Study Pact not found for that invite code.' }, 404);
	}

	const existing = await env.DB.prepare(
		'SELECT 1 AS ok FROM study_pact_members WHERE pact_id = ? AND user_id = ?'
	)
		.bind(pactRow.id, userId)
		.first();
	if (existing) {
		const summary = await buildAccountabilitySummary(env.DB, userId, auth.userRow);
		return jsonResponse(summary);
	}

	const [userCountRow, pactCountRow] = await env.DB.batch([
		env.DB.prepare('SELECT COUNT(*) AS cnt FROM study_pact_members WHERE user_id = ?').bind(userId),
		env.DB.prepare('SELECT COUNT(*) AS cnt FROM study_pact_members WHERE pact_id = ?').bind(pactRow.id)
	]);

	if (Number(userCountRow?.results?.[0]?.cnt ?? 0) >= MAX_PACTS_PER_USER) {
		return jsonResponse(
			{ error: `You can join at most ${MAX_PACTS_PER_USER} active Study Pacts.` },
			400
		);
	}
	if (Number(pactCountRow?.results?.[0]?.cnt ?? 0) >= MAX_PACT_MEMBERS) {
		return jsonResponse(
			{ error: `This Study Pact already has ${MAX_PACT_MEMBERS} members.` },
			409
		);
	}

	const now = Date.now();
	const weekKey = getIsoWeekKeyUtc();
	const weeklyGoalDays = clampInt(body.weeklyGoalDays, 1, 7, 5);
	const weeklyDaysHit = clampInt(body.weeklyDaysHit, 0, 7, 0);
	const calibrationScore = clampInt(body.calibrationScore, 0, 100, 0);
	const defaultAlias = sanitizeDisplayAlias(body.displayAlias, auth.userRow?.login || 'Learner');

	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO accountability_profiles
			 (user_id, opted_in, display_alias, weekly_goal_days, daily_review_target, consistency_7d, retention_30d, calibration_score, pact_streak, updated_at)
			 VALUES (?, 0, ?, ?, 10, ?, 100, ?, 0, ?)
			 ON CONFLICT(user_id) DO NOTHING`
		).bind(userId, defaultAlias, weeklyGoalDays, weeklyDaysHit, calibrationScore, now),
		env.DB.prepare(
			`INSERT INTO study_pact_members (pact_id, user_id, joined_at, week_key, weekly_days_hit, goal_days, calibration_score, last_checkin_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(pactRow.id, userId, now, weekKey, weeklyDaysHit, weeklyGoalDays, calibrationScore, now)
	]);

	const summary = await buildAccountabilitySummary(env.DB, userId, auth.userRow);
	await captureServerEvent(context, {
		distinctId: userId,
		event: 'api_pact_joined',
		properties: {
			pact_id: pactRow.id,
			pacts_count: summary.pacts.length
		}
	});
	return jsonResponse(summary);
}
