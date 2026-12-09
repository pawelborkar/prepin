/**
 * POST /api/accountability/pacts/leave
 * Leaves a Study Pact and cleans up the pact row if no members remain.
 */
import { buildAccountabilitySummary } from '../../../_lib/accountability.js';
import { enforceRateLimit, isPlainObject, readJsonBodyWithLimit } from '../../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../../_lib/session.js';
import { captureServerEvent } from '../../../_lib/posthog.js';

const MAX_BODY_BYTES = 2048;

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `acc:${userId}:leave_pact`);
	if (limited) return limited;

	const parsed = await readJsonBodyWithLimit(request, MAX_BODY_BYTES);
	if (parsed.error) return parsed.error;
	const body = parsed.data;
	if (!isPlainObject(body) || typeof body.pactId !== 'string' || !body.pactId.trim()) {
		return jsonResponse({ error: 'Valid pactId is required.' }, 400);
	}

	const pactId = body.pactId.trim();
	await env.DB.prepare('DELETE FROM study_pact_members WHERE pact_id = ? AND user_id = ?')
		.bind(pactId, userId)
		.run();

	const remaining = await env.DB.prepare(
		'SELECT COUNT(*) AS cnt FROM study_pact_members WHERE pact_id = ?'
	)
		.bind(pactId)
		.first();

	if (Number(remaining?.cnt ?? 0) === 0) {
		await env.DB.prepare('DELETE FROM study_pacts WHERE id = ?').bind(pactId).run();
	}

	const summary = await buildAccountabilitySummary(env.DB, userId, auth.userRow);
	await captureServerEvent(context, {
		distinctId: userId,
		event: 'api_pact_left',
		properties: {
			pact_id: pactId,
			pact_deleted: Number(remaining?.cnt ?? 0) === 0,
			pacts_count: summary.pacts.length
		}
	});
	return jsonResponse(summary);
}
