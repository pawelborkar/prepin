/**
 * Server-side PostHog helper for Cloudflare Pages Functions using `posthog-node/edge`.
 * Uses per-request instances bound to `context.waitUntil` with `flushAt: 1, flushInterval: 0`
 * so events are never dropped when a Worker isolate completes a response.
 */
import { PostHog } from 'posthog-node/edge';

const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';

/** @type {((apiKey: string, options: Record<string, any>) => any) | null} */
let factoryOverride = null;

/**
 * Allows unit tests to inject a mock PostHog constructor.
 * @param {((apiKey: string, options: Record<string, any>) => any) | null} fn
 */
export function _setPostHogFactoryForTests(fn) {
	factoryOverride = fn;
}

/**
 * @param {Record<string, any> | undefined} env
 */
export function getPostHogServerConfig(env) {
	const apiKey = String(
		env?.POSTHOG_API_KEY || env?.POSTHOG_PROJECT_TOKEN || env?.VITE_POSTHOG_KEY || ''
	).trim();
	const rawHost = String(env?.POSTHOG_HOST || DEFAULT_POSTHOG_HOST)
		.trim()
		.replace(/\/+$/, '');
	const host =
		rawHost.startsWith('https://') || rawHost.startsWith('http://')
			? rawHost
			: DEFAULT_POSTHOG_HOST;
	return {
		enabled: apiKey.length > 0,
		apiKey,
		host
	};
}

/**
 * @param {Request | undefined} request
 */
export function extractClientTracingHeaders(request) {
	if (!request?.headers) return { distinctId: undefined, sessionId: undefined, ip: undefined };
	const rawDistinct = (request.headers.get('X-POSTHOG-DISTINCT-ID') || '').trim();
	const rawSession = (request.headers.get('X-POSTHOG-SESSION-ID') || '').trim();
	const rawIp = (request.headers.get('CF-Connecting-IP') || '').trim();
	return {
		distinctId: rawDistinct && rawDistinct.length <= 200 ? rawDistinct : undefined,
		sessionId: rawSession && rawSession.length <= 200 ? rawSession : undefined,
		ip: rawIp && rawIp.length <= 100 ? rawIp : undefined
	};
}

/**
 * @param {{ request?: Request; env?: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context
 */
export function createServerPostHog(context) {
	const cfg = getPostHogServerConfig(context?.env);
	if (!cfg.enabled) return null;

	const waitUntil =
		typeof context?.waitUntil === 'function' ? context.waitUntil.bind(context) : undefined;

	const options = {
		host: cfg.host,
		flushAt: 1,
		flushInterval: 0,
		disableGeoip: false,
		...(waitUntil ? { waitUntil } : {})
	};

	const client = factoryOverride ? factoryOverride(cfg.apiKey, options) : new PostHog(cfg.apiKey, options);
	if (typeof client?.on === 'function') {
		client.on('error', () => {
			// Prevent unhandled EventEmitter errors from crashing API handlers
		});
	}
	return client;
}

/**
 * Captures a backend product/API event safely without blocking or throwing.
 * @param {{ request?: Request; env?: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context
 * @param {{
 *   distinctId?: string;
 *   event: string;
 *   properties?: Record<string, any>;
 *   groups?: Record<string, string | number>;
 *   personProperties?: Record<string, any>;
 * }} payload
 */
export async function captureServerEvent(context, payload) {
	try {
		const client = createServerPostHog(context);
		if (!client) return;

		const tracing = extractClientTracingHeaders(context?.request);
		const distinctId = payload.distinctId || tracing.distinctId;
		const props = {
			runtime_env: 'cloudflare-pages',
			...(tracing.sessionId ? { $session_id: tracing.sessionId } : {}),
			...(tracing.ip ? { $ip: tracing.ip } : {}),
			...(payload.personProperties ? { $set: payload.personProperties } : {}),
			...(payload.properties || {})
		};

		client.capture({
			...(distinctId ? { distinctId } : {}),
			event: payload.event,
			properties: props,
			...(payload.groups ? { groups: payload.groups } : {})
		});

		if (typeof context?.waitUntil !== 'function' && typeof client.flush === 'function') {
			await client.flush();
		}
	} catch {
		// Never fail an API request due to analytics
	}
}

/**
 * Captures a backend exception safely without blocking or throwing.
 * @param {{ request?: Request; env?: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context
 * @param {unknown} error
 * @param {{ distinctId?: string; properties?: Record<string, any> }} [extra]
 */
export async function captureServerException(context, error, extra = {}) {
	try {
		const client = createServerPostHog(context);
		if (!client) return;

		const tracing = extractClientTracingHeaders(context?.request);
		const distinctId = extra.distinctId || tracing.distinctId;
		const props = {
			runtime_env: 'cloudflare-pages',
			...(tracing.sessionId ? { $session_id: tracing.sessionId } : {}),
			...(extra.properties || {})
		};

		client.captureException(error, distinctId, props);

		if (typeof context?.waitUntil !== 'function' && typeof client.flush === 'function') {
			await client.flush();
		}
	} catch {
		// Never fail an API request due to analytics
	}
}
