/**
 * Handles the Notion OAuth 2.0 callback, exchanges code for access token,
 * and stores the encrypted workspace connection in D1.
 * Route: GET /api/notion/callback
 */
import {
	exchangeNotionOAuthCode,
	getNotionConfig,
	saveUserNotionConnection
} from '../../_lib/notion.js';
import { clearNotionStateCookie, verifyNotionOAuthState } from '../../_lib/notionCrypto.js';
import {
	redirectNotionTauriDeepLink,
	redirectNotionWeb,
	resolveNotionOrigin
} from '../../_lib/notionOAuth.js';
import { getSessionSecret, jsonResponse } from '../../_lib/session.js';
import { captureServerEvent, captureServerException } from '../../_lib/posthog.js';

/**
 * @param {'web' | 'tauri'} platform
 * @param {string} origin
 * @param {string} returnTo
 * @param {string} key
 * @param {string} value
 * @param {string[]} cookies
 */
function respondOutcome(platform, origin, returnTo, key, value, cookies) {
	if (platform === 'tauri') {
		return redirectNotionTauriDeepLink({ [key]: value }, cookies);
	}
	return redirectNotionWeb(origin, returnTo, key, value, cookies);
}

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestGet(context) {
	const { request, env } = context;
	const cfg = getNotionConfig(env);
	const secret = getSessionSecret(env);
	if (!cfg.configured || !secret || !env.DB) {
		return jsonResponse({ error: 'Notion OAuth is not configured on this server.' }, 501);
	}

	const url = new URL(request.url);
	const origin = resolveNotionOrigin(request, env);
	const clearCookie = clearNotionStateCookie(request);

	const oauthState = await verifyNotionOAuthState(request.headers.get('Cookie'), secret);
	if (!oauthState) {
		return redirectNotionWeb(
			origin,
			'/',
			'notion_error',
			'Notion authorization session expired. Please try connecting again.',
			[clearCookie]
		);
	}

	const errParam = url.searchParams.get('error');
	if (errParam) {
		const msg =
			errParam === 'access_denied'
				? 'Notion connection was cancelled.'
				: `Notion authorization failed (${errParam}).`;
		return respondOutcome(oauthState.platform, origin, oauthState.returnTo, 'notion_error', msg, [
			clearCookie
		]);
	}

	const code = url.searchParams.get('code')?.trim();
	const state = url.searchParams.get('state')?.trim();
	if (!code || !state || state !== oauthState.state) {
		return respondOutcome(
			oauthState.platform,
			origin,
			oauthState.returnTo,
			'notion_error',
			'Invalid Notion OAuth state. Please try connecting again.',
			[clearCookie]
		);
	}

	try {
		const redirectUri = `${origin}/api/notion/callback`;
		const tokenData = await exchangeNotionOAuthCode(cfg, code, redirectUri);
		await saveUserNotionConnection(env.DB, oauthState.uid, secret, tokenData);

		await captureServerEvent(context, {
			distinctId: oauthState.uid,
			event: 'api_notion_connected',
			properties: {
				platform: oauthState.platform,
				workspace_id: tokenData.workspace_id || null
			},
			personProperties: {
				notion_connected: true
			}
		});

		return respondOutcome(
			oauthState.platform,
			origin,
			oauthState.returnTo,
			'notion_ok',
			'1',
			[clearCookie]
		);
	} catch (err) {
		const msg =
			err instanceof Error ? err.message : 'Unable to complete Notion authorization.';
		await captureServerEvent(context, {
			distinctId: oauthState.uid,
			event: 'api_notion_connect_failed',
			properties: { platform: oauthState.platform, error: msg }
		});
		await captureServerException(context, err, {
			distinctId: oauthState.uid,
			properties: { endpoint: '/api/notion/callback' }
		});
		return respondOutcome(
			oauthState.platform,
			origin,
			oauthState.returnTo,
			'notion_error',
			msg,
			[clearCookie]
		);
	}
}
