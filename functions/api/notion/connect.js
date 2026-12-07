/**
 * Starts the Notion OAuth 2.0 authorization flow for the authenticated user.
 * Accepts either a web session cookie or a single-use connect ticket (for Tauri).
 * Route: GET /api/notion/connect
 */
import { buildNotionAuthorizeUrl, getNotionConfig } from '../../_lib/notion.js';
import {
	buildNotionStateCookie,
	signNotionOAuthState,
	verifyNotionConnectTicket
} from '../../_lib/notionCrypto.js';
import {
	redirectNotionTauriDeepLink,
	redirectNotionWeb,
	resolveNotionOrigin
} from '../../_lib/notionOAuth.js';
import {
	getSessionSecret,
	jsonResponse,
	requireAuthenticatedUser,
	sanitizeReturnTo
} from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet({ request, env }) {
	const url = new URL(request.url);
	const origin = resolveNotionOrigin(request, env);
	const rawReturnTo = sanitizeReturnTo(url.searchParams.get('returnTo'));
	const platformParam = url.searchParams.get('platform') === 'tauri' ? 'tauri' : 'web';

	const cfg = getNotionConfig(env);
	const secret = getSessionSecret(env);
	if (!cfg.configured || !secret || !env.DB) {
		return jsonResponse({ error: 'Notion OAuth is not configured on this server.' }, 501);
	}

	let uid = '';
	let returnTo = rawReturnTo;
	/** @type {'web' | 'tauri'} */
	let platform = platformParam;

	const ticket = url.searchParams.get('ticket')?.trim();
	if (ticket) {
		const verified = await verifyNotionConnectTicket(ticket, secret);
		if (!verified) {
			return redirectNotionTauriDeepLink({
				notion_error: 'Notion connect link expired. Please try again.'
			});
		}

		// Single-use enforcement via used_auth_tickets
		const now = Date.now();
		await env.DB.prepare('DELETE FROM used_auth_tickets WHERE expires_at < ?').bind(now).run();
		const consumeRes = await env.DB.prepare(
			'INSERT OR IGNORE INTO used_auth_tickets (jti, expires_at) VALUES (?, ?)'
		)
			.bind(verified.jti, verified.exp)
			.run();
		if (Number(consumeRes?.meta?.changes ?? 0) !== 1) {
			return redirectNotionTauriDeepLink({
				notion_error: 'This Notion connect link has already been used.'
			});
		}

		const userRow = await env.DB.prepare('SELECT id FROM users WHERE id = ?')
			.bind(verified.uid)
			.first();
		if (!userRow) {
			return redirectNotionTauriDeepLink({
				notion_error: 'Prepin account not found. Please sign in again.'
			});
		}

		uid = verified.uid;
		returnTo = verified.returnTo;
		platform = verified.platform;
	} else {
		const auth = await requireAuthenticatedUser(request, env);
		if (auth.error) {
			return redirectNotionWeb(
				origin,
				returnTo,
				'notion_error',
				'Please sign in to Prepin before connecting Notion.'
			);
		}
		uid = auth.session.uid;
	}

	const state = crypto.randomUUID();
	const stateJwt = await signNotionOAuthState({ uid, state, returnTo, platform }, secret);
	const redirectUri = `${origin}/api/notion/callback`;
	const authorizeUrl = buildNotionAuthorizeUrl(cfg, redirectUri, state);

	return new Response(null, {
		status: 302,
		headers: {
			Location: authorizeUrl,
			'Set-Cookie': buildNotionStateCookie(stateJwt, request),
			'Cache-Control': 'no-store'
		}
	});
}
