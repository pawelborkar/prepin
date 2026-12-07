/**
 * Exchanges a short-lived, single-use Tauri deep-link auth ticket for an HttpOnly session cookie.
 * Called via `tauri-plugin-http` so Rust's cookie jar persists the session cookie directly.
 * Route: POST /api/auth/exchange
 */
import {
	buildSessionCookie,
	getSessionSecret,
	jsonResponse,
	providerFromUserId,
	sanitizeAvatarUrl,
	signSessionToken,
	verifyTauriAuthTicket
} from '../../_lib/session.js';
import { readJsonBodyWithLimit } from '../../_lib/security.js';
import { captureServerEvent, captureServerException } from '../../_lib/posthog.js';

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const secret = getSessionSecret(env);
	if (!env.DB || !secret) {
		return jsonResponse(
			{ error: 'Server missing D1 database binding (DB) or session secret.' },
			500
		);
	}

	const parsed = await readJsonBodyWithLimit(request, 8_192);
	if (parsed.error) return parsed.error;

	try {
		const ticket = typeof parsed.data?.ticket === 'string' ? parsed.data.ticket.trim() : '';
		const verified = await verifyTauriAuthTicket(ticket, secret);
		if (!verified) {
			return jsonResponse({ error: 'Invalid or expired sign-in ticket. Please try again.' }, 401);
		}

		const insertRes = await env.DB.prepare(
			'INSERT OR IGNORE INTO used_auth_tickets (jti, expires_at) VALUES (?, ?)'
		)
			.bind(verified.jti, verified.exp)
			.run();
		if (!insertRes?.meta?.changes) {
			return jsonResponse({ error: 'Sign-in ticket already used. Please sign in again.' }, 401);
		}

		// Opportunistically prune expired ticket records
		if (Math.random() < 0.1) {
			await env.DB.prepare('DELETE FROM used_auth_tickets WHERE expires_at < ?')
				.bind(Date.now())
				.run()
				.catch(() => {});
		}

		const row = await env.DB.prepare(
			'SELECT id, login, name, avatar_url, sync_seq, session_version FROM users WHERE id = ?'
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
				provider,
				ver: Number(row.session_version ?? 1)
			},
			secret
		);

		await captureServerEvent(context, {
			distinctId: row.id,
			event: 'api_auth_tauri_exchange',
			properties: { provider, status: 'success' }
		});

		return jsonResponse(
			{
				user: {
					id: row.id,
					provider,
					login: row.login,
					name: row.name ?? undefined,
					avatar_url: sanitizeAvatarUrl(row.avatar_url)
				},
				syncSeq: Number(row.sync_seq ?? 0)
			},
			200,
			{ 'Set-Cookie': buildSessionCookie(token, request) }
		);
	} catch (err) {
		await captureServerException(context, err, { properties: { endpoint: '/api/auth/exchange' } });
		return jsonResponse({ error: 'Ticket exchange failed.' }, 500);
	}
}
