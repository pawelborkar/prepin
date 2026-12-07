/**
 * Lists shared Notion pages and databases accessible to the user's connection.
 * Route: GET /api/notion/targets
 */
import {
	getUserNotionConnection,
	NotionApiError,
	searchNotionTargets
} from '../../_lib/notion.js';
import { enforceRateLimit } from '../../_lib/security.js';
import { getSessionSecret, jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet({ request, env }) {
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const limited = await enforceRateLimit(env, 'RL_SYNC', `notion:${auth.session.uid}:targets`);
	if (limited) return limited;

	const secret = getSessionSecret(env);
	const loaded = await getUserNotionConnection(env.DB, auth.session.uid, secret);
	if (!loaded || !loaded.token) {
		return jsonResponse({ error: 'Notion is not connected yet.' }, 400);
	}

	try {
		const targets = await searchNotionTargets(loaded.token);
		return jsonResponse(targets);
	} catch (err) {
		if (err instanceof NotionApiError && err.status === 401) {
			return jsonResponse(
				{ error: 'Notion access was revoked. Please reconnect Notion.', code: 'notion_revoked' },
				401
			);
		}
		const msg = err instanceof Error ? err.message : 'Failed to load Notion pages and databases.';
		return jsonResponse({ error: msg }, 502);
	}
}
