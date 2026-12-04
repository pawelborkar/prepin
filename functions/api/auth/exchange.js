/**
 * Exchanges a short-lived Tauri deep-link auth ticket for an HttpOnly session cookie.
 * Called via `tauri-plugin-http` so Rust's cookie jar persists the session cookie directly.
 * Route: POST /api/auth/exchange
 */
import {
	buildSessionCookie,
	getSessionSecret,
	jsonResponse,
	providerFromUserId,
	signSessionToken,
	verifyTauriAuthTicket
} from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestPost({ request, env }) {
	const secret = getSessionSecret(env);
	if (!env.DB || !secret) {
		return jsonResponse(
			{ error: 'Server missing D1 database binding (DB) or session secret.' },
			500
		);
	}

	try {
		const payload = await request.json();
		const ticket = typeof payload?.ticket === 'string' ? payload.ticket.trim() : '';
		const verified = await verifyTauriAuthTicket(ticket, secret);
		if (!verified) {
			return jsonResponse({ error: 'Invalid or expired sign-in ticket. Please try again.' }, 401);
		}

		const row = await env.DB.prepare(
			'SELECT id, login, name, avatar_url, sync_seq FROM users WHERE id = ?'
		)
			.bind(verified.uid)
			.first();

		if (!row) {
			return jsonResponse({ error: 'User account not found.' }, 404);
		}

		const provider = providerFromUserId(row.id);
		const token = await signSessionToken(
			{
				uid: row.id,
				login: row.login,
				provider
			},
			secret
		);

		return jsonResponse(
			{
				user: {
					id: row.id,
					provider,
					login: row.login,
					name: row.name ?? undefined,
					avatar_url: row.avatar_url ?? ''
				},
				syncSeq: Number(row.sync_seq ?? 0)
			},
			200,
			{ 'Set-Cookie': buildSessionCookie(token, request) }
		);
	} catch (err) {
		return jsonResponse(
			{ error: err instanceof Error ? err.message : 'Ticket exchange failed.' },
			500
		);
	}
}
