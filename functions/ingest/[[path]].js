/**
 * First-party PostHog reverse proxy on Cloudflare Pages Functions (/ingest/*).
 * Strips session cookies so auth cookies are never leaked to PostHog, preserves
 * client IP via X-Forwarded-For, and supports Tauri WebView CORS origins.
 */
import { parseAllowedOrigins } from '../_lib/security.js';

const DEFAULT_API_HOST = 'https://us.i.posthog.com';
const DEFAULT_EU_API_HOST = 'https://eu.i.posthog.com';
const ALLOWED_METHODS = 'GET, POST, OPTIONS';
const ALLOWED_HEADERS =
	'Content-Type, Authorization, X-Requested-With, X-POSTHOG-DISTINCT-ID, X-POSTHOG-SESSION-ID';

/**
 * @param {Record<string, any> | undefined} env
 * @param {string} subpath
 */
export function resolveProxyTarget(env, subpath) {
	const rawHost = String(env?.POSTHOG_HOST || DEFAULT_API_HOST)
		.trim()
		.replace(/\/+$/, '');
	const isEu = rawHost.includes('eu.i.posthog.com') || rawHost.includes('eu.posthog.com');
	const isAssetPath = subpath.startsWith('/static/') || subpath.startsWith('/array/');
	if (isAssetPath) {
		return isEu ? 'https://eu-assets.i.posthog.com' : 'https://us-assets.i.posthog.com';
	}
	if (rawHost.startsWith('https://') || rawHost.startsWith('http://')) {
		return rawHost;
	}
	return isEu ? DEFAULT_EU_API_HOST : DEFAULT_API_HOST;
}

/**
 * @param {Request} request
 * @param {Record<string, any> | undefined} env
 */
function resolveCorsOrigin(request, env) {
	const origin = (request.headers.get('Origin') || '').trim();
	if (!origin) return null;
	const url = new URL(request.url);
	if (origin === url.origin) return origin;
	const allowed = parseAllowedOrigins(env);
	if (allowed.has(origin)) return origin;
	if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
		try {
			const oUrl = new URL(origin);
			if (oUrl.hostname === 'localhost' || oUrl.hostname === '127.0.0.1') {
				return origin;
			}
		} catch {
			return null;
		}
	}
	return null;
}

/**
 * @param {Headers} headers
 * @param {string | null} corsOrigin
 */
function applyProxyResponseHeaders(headers, corsOrigin) {
	headers.set('Cache-Control', 'no-store');
	headers.set('X-Content-Type-Options', 'nosniff');
	if (corsOrigin) {
		headers.set('Access-Control-Allow-Origin', corsOrigin);
		headers.set('Access-Control-Allow-Methods', ALLOWED_METHODS);
		headers.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
		headers.set('Vary', 'Origin');
	}
}

/**
 * @param {{ request: Request; env: Record<string, any>; fetchImpl?: typeof fetch }} context
 */
export async function handleIngestProxy({ request, env, fetchImpl = globalThis.fetch }) {
	const corsOrigin = resolveCorsOrigin(request, env);

	if (request.method.toUpperCase() === 'OPTIONS') {
		const headers = new Headers();
		applyProxyResponseHeaders(headers, corsOrigin);
		headers.set('Access-Control-Max-Age', '86400');
		return new Response(null, { status: 204, headers });
	}

	const url = new URL(request.url);
	const subpath = url.pathname.replace(/^\/ingest/, '') || '/';
	const targetHost = resolveProxyTarget(env, subpath);
	const upstreamUrl = `${targetHost}${subpath}${url.search}`;

	const forwardHeaders = new Headers(request.headers);
	forwardHeaders.delete('cookie');
	forwardHeaders.delete('host');
	forwardHeaders.delete('origin');
	forwardHeaders.delete('referer');

	const clientIp = request.headers.get('CF-Connecting-IP');
	if (clientIp && !forwardHeaders.has('X-Forwarded-For')) {
		forwardHeaders.set('X-Forwarded-For', clientIp);
	}

	const method = request.method.toUpperCase();
	const hasBody = method !== 'GET' && method !== 'HEAD';
	const body = hasBody ? await request.arrayBuffer() : undefined;

	const upstreamRes = await fetchImpl(upstreamUrl, {
		method,
		headers: forwardHeaders,
		body
	});

	const resHeaders = new Headers(upstreamRes.headers);
	resHeaders.delete('set-cookie');
	applyProxyResponseHeaders(resHeaders, corsOrigin);

	return new Response(upstreamRes.body, {
		status: upstreamRes.status,
		statusText: upstreamRes.statusText,
		headers: resHeaders
	});
}

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequest(context) {
	return handleIngestProxy(context);
}
