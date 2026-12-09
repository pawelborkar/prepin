/**
 * Disconnects the user's Notion workspace and clears stored note link mappings.
 * Route: POST /api/notion/disconnect
 */
import { enforceRateLimit } from '../../_lib/security.js';
import { jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';
import { captureServerEvent } from '../../_lib/posthog.js';

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const limited = await enforceRateLimit(env, 'RL_AUTH', `notion:${auth.session.uid}:disconnect`);
	if (limited) return limited;

	await env.DB.batch([
		env.DB.prepare('DELETE FROM notion_note_links WHERE user_id = ?').bind(auth.session.uid),
		env.DB.prepare('DELETE FROM notion_connections WHERE user_id = ?').bind(auth.session.uid)
	]);

	await captureServerEvent(context, {
		distinctId: auth.session.uid,
		event: 'api_notion_disconnected',
		personProperties: { notion_connected: false, notion_has_target: false }
	});

	return jsonResponse({ disconnected: true });
}
