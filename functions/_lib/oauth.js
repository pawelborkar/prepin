/**
 * OAuth 2.0 / OpenID Connect handlers powered by oauth4webapi for Google & GitHub.
 * @typedef {{ request: Request; env: Record<string, any> }} CfContext
 */
import * as oauth from 'oauth4webapi';
import {
	buildOAuthStateCookie,
	clearOAuthStateCookie,
	getSessionSecret,
	jsonResponse,
	sanitizeReturnTo,
	signOAuthStateToken,
	signTauriAuthTicket,
	upsertOAuthUserAndSession,
	verifyOAuthStateToken
} from './session.js';
import { parseAllowedOrigins } from './security.js';
import { captureServerEvent, captureServerException } from './posthog.js';

/** @type {oauth.AuthorizationServer} */
const GOOGLE_AS = {
	issuer: 'https://accounts.google.com',
	authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
	token_endpoint: 'https://oauth2.googleapis.com/token',
	jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
	userinfo_endpoint: 'https://openidconnect.googleapis.com/v1/userinfo'
};

/** @type {oauth.AuthorizationServer} */
const GITHUB_AS = {
	issuer: 'https://github.com',
	authorization_endpoint: 'https://github.com/login/oauth/authorize',
	token_endpoint: 'https://github.com/login/oauth/access_token'
};

/**
 * @param {'google' | 'github'} provider
 * @param {Record<string, any>} env
 */
function getProviderConfig(provider, env) {
	if (provider === 'google') {
		return {
			name: /** @type {const} */ ('google'),
			as: GOOGLE_AS,
			clientId: String(env.GOOGLE_CLIENT_ID || '').trim(),
			clientSecret: String(env.GOOGLE_CLIENT_SECRET || '').trim(),
			scope: 'openid email profile',
			useNonce: true
		};
	}
	if (provider === 'github') {
		return {
			name: /** @type {const} */ ('github'),
			as: GITHUB_AS,
			clientId: String(env.GITHUB_CLIENT_ID || env.VITE_GITHUB_CLIENT_ID || '').trim(),
			clientSecret: String(env.GITHUB_CLIENT_SECRET || '').trim(),
			scope: 'read:user user:email',
			useNonce: false
		};
	}
	throw new Error(`Unsupported OAuth provider: ${provider}`);
}

/**
 * @param {string} origin
 * @param {string} returnTo
 * @param {string} key
 * @param {string} value
 * @param {string[]} [extraCookies]
 */
function redirectWithQuery(origin, returnTo, key, value, extraCookies = []) {
	const target = new URL(sanitizeReturnTo(returnTo), origin);
	target.searchParams.set(key, value);
	const headers = new Headers({ Location: `${target.pathname}${target.search}${target.hash}` });
	for (const c of extraCookies) {
		if (c) headers.append('Set-Cookie', c);
	}
	return new Response(null, { status: 302, headers });
}

/**
 * @param {string} raw
 */
function escapeHtml(raw) {
	return raw
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/**
 * Returns an HTML handoff response that deep-links back into the Prepin Tauri app
 * (with an explicit button fallback in case the browser blocks automatic scheme launch).
 * @param {Record<string, string>} params
 * @param {string[]} [extraCookies]
 */
function redirectTauriDeepLink(params, extraCookies = []) {
	const qs = new URLSearchParams(params).toString();
	const deepLink = `preppo://auth/callback?${qs}`;
	const safeHref = escapeHtml(deepLink);
	const safeScriptUrl = JSON.stringify(deepLink).replace(/</g, '\\u003c');
	const isError = Boolean(params.auth_error);
	const heading = isError ? 'Sign-in could not be completed' : 'Signed in to Prepin';
	const bodyText = isError
		? escapeHtml(params.auth_error)
		: 'Returning to the Prepin app automatically. If it does not open, click the button below.';

	const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${heading}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #09090b; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 1.5rem; }
    .card { max-width: 26rem; width: 100%; background: #18181b; border: 1px solid #27272a; border-radius: 14px; padding: 1.5rem; text-align: center; }
    h1 { margin: 0 0 0.5rem; font-size: 1.15rem; }
    p { margin: 0 0 1.25rem; font-size: 0.9rem; color: #a1a1aa; line-height: 1.5; }
    a.btn { display: inline-block; padding: 0.65rem 1.15rem; border-radius: 10px; background: #10b981; color: #052e16; font-weight: 600; text-decoration: none; font-size: 0.9rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${heading}</h1>
    <p>${bodyText}</p>
    <a class="btn" href="${safeHref}">Open Prepin</a>
  </div>
  <script>
    window.location.replace(${safeScriptUrl});
  </script>
</body>
</html>`;

	const headers = new Headers({
		'Content-Type': 'text/html;charset=utf-8',
		'Cache-Control': 'no-store',
		'Referrer-Policy': 'no-referrer',
		'X-Frame-Options': 'DENY',
		'Content-Security-Policy':
			"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
	});
	for (const c of extraCookies) {
		if (c) headers.append('Set-Cookie', c);
	}
	return new Response(html, { status: 200, headers });
}

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 */
function resolveSafeOrigin(request, env) {
	const url = new URL(request.url);
	if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
		return url.origin;
	}
	const rawAllowed = String(env?.ALLOWED_ORIGINS ?? '').trim();
	if (!rawAllowed) return url.origin;
	const allowed = parseAllowedOrigins(env);
	if (allowed.has(url.origin)) return url.origin;
	const firstConfigured = rawAllowed
		.split(',')
		.map((s) => s.trim().replace(/\/+$/, ''))
		.find(Boolean);
	return firstConfigured || url.origin;
}

/**
 * @param {'google' | 'github'} providerName
 * @param {CfContext} ctx
 */
export async function handleOAuthStart(providerName, { request, env }) {
	const cfg = getProviderConfig(providerName, env);
	const secret = getSessionSecret(env);

	if (!env.DB || !secret) {
		return jsonResponse({ error: 'Server missing D1 database binding (DB) or session secret.' }, 500);
	}
	if (!cfg.clientId || !cfg.clientSecret) {
		return jsonResponse({ error: `${providerName} OAuth is not configured on the server.` }, 500);
	}

	const url = new URL(request.url);
	const safeOrigin = resolveSafeOrigin(request, env);
	const isLocalRequest = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	if (!isLocalRequest && url.origin !== safeOrigin) {
		const canonicalStart = new URL(`${url.pathname}${url.search}`, safeOrigin);
		return Response.redirect(canonicalStart.toString(), 302);
	}

	const returnTo = sanitizeReturnTo(url.searchParams.get('returnTo'));
	const platform = url.searchParams.get('platform') === 'tauri' ? 'tauri' : 'web';
	const redirectUri = `${safeOrigin}/api/auth/${cfg.name}/callback`;

	const state = oauth.generateRandomState();
	const codeVerifier = oauth.generateRandomCodeVerifier();
	const codeChallenge = await oauth.calculatePKCECodeChallenge(codeVerifier);
	const nonce = cfg.useNonce ? oauth.generateRandomNonce() : undefined;

	const authUrl = new URL(/** @type {string} */ (cfg.as.authorization_endpoint));
	authUrl.searchParams.set('client_id', cfg.clientId);
	authUrl.searchParams.set('redirect_uri', redirectUri);
	authUrl.searchParams.set('response_type', 'code');
	authUrl.searchParams.set('scope', cfg.scope);
	authUrl.searchParams.set('state', state);
	authUrl.searchParams.set('code_challenge', codeChallenge);
	authUrl.searchParams.set('code_challenge_method', 'S256');
	if (cfg.name === 'google') {
		authUrl.searchParams.set('prompt', 'select_account');
	}
	if (nonce) {
		authUrl.searchParams.set('nonce', nonce);
	}

	const stateToken = await signOAuthStateToken(
		{
			provider: cfg.name,
			state,
			codeVerifier,
			nonce,
			returnTo,
			platform
		},
		secret
	);

	const headers = new Headers({
		Location: authUrl.toString(),
		'Cache-Control': 'no-store'
	});
	headers.append('Set-Cookie', buildOAuthStateCookie(stateToken, request));
	return new Response(null, { status: 302, headers });
}

/**
 * @param {'google' | 'github'} providerName
 * @param {CfContext} ctx
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function handleOAuthCallback(providerName, ctx, options = {}) {
	const { request, env } = ctx;
	const cfg = getProviderConfig(providerName, env);
	const secret = getSessionSecret(env);
	const url = new URL(request.url);
	const safeOrigin = resolveSafeOrigin(request, env);
	const clearState = clearOAuthStateCookie(request);

	if (!env.DB || !secret) {
		return jsonResponse({ error: 'Server missing D1 database binding (DB) or session secret.' }, 500);
	}
	if (!cfg.clientId || !cfg.clientSecret) {
		return jsonResponse({ error: `${providerName} OAuth is not configured on the server.` }, 500);
	}

	const savedState = await verifyOAuthStateToken(request.headers.get('Cookie'), secret);
	if (!savedState || savedState.provider !== cfg.name) {
		return redirectWithQuery(
			safeOrigin,
			'/',
			'auth_error',
			'OAuth session expired or invalid. Please try signing in again.',
			[clearState]
		);
	}

	const returnTo = savedState.returnTo;

	try {
		/** @type {oauth.Client} */
		const client = {
			client_id: cfg.clientId,
			token_endpoint_auth_method: 'client_secret_post'
		};
		const clientAuth = oauth.ClientSecretPost(cfg.clientSecret);
		const fetchImpl = options.fetchImpl ?? globalThis.fetch;

		const params = oauth.validateAuthResponse(cfg.as, client, url, savedState.state);
		const redirectUri = `${safeOrigin}/api/auth/${cfg.name}/callback`;

		const tokenResponse = await oauth.authorizationCodeGrantRequest(
			cfg.as,
			client,
			clientAuth,
			params,
			redirectUri,
			savedState.codeVerifier,
			{
				headers: { Accept: 'application/json' },
				[oauth.customFetch]: fetchImpl
			}
		);

		const tokenResult = await oauth.processAuthorizationCodeResponse(
			cfg.as,
			client,
			tokenResponse,
			cfg.useNonce
				? {
						expectedNonce: savedState.nonce,
						requireIdToken: true
					}
				: undefined
		);

		/** @type {{ provider: 'google' | 'github'; providerId: string; login: string; name?: string | null; avatarUrl?: string }} */
		let profile;
		if (cfg.name === 'google') {
			const claims = oauth.getValidatedIdTokenClaims(tokenResult);
			if (!claims?.sub) {
				throw new Error('Google ID token missing subject claim.');
			}
			let name = typeof claims.name === 'string' ? claims.name : undefined;
			let email =
				claims.email_verified === true && typeof claims.email === 'string'
					? claims.email
					: undefined;
			let picture = typeof claims.picture === 'string' ? claims.picture : undefined;

			if (!name || !picture) {
				try {
					const userInfoRes = await oauth.userInfoRequest(
						cfg.as,
						client,
						tokenResult.access_token,
						{ [oauth.customFetch]: fetchImpl }
					);
					const info = await oauth.processUserInfoResponse(
						cfg.as,
						client,
						claims.sub,
						userInfoRes
					);
					name = name || (typeof info.name === 'string' ? info.name : undefined);
					email =
						email ||
						(info.email_verified === true && typeof info.email === 'string'
							? info.email
							: undefined);
					picture = picture || (typeof info.picture === 'string' ? info.picture : undefined);
				} catch {
					// Keep ID token claims if optional userinfo fetch fails
				}
			}

			profile = {
				provider: 'google',
				providerId: String(claims.sub),
				login: email || name || String(claims.sub),
				name: name ?? null,
				avatarUrl: picture ?? ''
			};
		} else {
			const userRes = await fetchImpl('https://api.github.com/user', {
				headers: {
					Accept: 'application/vnd.github+json',
					Authorization: `Bearer ${tokenResult.access_token}`,
					'X-GitHub-Api-Version': '2022-11-28',
					'User-Agent': 'os-pawel-in-oauth'
				},
				signal: AbortSignal.timeout(8_000)
			});
			if (!userRes.ok) {
				throw new Error(`Failed to load GitHub profile (${userRes.status}).`);
			}
			/** @type {{ id?: number | string; login?: string; name?: string | null; avatar_url?: string }} */
			const ghUser = await userRes.json();
			if (!ghUser?.id || !ghUser?.login) {
				throw new Error('Invalid GitHub user profile response.');
			}
			profile = {
				provider: 'github',
				providerId: String(ghUser.id),
				login: ghUser.login,
				name: ghUser.name ?? null,
				avatarUrl: ghUser.avatar_url ?? ''
			};
		}

		const sessionResult = await upsertOAuthUserAndSession(request, env, profile);
		await captureServerEvent(ctx, {
			distinctId: sessionResult.user.id,
			event: 'api_auth_oauth_completed',
			properties: {
				provider: cfg.name,
				platform: savedState.platform
			},
			personProperties: {
				auth_provider: cfg.name,
				last_platform: savedState.platform
			}
		});
		if (savedState.platform === 'tauri') {
			const ticket = await signTauriAuthTicket(
				{
					uid: sessionResult.user.id,
					login: sessionResult.user.login,
					provider: cfg.name
				},
				secret
			);
			return redirectTauriDeepLink(
				{ ticket, provider: cfg.name },
				[clearState]
			);
		}
		return redirectWithQuery(safeOrigin, returnTo, 'auth_ok', cfg.name, [
			clearState,
			sessionResult.cookieHeader
		]);
	} catch (err) {
		const isAuthResponseError = err instanceof oauth.AuthorizationResponseError;
		if (!isAuthResponseError) {
			console.error(
				JSON.stringify({
					event: 'oauth_callback_failed',
					provider: cfg.name,
					platform: savedState.platform,
					error: err instanceof Error ? err.message : String(err)
				})
			);
		}
		const message = isAuthResponseError
			? err.error_description || `Sign-in cancelled (${err.error}).`
			: 'OAuth sign-in failed. Please try again.';
		if (savedState.platform === 'tauri') {
			return redirectTauriDeepLink({ auth_error: message }, [clearState]);
		}
		return redirectWithQuery(safeOrigin, returnTo, 'auth_error', message, [clearState]);
	}
}
