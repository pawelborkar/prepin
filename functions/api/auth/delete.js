/**
 * Permanently deletes the signed-in user's cloud account and all synced D1 records,
 * then clears the HttpOnly session cookie.
 * Route: POST /api/auth/delete
 */
import {
	clearSessionCookie,
	jsonResponse,
	requireAuthenticatedUser
} from '../../_lib/session.js';
import { isPlainObject, readJsonBodyWithLimit } from '../../_lib/security.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestPost({ request, env }) {
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const parsed = await readJsonBodyWithLimit(request, 1024);
	if (parsed.error) return parsed.error;
	if (!isPlainObject(parsed.data) || parsed.data.confirm !== true) {
		return jsonResponse({ error: 'Explicit account deletion confirmation is required.' }, 400);
	}

	const userId = auth.session.uid;

	try {
		await env.DB.batch([
			env.DB.prepare('DELETE FROM notes WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM cards WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM revlogs WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM kv WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM accountability_profiles WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM study_pact_members WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM notion_note_links WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM notion_connections WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
			env.DB.prepare(
				'DELETE FROM study_pacts WHERE id NOT IN (SELECT DISTINCT pact_id FROM study_pact_members)'
			)
		]);

		return jsonResponse(
			{ deleted: true },
			200,
			{ 'Set-Cookie': clearSessionCookie(request) }
		);
	} catch {
		return jsonResponse({ error: 'Failed to delete cloud account.' }, 500);
	}
}
