/**
 * Disconnects the user's Notion workspace and clears stored note link mappings.
 * Route: POST /api/notion/disconnect
 */
import { enforceRateLimit } from '../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestPost({ request, env }) {
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const limited = await enforceRateLimit(env, 'RL_AUTH', `notion:${auth.session.uid}:disconnect`);
	if (limited) return limited;

	await env.DB.batch([
		env.DB.prepare('DELETE FROM notion_note_links WHERE user_id = ?').bind(auth.session.uid),
		env.DB.prepare('DELETE FROM notion_connections WHERE user_id = ?').bind(auth.session.uid)
	]);

	return jsonResponse({ disconnected: true });
}
