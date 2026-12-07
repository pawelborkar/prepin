/**
 * Global Cloudflare Pages Functions middleware for /api/* routes:
 * - CSRF / Origin & Content-Type enforcement
 * - Edge rate limiting via Wrangler RL_AUTH and RL_SYNC bindings
 * - Baseline API security headers on all responses
 */
import {
	applyApiSecurityHeaders,
	enforceCsrfProtection,
	enforceRateLimit,
	getClientIp
} from './_lib/security.js';

const AUTH_RATE_LIMITED_PATHS = new Set([
	'/api/auth/token',
	'/api/auth/exchange',
	'/api/auth/github',
	'/api/auth/github/callback',
	'/api/auth/google',
	'/api/auth/google/callback',
	'/api/auth/logout',
	'/api/notion/connect-intent',
	'/api/notion/connect',
	'/api/notion/callback',
	'/api/notion/disconnect'
]);

const SYNC_RATE_LIMITED_PATHS = new Set([
	'/api/sync',
	'/api/auth/me',
	'/api/notion/status',
	'/api/notion/targets',
	'/api/notion/target',
	'/api/notion/sync'
]);

/**
 * @param {{ request: Request; env: Record<string, any>; next: () => Promise<Response> }} context
 */
export async function onRequest({ request, env, next }) {
	const url = new URL(request.url);
	if (!url.pathname.startsWith('/api/')) {
		return next();
	}

	const csrfError = enforceCsrfProtection(request, env);
	if (csrfError) {
		return applyApiSecurityHeaders(csrfError);
	}

	const clientIp = getClientIp(request);
	if (AUTH_RATE_LIMITED_PATHS.has(url.pathname)) {
		const limited = await enforceRateLimit(env, 'RL_AUTH', `auth:${clientIp}:${url.pathname}`);
		if (limited) return applyApiSecurityHeaders(limited);
	} else if (SYNC_RATE_LIMITED_PATHS.has(url.pathname)) {
		const limited = await enforceRateLimit(env, 'RL_SYNC', `ip:${clientIp}:${url.pathname}`);
		if (limited) return applyApiSecurityHeaders(limited);
	}

	const response = await next();
	return applyApiSecurityHeaders(response);
}
