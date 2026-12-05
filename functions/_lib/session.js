/**
 * Shared jose HS256 session & OAuth state cookie helpers for Cloudflare Pages Functions.
 * @typedef {{ id: string; provider: 'google' | 'github'; login: string; name?: string; avatar_url: string }} PublicUser
 * @typedef {{ provider: 'google' | 'github'; state: string; codeVerifier: string; nonce?: string; returnTo: string; platform?: 'web' | 'tauri' }} OAuthStatePayload
 * @typedef {{ uid: string; login: string; provider: 'google' | 'github'; ver: number; exp: number }} SessionPayload
 * @typedef {Record<string, any>} CfEnv
 */
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE_NAME = 'os_session';
export const OAUTH_STATE_COOKIE_NAME = 'os_oauth_state';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes
const TAURI_TICKET_TTL_SECONDS = 120; // 2 minutes
const MIN_SESSION_SECRET_LENGTH = 32;
const JWT_ISSUER = 'prepin-api';
const JWT_AUDIENCE = 'prepin-client';
const TAURI_TICKET_AUDIENCE = 'prepin-tauri-ticket';
const OAUTH_STATE_AUDIENCE = 'prepin-oauth-state';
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

/**
 * Returns the dedicated server signing secret (minimum 32 chars).
 * Never falls back to OAuth client secrets to maintain cryptographic key separation.
 * @param {CfEnv} env
 */
export function getSessionSecret(env) {
	const secret = String(env?.SESSION_SECRET ?? '').trim();
	return secret.length >= MIN_SESSION_SECRET_LENGTH ? secret : '';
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

/** @param {unknown} raw */
export function sanitizeAvatarUrl(raw) {
	if (typeof raw !== 'string') return '';
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > 512) return '';
	try {
		const parsed = new URL(trimmed);
		return parsed.protocol === 'https:' ? parsed.toString() : '';
	} catch {
		return '';
	}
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
			const rawVal = part.slice(eqIdx + 1).trim();
			if (!rawVal || rawVal.length > 4096) return null;
			try {
				return decodeURIComponent(rawVal);
			} catch {
				return rawVal;
			}
		}
	}
	return null;
}

/**
 * @param {{ uid: string; login: string; provider: 'google' | 'github'; ver?: number }} payload
 * @param {string} secret
 */
export async function signSessionToken(payload, secret) {
	const key = await importHmacKey(secret, 'session');
	const ver =
		typeof payload.ver === 'number' && Number.isInteger(payload.ver) && payload.ver > 0
			? payload.ver
			: 1;
	return new SignJWT({
		uid: payload.uid,
		login: payload.login,
		provider: payload.provider,
		ver
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuer(JWT_ISSUER)
		.setAudience(JWT_AUDIENCE)
		.setSubject(payload.uid)
		.setJti(crypto.randomUUID())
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
		const { payload } = await jwtVerify(token, key, {
			algorithms: ['HS256'],
			issuer: JWT_ISSUER,
			audience: JWT_AUDIENCE
		});
		if (typeof payload.uid !== 'string' || !payload.uid) return null;
		if (payload.provider !== 'google' && payload.provider !== 'github') return null;
		const ver =
			typeof payload.ver === 'number' && Number.isInteger(payload.ver) && payload.ver > 0
				? payload.ver
				: null;
		if (!ver) return null;
		return {
			uid: payload.uid,
			login: typeof payload.login === 'string' ? payload.login : '',
			provider: payload.provider,
			ver,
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
		.setIssuer(JWT_ISSUER)
		.setAudience(OAUTH_STATE_AUDIENCE)
		.setJti(crypto.randomUUID())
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
		const { payload } = await jwtVerify(token, key, {
			algorithms: ['HS256'],
			issuer: JWT_ISSUER,
			audience: OAUTH_STATE_AUDIENCE
		});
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
 * Short-lived single-use HMAC ticket (enforced via jti in D1 `used_auth_tickets`) used to hand off
 * a Tauri system-browser OAuth login back to the native app via deep link.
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
		.setIssuer(JWT_ISSUER)
		.setAudience(TAURI_TICKET_AUDIENCE)
		.setSubject(payload.uid)
		.setJti(crypto.randomUUID())
		.setIssuedAt()
		.setExpirationTime(`${TAURI_TICKET_TTL_SECONDS}s`)
		.sign(key);
}

/**
 * @param {string} ticket
 * @param {string} secret
 * @returns {Promise<{ uid: string; login: string; provider: 'google' | 'github'; jti: string; exp: number } | null>}
 */
export async function verifyTauriAuthTicket(ticket, secret) {
	if (!ticket || !secret) return null;
	try {
		const key = await importHmacKey(secret, 'tauri-ticket');
		const { payload } = await jwtVerify(ticket, key, {
			algorithms: ['HS256'],
			issuer: JWT_ISSUER,
			audience: TAURI_TICKET_AUDIENCE
		});
		if (typeof payload.uid !== 'string' || !payload.uid) return null;
		if (typeof payload.jti !== 'string' || !payload.jti) return null;
		if (payload.provider !== 'google' && payload.provider !== 'github') return null;
		if (typeof payload.exp !== 'number') return null;
		return {
			uid: payload.uid,
			login: typeof payload.login === 'string' ? payload.login : '',
			provider: payload.provider,
			jti: payload.jti,
			exp: payload.exp * 1000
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
	const safeAvatarUrl = sanitizeAvatarUrl(profile.avatarUrl);

	await env.DB.prepare(
		`INSERT INTO users (id, login, name, avatar_url, sync_seq, session_version, created_at, updated_at)
		 VALUES (?, ?, ?, ?, 0, 1, ?, ?)
		 ON CONFLICT(id) DO UPDATE SET
		   login = excluded.login,
		   name = excluded.name,
		   avatar_url = excluded.avatar_url,
		   updated_at = excluded.updated_at`
	)
		.bind(userId, profile.login, profile.name ?? null, safeAvatarUrl, now, now)
		.run();

	const row = await env.DB.prepare('SELECT sync_seq, session_version FROM users WHERE id = ?')
		.bind(userId)
		.first();

	const sessionVersion = Number(row?.session_version ?? 1);
	const secret = getSessionSecret(env);
	const token = await signSessionToken(
		{
			uid: userId,
			login: profile.login,
			provider,
			ver: sessionVersion
		},
		secret
	);

	return {
		user: {
			id: userId,
			provider,
			login: profile.login,
			name: profile.name ?? undefined,
			avatar_url: safeAvatarUrl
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
		return { error: jsonResponse({ error: 'Server session secret is missing or too weak.' }, 500) };
	}
	const session = await verifySessionToken(request.headers.get('Cookie'), secret);
	if (!session) {
		return { error: jsonResponse({ error: 'Not signed in.' }, 401) };
	}

	const userRow = await env.DB.prepare(
		'SELECT id, login, name, avatar_url, sync_seq, session_version FROM users WHERE id = ?'
	)
		.bind(session.uid)
		.first();

	if (!userRow || Number(userRow.session_version ?? 1) !== session.ver) {
		return {
			error: jsonResponse({ error: 'Session expired or revoked. Please sign in again.' }, 401, {
				'Set-Cookie': clearSessionCookie(request)
			})
		};
	}

	return { session, userRow };
}
