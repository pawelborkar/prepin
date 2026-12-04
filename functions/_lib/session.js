/**
 * Shared jose HS256 session & OAuth state cookie helpers for Cloudflare Pages Functions.
 * @typedef {{ id: string; provider: 'google' | 'github'; login: string; name?: string; avatar_url: string }} PublicUser
 * @typedef {{ provider: 'google' | 'github'; state: string; codeVerifier: string; nonce?: string; returnTo: string; platform?: 'web' | 'tauri' }} OAuthStatePayload
 * @typedef {{ uid: string; login: string; provider: 'google' | 'github'; exp: number }} SessionPayload
 * @typedef {Record<string, any>} CfEnv
 */
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE_NAME = 'os_session';
export const OAUTH_STATE_COOKIE_NAME = 'os_oauth_state';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes
const TAURI_TICKET_TTL_SECONDS = 120; // 2 minutes
const enc = new TextEncoder();

/**
 * @param {unknown} body
 * @param {number} [status]
 * @param {Record<string, string>} [extraHeaders]
 */
export function jsonResponse(body, status = 200, extraHeaders = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'Content-Type': 'application/json;charset=utf-8',
			'Cache-Control': 'no-store',
			...extraHeaders
		}
	});
}

/** @param {CfEnv} env */
export function getSessionSecret(env) {
	return String(env?.SESSION_SECRET || env?.GITHUB_CLIENT_SECRET || env?.GOOGLE_CLIENT_SECRET || '');
}

/** @param {CfEnv} env */
export function getConfiguredProviders(env) {
	return {
		google: Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET),
		github: Boolean((env?.GITHUB_CLIENT_ID || env?.VITE_GITHUB_CLIENT_ID) && env?.GITHUB_CLIENT_SECRET)
	};
}

/** @param {unknown} raw */
export function sanitizeReturnTo(raw) {
	if (typeof raw !== 'string') return '/';
	const trimmed = raw.trim();
	if (
		!trimmed.startsWith('/') ||
		trimmed.startsWith('//') ||
		trimmed.includes('\\') ||
		/[\r\n\0]/.test(trimmed)
	) {
		return '/';
	}
	return trimmed;
}

/**
 * @param {string} secret
 * @param {string} [purpose]
 */
async function importHmacKey(secret, purpose = 'session') {
	const keyMaterial = await crypto.subtle.digest(
		'SHA-256',
		enc.encode(`os-pawel-${purpose}-v2:${secret}`)
	);
	return crypto.subtle.importKey(
		'raw',
		keyMaterial,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

/**
 * @param {string | null} cookieHeader
 * @param {string} name
 */
export function readCookie(cookieHeader, name) {
	if (!cookieHeader) return null;
	const parts = cookieHeader.split(';');
	for (const part of parts) {
		const eqIdx = part.indexOf('=');
		if (eqIdx === -1) continue;
		const key = part.slice(0, eqIdx).trim();
		if (key === name) {
			return part.slice(eqIdx + 1).trim();
		}
	}
	return null;
}

/**
 * @param {{ uid: string; login: string; provider: 'google' | 'github' }} payload
 * @param {string} secret
 */
export async function signSessionToken(payload, secret) {
	const key = await importHmacKey(secret, 'session');
	return new SignJWT({
		uid: payload.uid,
		login: payload.login,
		provider: payload.provider
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(payload.uid)
		.setIssuedAt()
		.setExpirationTime(`${SESSION_TTL_SECONDS}s`)
		.sign(key);
}

/**
 * @param {string | null} cookieHeader
 * @param {string} secret
 * @returns {Promise<SessionPayload | null>}
 */
export async function verifySessionToken(cookieHeader, secret) {
	const token = readCookie(cookieHeader, SESSION_COOKIE_NAME);
	if (!token || !secret) return null;

	try {
		const key = await importHmacKey(secret, 'session');
		const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
		if (typeof payload.uid !== 'string' || !payload.uid) return null;
		return {
			uid: payload.uid,
			login: typeof payload.login === 'string' ? payload.login : '',
			provider: payload.provider === 'google' ? 'google' : 'github',
			exp: typeof payload.exp === 'number' ? payload.exp * 1000 : Date.now()
		};
	} catch {
		return null;
	}
}

/**
 * @param {OAuthStatePayload} payload
 * @param {string} secret
 */
export async function signOAuthStateToken(payload, secret) {
	const key = await importHmacKey(secret, 'oauth-state');
	return new SignJWT({
		provider: payload.provider,
		state: payload.state,
		codeVerifier: payload.codeVerifier,
		nonce: payload.nonce ?? null,
		returnTo: sanitizeReturnTo(payload.returnTo),
		platform: payload.platform === 'tauri' ? 'tauri' : 'web'
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuedAt()
		.setExpirationTime(`${OAUTH_STATE_TTL_SECONDS}s`)
		.sign(key);
}

/**
 * @param {string | null} cookieHeader
 * @param {string} secret
 * @returns {Promise<OAuthStatePayload | null>}
 */
export async function verifyOAuthStateToken(cookieHeader, secret) {
	const token = readCookie(cookieHeader, OAUTH_STATE_COOKIE_NAME);
	if (!token || !secret) return null;

	try {
		const key = await importHmacKey(secret, 'oauth-state');
		const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
		if (
			(payload.provider !== 'google' && payload.provider !== 'github') ||
			typeof payload.state !== 'string' ||
			typeof payload.codeVerifier !== 'string'
		) {
			return null;
		}
		return {
			provider: payload.provider,
			state: payload.state,
			codeVerifier: payload.codeVerifier,
			nonce: typeof payload.nonce === 'string' ? payload.nonce : undefined,
			returnTo: sanitizeReturnTo(payload.returnTo),
			platform: payload.platform === 'tauri' ? 'tauri' : 'web'
		};
	} catch {
		return null;
	}
}

/**
 * Short-lived one-time-style HMAC ticket used to hand off a Tauri system-browser OAuth
 * login back to the native app via deep link so `tauri-plugin-http` can receive the HttpOnly cookie.
 * @param {{ uid: string; login: string; provider: 'google' | 'github' }} payload
 * @param {string} secret
 */
export async function signTauriAuthTicket(payload, secret) {
	const key = await importHmacKey(secret, 'tauri-ticket');
	return new SignJWT({
		uid: payload.uid,
		login: payload.login,
		provider: payload.provider
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setSubject(payload.uid)
		.setIssuedAt()
		.setExpirationTime(`${TAURI_TICKET_TTL_SECONDS}s`)
		.sign(key);
}

/**
 * @param {string} ticket
 * @param {string} secret
 * @returns {Promise<{ uid: string; login: string; provider: 'google' | 'github' } | null>}
 */
export async function verifyTauriAuthTicket(ticket, secret) {
	if (!ticket || !secret) return null;
	try {
		const key = await importHmacKey(secret, 'tauri-ticket');
		const { payload } = await jwtVerify(ticket, key, { algorithms: ['HS256'] });
		if (typeof payload.uid !== 'string' || !payload.uid) return null;
		return {
			uid: payload.uid,
			login: typeof payload.login === 'string' ? payload.login : '',
			provider: payload.provider === 'google' ? 'google' : 'github'
		};
	} catch {
		return null;
	}
}

/**
 * @param {string} name
 * @param {string} value
 * @param {Request} request
 * @param {{ path: string; maxAge: number }} opts
 */
function buildCookieString(name, value, request, { path, maxAge }) {
	const isHttps = new URL(request.url).protocol === 'https:';
	const parts = [
		`${name}=${value}`,
		'HttpOnly',
		`Path=${path}`,
		'SameSite=Lax',
		`Max-Age=${maxAge}`
	];
	if (isHttps) parts.push('Secure');
	return parts.join('; ');
}

/**
 * @param {string} token
 * @param {Request} request
 */
export function buildSessionCookie(token, request) {
	return buildCookieString(SESSION_COOKIE_NAME, token, request, {
		path: '/',
		maxAge: SESSION_TTL_SECONDS
	});
}

/** @param {Request} request */
export function clearSessionCookie(request) {
	return buildCookieString(SESSION_COOKIE_NAME, '', request, {
		path: '/',
		maxAge: 0
	});
}

/**
 * @param {string} token
 * @param {Request} request
 */
export function buildOAuthStateCookie(token, request) {
	return buildCookieString(OAUTH_STATE_COOKIE_NAME, token, request, {
		path: '/api/auth',
		maxAge: OAUTH_STATE_TTL_SECONDS
	});
}

/** @param {Request} request */
export function clearOAuthStateCookie(request) {
	return buildCookieString(OAUTH_STATE_COOKIE_NAME, '', request, {
		path: '/api/auth',
		maxAge: 0
	});
}

/**
 * @param {string} userId
 * @returns {'google' | 'github'}
 */
export function providerFromUserId(userId) {
	return typeof userId === 'string' && userId.startsWith('google:') ? 'google' : 'github';
}

/**
 * @param {Request} request
 * @param {CfEnv} env
 * @param {{ provider: 'google' | 'github'; providerId: string; login: string; name?: string | null; avatarUrl?: string }} profile
 */
export async function upsertOAuthUserAndSession(request, env, profile) {
	const now = Date.now();
	const provider = profile.provider === 'google' ? 'google' : 'github';
	const userId = `${provider}:${profile.providerId}`;

	await env.DB.prepare(
		`INSERT INTO users (id, login, name, avatar_url, sync_seq, created_at, updated_at)
		 VALUES (?, ?, ?, ?, 0, ?, ?)
		 ON CONFLICT(id) DO UPDATE SET
		   login = excluded.login,
		   name = excluded.name,
		   avatar_url = excluded.avatar_url,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, profile.login, profile.name ?? null, profile.avatarUrl ?? '', now, now)
		.run();

	const row = await env.DB.prepare('SELECT sync_seq FROM users WHERE id = ?')
		.bind(userId)
		.first();

	const secret = getSessionSecret(env);
	const token = await signSessionToken(
		{
			uid: userId,
			login: profile.login,
			provider
		},
		secret
	);

	return {
		user: {
			id: userId,
			provider,
			login: profile.login,
			name: profile.name ?? undefined,
			avatar_url: profile.avatarUrl ?? ''
		},
		syncSeq: Number(row?.sync_seq ?? 0),
		cookieHeader: buildSessionCookie(token, request)
	};
}

/**
 * @param {Request} request
 * @param {CfEnv} env
 * @param {{ id: number | string; login: string; name?: string | null; avatar_url?: string }} ghUser
 */
export async function upsertGitHubUserAndSession(request, env, ghUser) {
	return upsertOAuthUserAndSession(request, env, {
		provider: 'github',
		providerId: String(ghUser.id),
		login: ghUser.login,
		name: ghUser.name ?? null,
		avatarUrl: ghUser.avatar_url ?? ''
	});
}

/**
 * @param {Request} request
 * @param {CfEnv} env
 */
export async function requireAuthenticatedUser(request, env) {
	if (!env.DB) {
		return { error: jsonResponse({ error: 'Cloudflare D1 binding (DB) is missing.' }, 500) };
	}
	const secret = getSessionSecret(env);
	if (!secret) {
		return { error: jsonResponse({ error: 'Server session secret is missing.' }, 500) };
	}
	const session = await verifySessionToken(request.headers.get('Cookie'), secret);
	if (!session) {
		return { error: jsonResponse({ error: 'Not signed in.' }, 401) };
	}
	return { session };
}
