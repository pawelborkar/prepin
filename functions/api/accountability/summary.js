/**
 * GET /api/accountability/summary
 * Returns the authenticated user's opt-in profile, anonymized cohort percentiles (if cohort >= 5),
 * and active cooperative Study Pacts.
 */
import { buildAccountabilitySummary } from '../../_lib/accountability.js';
import { enforceRateLimit } from '../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet({ request, env }) {
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `acc:${userId}:get`);
	if (limited) return limited;

	const summary = await buildAccountabilitySummary(env.DB, userId, auth.userRow);
	return jsonResponse(summary);
}
