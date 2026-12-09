/**
 * Shared API security helpers: rate limiting, CSRF/Origin guards, bounded JSON parsing,
 * and baseline HTTP security headers for Cloudflare Pages Functions.
 */
import { jsonResponse } from './session.js';

export const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const JSON_REQUIRED_PATHS = new Set([
	'/api/sync',
	'/api/auth/token',
	'/api/auth/exchange',
	'/api/auth/delete',
	'/api/accountability/opt-in',
	'/api/accountability/pacts',
	'/api/accountability/pacts/join',
	'/api/accountability/pacts/leave',
	'/api/notion/connect-intent',
	'/api/notion/target',
	'/api/notion/sync',
	'/api/notion/disconnect'
]);

const TAURI_WEBVIEW_ORIGINS = new Set([
	'tauri://localhost',
	'http://tauri.localhost',
	'https://tauri.localhost'
]);

/**
 * JSON.parse reviver that strips prototype-pollution keys at every depth.
 * @param {string} key
 * @param {unknown} value
 */
export function safeJsonReviver(key, value) {
	if (FORBIDDEN_OBJECT_KEYS.has(key)) return undefined;
	return value;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
export function isPlainObject(value) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

/**
 * Streams a Request body up to `maxBytes` and aborts early if exceeded
 * (preventing unbounded memory buffering on chunked-transfer payloads).
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<{ data: any; error?: never } | { data?: never; error: Response }>}
 */
export async function readJsonBodyWithLimit(request, maxBytes) {
	const rawLen = request.headers.get('Content-Length');
	if (rawLen !== null) {
		const declared = Number(rawLen);
		if (Number.isFinite(declared) && declared > maxBytes) {
			return { error: jsonResponse({ error: 'Payload too large.' }, 413) };
		}
	}

	let rawText;
	try {
		if (request.body) {
			const reader = request.body.getReader();
			const chunks = [];
			let totalBytes = 0;
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				if (value) {
					totalBytes += value.byteLength;
					if (totalBytes > maxBytes) {
						await reader.cancel().catch(() => {});
						return { error: jsonResponse({ error: 'Payload too large.' }, 413) };
					}
					chunks.push(value);
				}
			}
			const combined = new Uint8Array(totalBytes);
			let offset = 0;
			for (const chunk of chunks) {
				combined.set(chunk, offset);
				offset += chunk.byteLength;
			}
			rawText = new TextDecoder().decode(combined);
		} else {
			rawText = await request.text();
			const actualBytes = new TextEncoder().encode(rawText).byteLength;
			if (actualBytes > maxBytes) {
				return { error: jsonResponse({ error: 'Payload too large.' }, 413) };
			}
		}
	} catch {
		return { error: jsonResponse({ error: 'Unable to read request body.' }, 400) };
	}

	if (!rawText.trim()) {
		return { error: jsonResponse({ error: 'Empty JSON payload.' }, 400) };
	}

	try {
		const data = JSON.parse(rawText, safeJsonReviver);
		return { data };
	} catch {
		return { error: jsonResponse({ error: 'Invalid JSON payload.' }, 400) };
	}
}

/**
 * @param {Record<string, any> | undefined} env
 * @returns {Set<string>}
 */
export function parseAllowedOrigins(env) {
	const allowed = new Set(TAURI_WEBVIEW_ORIGINS);
	const raw = String(env?.ALLOWED_ORIGINS ?? '').trim();
	if (raw) {
		for (const item of raw.split(',')) {
			const trimmed = item.trim().replace(/\/+$/, '');
			if (trimmed) allowed.add(trimmed);
		}
	}
	return allowed;
}

/**
 * Validates that state-changing /api/* requests originate from an allowed origin
 * and use application/json for JSON endpoints.
 * Native `tauri-plugin-http` requests omit Origin/Sec-Fetch-Site and send JSON, so they pass.
 * @param {Request} request
 * @param {Record<string, any> | undefined} env
 * @returns {Response | null}
 */
export function enforceCsrfProtection(request, env) {
	const method = request.method.toUpperCase();
	if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
		return null;
	}

	const url = new URL(request.url);
	const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase();
	if (secFetchSite === 'cross-site') {
		return jsonResponse({ error: 'Cross-site request blocked.' }, 403);
	}

	const origin = (request.headers.get('Origin') || '').trim();
	if (origin) {
		const allowed = parseAllowedOrigins(env);
		const isLocalDevRequest =
			url.hostname === 'localhost' || url.hostname === '127.0.0.1';
		let isLocalDevOrigin = false;
		if (isLocalDevRequest) {
			try {
				const originUrl = new URL(origin);
				isLocalDevOrigin =
					originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1';
			} catch {
				isLocalDevOrigin = false;
			}
		}

		if (origin !== url.origin && !allowed.has(origin) && !isLocalDevOrigin) {
			return jsonResponse({ error: 'Untrusted request origin.' }, 403);
		}
	}

	if (JSON_REQUIRED_PATHS.has(url.pathname)) {
		const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
		if (!contentType.includes('application/json')) {
			return jsonResponse({ error: 'Expected application/json content type.' }, 415);
		}
	}

	return null;
}

/**
 * @param {Request} request
 * @returns {string}
 */
export function getClientIp(request) {
	const cfIp = request.headers.get('CF-Connecting-IP');
	if (cfIp) return cfIp.trim();
	const xff = request.headers.get('X-Forwarded-For');
	if (xff) return xff.split(',')[0].trim() || 'unknown';
	return 'unknown';
}

/**
 * @param {Record<string, any> | undefined} env
 * @param {string} bindingName
 * @param {string} key
 * @returns {Promise<Response | null>}
 */
export async function enforceRateLimit(env, bindingName, key) {
	const limiter = env?.[bindingName];
	if (!limiter || typeof limiter.limit !== 'function') return null;

	try {
		const res = await limiter.limit({ key });
		if (res && res.success === false) {
			return jsonResponse(
				{ error: 'Too many requests. Please wait a moment and try again.' },
				429,
				{ 'Retry-After': '60' }
			);
		}
	} catch {
		// Fail open if rate-limit infrastructure errors transiently
	}
	return null;
}

/**
 * Clones response headers cleanly (preserving multiple Set-Cookie headers) and adds
 * baseline API security headers.
 * @param {Response} response
 * @returns {Response}
 */
export function applyApiSecurityHeaders(response) {
	const headers = new Headers(response.headers);
	if (!headers.has('X-Content-Type-Options')) {
		headers.set('X-Content-Type-Options', 'nosniff');
	}
	if (!headers.has('X-Frame-Options')) {
		headers.set('X-Frame-Options', 'DENY');
	}
	if (!headers.has('Referrer-Policy')) {
		headers.set('Referrer-Policy', 'no-referrer');
	}
	if (!headers.has('Cache-Control')) {
		headers.set('Cache-Control', 'no-store');
	}
	if (!headers.has('X-Robots-Tag')) {
		headers.set('X-Robots-Tag', 'noindex, nofollow');
	}
	if (!headers.has('Cross-Origin-Resource-Policy')) {
		headers.set('Cross-Origin-Resource-Policy', 'same-origin');
	}
	if (!headers.has('Permissions-Policy')) {
		headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
	}

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
}
