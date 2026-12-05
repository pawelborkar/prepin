/**
 * Signs out by revoking active server-side session version in D1 and clearing the HttpOnly cookie.
 * Route: POST /api/auth/logout
 */
import {
	clearSessionCookie,
	getSessionSecret,
	jsonResponse,
	verifySessionToken
} from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestPost({ request, env }) {
	try {
		const secret = getSessionSecret(env);
		if (env?.DB && secret) {
			const session = await verifySessionToken(request.headers.get('Cookie'), secret);
			if (session) {
				await env.DB.prepare(
					'UPDATE users SET session_version = session_version + 1, updated_at = ? WHERE id = ?'
				)
					.bind(Date.now(), session.uid)
					.run();
			}
		}
	} catch {
		// Always clear cookie even if D1 revocation fails transiently
	}

	return jsonResponse({ ok: true }, 200, {
		'Set-Cookie': clearSessionCookie(request)
	});
}
