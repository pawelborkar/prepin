/**
 * Shared helpers for opt-in peer accountability, anonymized cohort percentiles,
 * and cooperative Study Pacts in Cloudflare D1.
 */

export const MIN_COHORT_SIZE = 5;
export const MAX_PACT_MEMBERS = 4;
export const MAX_PACTS_PER_USER = 3;

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** @param {Date} [now] */
export function getIsoWeekKeyUtc(now = new Date()) {
	const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
	const dayNum = d.getUTCDay() || 7;
	d.setUTCDate(d.getUTCDate() + 4 - dayNum);
	const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
	const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
	return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * @param {unknown} raw
 * @param {string} fallback
 */
export function sanitizeDisplayAlias(raw, fallback = 'Learner') {
	const cleaned = String(raw ?? '')
		.replace(/[\r\n\t\0<>]/g, '')
		.trim()
		.slice(0, 24);
	if (cleaned.length >= 2) return cleaned;
	const fb = String(fallback || 'Learner')
		.replace(/[\r\n\t\0<>]/g, '')
		.trim()
		.slice(0, 24);
	return fb.length >= 2 ? fb : 'Learner';
}

/**
 * @param {unknown} raw
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 */
export function clampInt(raw, min, max, fallback) {
	const n = Number(raw);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, Math.round(n)));
}

export function generateInviteCode() {
	const bytes = new Uint8Array(8);
	crypto.getRandomValues(bytes);
	let out = '';
	for (let i = 0; i < bytes.length; i++) {
		out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
	}
	return out;
}

/**
 * Mid-rank percentile in [0, 100] over cohort values.
 * @param {number[]} values
 * @param {number} target
 */
export function computePercentile(values, target) {
	if (!values.length) return 50;
	let below = 0;
	let equal = 0;
	for (const v of values) {
		if (v < target) below += 1;
		else if (v === target) equal += 1;
	}
	return Math.round(((below + 0.5 * equal) / values.length) * 100);
}

/**
 * Rolls a pact's week forward if currentWeekKey > pact.week_key.
 * If all members met their goal_days in the previous week, increments pact_streak.
 * @param {any} db
 * @param {any} pactRow
 * @param {any[]} memberRows
 * @param {string} currentWeekKey
 * @param {number} now
 */
export async function rolloverPactWeekIfNeeded(db, pactRow, memberRows, currentWeekKey, now) {
	if (!pactRow || pactRow.week_key === currentWeekKey) {
		return { weekKey: pactRow?.week_key ?? currentWeekKey, pactStreak: Number(pactRow?.pact_streak ?? 0) };
	}

	const allMet =
		memberRows.length > 0 &&
		memberRows.every((m) => Number(m.weekly_days_hit ?? 0) >= Number(m.goal_days ?? 5));
	const nextStreak = allMet ? Number(pactRow.pact_streak ?? 0) + 1 : 0;

	await db.batch([
		db
			.prepare('UPDATE study_pacts SET week_key = ?, pact_streak = ?, updated_at = ? WHERE id = ?')
			.bind(currentWeekKey, nextStreak, now, pactRow.id),
		db
			.prepare('UPDATE study_pact_members SET week_key = ?, weekly_days_hit = 0 WHERE pact_id = ?')
			.bind(currentWeekKey, pactRow.id)
	]);

	for (const m of memberRows) {
		m.week_key = currentWeekKey;
		m.weekly_days_hit = 0;
	}

	return { weekKey: currentWeekKey, pactStreak: nextStreak };
}

/**
 * Builds the full AccountabilitySummary payload for an authenticated user.
 * @param {any} db
 * @param {string} userId
 * @param {any} userRow
 */
export async function buildAccountabilitySummary(db, userId, userRow) {
	const currentWeekKey = getIsoWeekKeyUtc();
	const now = Date.now();

	const profileRow = await db
		.prepare(
			'SELECT opted_in, display_alias, weekly_goal_days, daily_review_target, consistency_7d, retention_30d, calibration_score, pact_streak FROM accountability_profiles WHERE user_id = ?'
		)
		.bind(userId)
		.first();

	const profile = profileRow
		? {
				optedIn: Number(profileRow.opted_in) === 1,
				displayAlias: String(profileRow.display_alias || userRow?.login || 'Learner'),
				weeklyGoalDays: Number(profileRow.weekly_goal_days ?? 5),
				dailyReviewTarget: Number(profileRow.daily_review_target ?? 10),
				consistency7d: Number(profileRow.consistency_7d ?? 0),
				retention30d: Number(profileRow.retention_30d ?? 100),
				calibrationScore: Number(profileRow.calibration_score ?? 0),
				pactStreak: Number(profileRow.pact_streak ?? 0)
			}
		: {
				optedIn: false,
				displayAlias: sanitizeDisplayAlias(userRow?.login, 'Learner'),
				weeklyGoalDays: 5,
				dailyReviewTarget: 10,
				consistency7d: 0,
				retention30d: 100,
				calibrationScore: 0,
				pactStreak: 0
			};

	const cohortRes = await db
		.prepare(
			'SELECT consistency_7d, retention_30d, calibration_score FROM accountability_profiles WHERE opted_in = 1'
		)
		.all();
	const cohortRows = cohortRes?.results ?? [];
	const cohortSize = cohortRows.length;

	let percentiles = null;
	if (cohortSize >= MIN_COHORT_SIZE && profile.optedIn) {
		percentiles = {
			consistencyPct: computePercentile(
				cohortRows.map((/** @type {any} */ r) => Number(r.consistency_7d ?? 0)),
				profile.consistency7d
			),
			retentionPct: computePercentile(
				cohortRows.map((/** @type {any} */ r) => Number(r.retention_30d ?? 0)),
				profile.retention30d
			),
			calibrationPct: computePercentile(
				cohortRows.map((/** @type {any} */ r) => Number(r.calibration_score ?? 0)),
				profile.calibrationScore
			)
		};
	}

	const pactRowsRes = await db
		.prepare(
			`SELECT p.id, p.invite_code, p.title, p.week_key, p.pact_streak
			 FROM study_pacts p
			 INNER JOIN study_pact_members m ON m.pact_id = p.id
			 WHERE m.user_id = ?
			 ORDER BY p.created_at DESC`
		)
		.bind(userId)
		.all();

	const pacts = [];
	for (const pactRow of pactRowsRes?.results ?? []) {
		const membersRes = await db
			.prepare(
				`SELECT m.user_id, m.week_key, m.weekly_days_hit, m.goal_days, m.calibration_score,
				        COALESCE(ap.display_alias, u.login, 'Learner') AS alias
				 FROM study_pact_members m
				 LEFT JOIN accountability_profiles ap ON ap.user_id = m.user_id
				 LEFT JOIN users u ON u.id = m.user_id
				 WHERE m.pact_id = ?
				 ORDER BY m.joined_at ASC`
			)
			.bind(pactRow.id)
			.all();

		const memberRows = membersRes?.results ?? [];
		const { weekKey, pactStreak } = await rolloverPactWeekIfNeeded(
			db,
			pactRow,
			memberRows,
			currentWeekKey,
			now
		);

		const members = memberRows.map((/** @type {any} */ m) => ({
			alias: String(m.alias || 'Learner'),
			weeklyDaysHit: Number(m.weekly_days_hit ?? 0),
			goalDays: Number(m.goal_days ?? 5),
			calibrationScore: Number(m.calibration_score ?? 0),
			isSelf: m.user_id === userId
		}));

		pacts.push({
			id: pactRow.id,
			inviteCode: pactRow.invite_code,
			title: pactRow.title,
			weekKey,
			pactStreak,
			members,
			allMembersMet:
				members.length > 0 && members.every((/** @type {any} */ m) => m.weeklyDaysHit >= m.goalDays)
		});
	}

	return {
		authenticated: true,
		profile,
		cohort: {
			cohortSize,
			minCohortSize: MIN_COHORT_SIZE,
			percentiles
		},
		pacts
	};
}
