/**
 * Cryptographic helpers for Notion OAuth state, Tauri connect tickets,
 * and AES-256-GCM at-rest encryption of Notion access tokens in D1.
 */
import { SignJWT, jwtVerify } from 'jose';
import { readCookie, sanitizeReturnTo } from './session.js';

export const NOTION_OAUTH_STATE_COOKIE = 'os_notion_oauth_state';
const JWT_ISSUER = 'prepin-api';
const NOTION_STATE_AUDIENCE = 'prepin-notion-oauth-state';
const NOTION_CONNECT_TICKET_AUDIENCE = 'prepin-notion-connect';
const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const CONNECT_TICKET_TTL_SECONDS = 120;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** @param {Uint8Array} bytes */
function toBase64Url(bytes) {
	let bin = '';
	for (let i = 0; i < bytes.length; i += 1) {
		bin += String.fromCharCode(bytes[i]);
	}
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** @param {string} b64url */
function fromBase64Url(b64url) {
	const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
	const bin = atob(padded);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i += 1) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

/**
 * @param {string} secret
 * @param {string} purpose
 */
async function importHmacKey(secret, purpose) {
	const keyMaterial = await crypto.subtle.digest(
		'SHA-256',
		enc.encode(`os-pawel-${purpose}:${secret}`)
	);
	return crypto.subtle.importKey(
		'raw',
		keyMaterial,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

/** @param {string} secret */
async function importAesGcmKey(secret) {
	const keyMaterial = await crypto.subtle.digest(
		'SHA-256',
		enc.encode(`os-pawel-notion-token-v1:${secret}`)
	);
	return crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, [
		'encrypt',
		'decrypt'
	]);
}

/**
 * @param {string} plainToken
 * @param {string} secret
 */
export async function encryptNotionToken(plainToken, secret) {
	if (!plainToken || !secret) throw new Error('Missing Notion token or session secret.');
	const key = await importAesGcmKey(secret);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const cipherBuf = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		key,
		enc.encode(plainToken)
	);
	return `v1:${toBase64Url(iv)}:${toBase64Url(new Uint8Array(cipherBuf))}`;
}

/**
 * @param {string} encrypted
 * @param {string} secret
 */
export async function decryptNotionToken(encrypted, secret) {
	if (!encrypted || !secret) return '';
	const parts = String(encrypted).split(':');
	if (parts.length !== 3 || parts[0] !== 'v1') return '';
	try {
		const key = await importAesGcmKey(secret);
		const iv = fromBase64Url(parts[1]);
		const cipher = fromBase64Url(parts[2]);
		const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
		return dec.decode(plainBuf);
	} catch {
		return '';
	}
}

/**
 * @param {{ uid: string; state: string; returnTo: string; platform?: 'web' | 'tauri' }} payload
 * @param {string} secret
 */
export async function signNotionOAuthState(payload, secret) {
	const key = await importHmacKey(secret, 'notion-oauth-state-v1');
	return new SignJWT({
		uid: payload.uid,
		state: payload.state,
		returnTo: sanitizeReturnTo(payload.returnTo),
		platform: payload.platform === 'tauri' ? 'tauri' : 'web'
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuer(JWT_ISSUER)
		.setAudience(NOTION_STATE_AUDIENCE)
		.setJti(crypto.randomUUID())
		.setIssuedAt()
		.setExpirationTime(`${OAUTH_STATE_TTL_SECONDS}s`)
		.sign(key);
}

/**
 * @param {string | null} cookieHeader
 * @param {string} secret
 * @returns {Promise<{ uid: string; state: string; returnTo: string; platform: 'web' | 'tauri' } | null>}
 */
export async function verifyNotionOAuthState(cookieHeader, secret) {
	const token = readCookie(cookieHeader, NOTION_OAUTH_STATE_COOKIE);
	if (!token || !secret) return null;
	try {
		const key = await importHmacKey(secret, 'notion-oauth-state-v1');
		const { payload } = await jwtVerify(token, key, {
			algorithms: ['HS256'],
			issuer: JWT_ISSUER,
			audience: NOTION_STATE_AUDIENCE
		});
		if (typeof payload.uid !== 'string' || !payload.uid || typeof payload.state !== 'string') {
			return null;
		}
		return {
			uid: payload.uid,
			state: payload.state,
			returnTo: sanitizeReturnTo(payload.returnTo),
			platform: payload.platform === 'tauri' ? 'tauri' : 'web'
		};
	} catch {
		return null;
	}
}

/**
 * @param {{ uid: string; returnTo: string; platform?: 'web' | 'tauri' }} payload
 * @param {string} secret
 */
export async function signNotionConnectTicket(payload, secret) {
	const key = await importHmacKey(secret, 'notion-connect-ticket-v1');
	return new SignJWT({
		uid: payload.uid,
		returnTo: sanitizeReturnTo(payload.returnTo),
		platform: payload.platform === 'tauri' ? 'tauri' : 'web'
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuer(JWT_ISSUER)
		.setAudience(NOTION_CONNECT_TICKET_AUDIENCE)
		.setSubject(payload.uid)
		.setJti(crypto.randomUUID())
		.setIssuedAt()
		.setExpirationTime(`${CONNECT_TICKET_TTL_SECONDS}s`)
		.sign(key);
}

/**
 * @param {string} ticket
 * @param {string} secret
 * @returns {Promise<{ uid: string; returnTo: string; platform: 'web' | 'tauri'; jti: string; exp: number } | null>}
 */
export async function verifyNotionConnectTicket(ticket, secret) {
	if (!ticket || !secret) return null;
	try {
		const key = await importHmacKey(secret, 'notion-connect-ticket-v1');
		const { payload } = await jwtVerify(ticket, key, {
			algorithms: ['HS256'],
			issuer: JWT_ISSUER,
			audience: NOTION_CONNECT_TICKET_AUDIENCE
		});
		if (
			typeof payload.uid !== 'string' ||
			!payload.uid ||
			typeof payload.jti !== 'string' ||
			typeof payload.exp !== 'number'
		) {
			return null;
		}
		return {
			uid: payload.uid,
			returnTo: sanitizeReturnTo(payload.returnTo),
			platform: payload.platform === 'tauri' ? 'tauri' : 'web',
			jti: payload.jti,
			exp: payload.exp * 1000
		};
	} catch {
		return null;
	}
}

/**
 * @param {string} token
 * @param {Request} request
 */
export function buildNotionStateCookie(token, request) {
	const isHttps = new URL(request.url).protocol === 'https:';
	const parts = [
		`${NOTION_OAUTH_STATE_COOKIE}=${token}`,
		'HttpOnly',
		'Path=/api/notion',
		'SameSite=Lax',
		`Max-Age=${OAUTH_STATE_TTL_SECONDS}`
	];
	if (isHttps) parts.push('Secure');
	return parts.join('; ');
}

/** @param {Request} request */
export function clearNotionStateCookie(request) {
	const isHttps = new URL(request.url).protocol === 'https:';
	const parts = [
		`${NOTION_OAUTH_STATE_COOKIE}=`,
		'HttpOnly',
		'Path=/api/notion',
		'SameSite=Lax',
		'Max-Age=0'
	];
	if (isHttps) parts.push('Secure');
	return parts.join('; ');
}

/**
 * Computes a deterministic SHA-256 hex digest of a Prepin note's synced fields.
 * @param {{ title: string; scope: string; page: string; tags: string[]; confidence?: number | null; markdown: string }} note
 */
export async function computeNoteSyncHash(note) {
	const canonical = JSON.stringify({
		title: (note.title || '').trim(),
		scope: note.scope || 'page',
		page: note.page || 'custom-notes',
		tags: [...(note.tags || [])].map((t) => String(t).trim().toLowerCase()).filter(Boolean).sort(),
		confidence: note.confidence ?? null,
		markdown: (note.markdown || '').replace(/\r\n/g, '\n').trim()
	});
	const buf = await crypto.subtle.digest('SHA-256', enc.encode(canonical));
	return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
