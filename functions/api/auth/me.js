/**
 * Returns the currently signed-in user session + configured OAuth providers.
 * Route: GET /api/auth/me
 */
import {
	clearSessionCookie,
	getConfiguredProviders,
	getSessionSecret,
	jsonResponse,
	providerFromUserId,
	sanitizeAvatarUrl,
	verifySessionToken
} from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet({ request, env }) {
	const providers = getConfiguredProviders(env);
	const secret = getSessionSecret(env);
	if (!env.DB || !secret) {
		return jsonResponse({ authenticated: false, user: null, syncSeq: 0, providers });
	}

	const session = await verifySessionToken(request.headers.get('Cookie'), secret);
	if (!session) {
		return jsonResponse({ authenticated: false, user: null, syncSeq: 0, providers });
	}

	const row = await env.DB.prepare(
		'SELECT id, login, name, avatar_url, sync_seq, session_version FROM users WHERE id = ?'
	)
		.bind(session.uid)
		.first();

	if (!row || Number(row.session_version ?? 1) !== session.ver) {
		return jsonResponse(
			{ authenticated: false, user: null, syncSeq: 0, providers },
			200,
			{ 'Set-Cookie': clearSessionCookie(request) }
		);
	}

	return jsonResponse({
		authenticated: true,
		user: {
			id: row.id,
			provider: providerFromUserId(row.id),
			login: row.login,
			name: row.name ?? undefined,
			avatar_url: sanitizeAvatarUrl(row.avatar_url)
		},
		syncSeq: Number(row.sync_seq ?? 0),
		providers
	});
}
