import { isTauri } from '@tauri-apps/api/core';
import type { ResolvedTheme, ThemePreference } from '$lib/gamification/viceTypes';
import { CATEGORY_ROUTES } from '$lib/seo/catalog';

function detectTauriRuntime(): boolean {
	if (typeof window === 'undefined') return false;
	try {
		return isTauri();
	} catch {
		return false;
	}
}

export type AnalyticsRuntime = 'web' | 'tauri';

export interface PostHogResolvedConfig {
	enabled: boolean;
	apiKey: string;
	apiHost: string;
	uiHost: string;
	runtime: AnalyticsRuntime;
}

export interface RouteContextInfo {
	path: string;
	route_group:
		| 'index'
		| 'category'
		| 'question'
		| 'questions_index'
		| 'pattern'
		| 'patterns_index'
		| 'data_structure'
		| 'data_structures_index'
		| 'dashboard'
		| 'notes'
		| 'error'
		| 'other';
	category?: string;
	track?: string;
	slug?: string;
}

export interface AnalyticsPersonTraits {
	auth_provider?: 'google' | 'github';
	runtime?: AnalyticsRuntime;
	theme_preference?: ThemePreference;
	enrolled_cards_count?: number;
	due_cards_count?: number;
	notes_count?: number;
	completed_questions_count?: number;
	focus_sessions_count?: number;
	total_focus_minutes?: number;
	notion_connected?: boolean;
	notion_has_target?: boolean;
	daily_review_floor?: number;
	daily_solve_floor?: number;
	weekly_active_days_target?: number;
	strict_calibration_mode?: boolean;
	shields_count?: number;
	streak_days?: number;
}

export interface AnalyticsSuperProps {
	app_name: string;
	app_version: string;
	runtime: AnalyticsRuntime;
	theme_preference?: ThemePreference;
	resolved_theme?: ResolvedTheme;
	is_authenticated?: boolean;
	auth_provider?: 'google' | 'github' | null;
	notion_connected?: boolean;
	enrolled_cards_count?: number;
	notes_count?: number;
	completed_questions_count?: number;
	route_group?: RouteContextInfo['route_group'];
	active_category?: string | null;
	active_track?: string | null;
}

export interface PostHogClientLike {
	init: (token: string, config?: Record<string, unknown>) => unknown;
	capture: (eventName: string, properties?: Record<string, unknown>) => unknown;
	identify: (
		distinctId?: string,
		userPropertiesToSet?: Record<string, unknown>,
		userPropertiesToSetOnce?: Record<string, unknown>
	) => unknown;
	reset: (resetDeviceId?: boolean) => void;
	register: (properties: Record<string, unknown>) => void;
	captureException: (error: unknown, additionalProperties?: Record<string, unknown>) => unknown;
	get_distinct_id: () => string;
	get_session_id: () => string;
	opt_out_capturing: () => void;
	opt_in_capturing: () => void;
	has_opted_out_capturing: () => boolean;
	setPersonProperties?: (
		userPropertiesToSet?: Record<string, unknown>,
		userPropertiesToSetOnce?: Record<string, unknown>
	) => void;
}

const DEFAULT_US_INGEST = 'https://us.i.posthog.com';
const DEFAULT_EU_INGEST = 'https://eu.i.posthog.com';
export const KEY_ANALYTICS_OPT_OUT = 'prepin-analytics-opt-out';
const SENSITIVE_QUERY_KEYS = new Set([
	'token',
	'ticket',
	'code',
	'state',
	'access_token',
	'refresh_token',
	'auth_error',
	'notion_error'
]);

const categoryRouteMap = new Map(CATEGORY_ROUTES.map((r) => [r.path, r]));

const MAX_PENDING_OPS = 200;

let clientOverride: PostHogClientLike | null = null;
let loadedClient: PostHogClientLike | null = null;
let clientReady = false;
let initialized = false;
let enabled = false;
let currentIdentifiedId: string | null = null;
let lastSyncedPersonProps: Record<string, unknown> = {};
let optedOutState = false;
let lastPageviewSignature = '';
let pendingOps: Array<() => void> = [];

function readStoredOptOut(): boolean {
	if (typeof window === 'undefined') return false;
	try {
		return window.localStorage?.getItem(KEY_ANALYTICS_OPT_OUT) === '1';
	} catch {
		return false;
	}
}

function writeStoredOptOut(optOut: boolean): void {
	if (typeof window === 'undefined') return;
	try {
		if (optOut) {
			window.localStorage?.setItem(KEY_ANALYTICS_OPT_OUT, '1');
		} else {
			window.localStorage?.removeItem(KEY_ANALYTICS_OPT_OUT);
		}
	} catch {
		// Ignore storage errors
	}
}

function getClient(): PostHogClientLike | null {
	return clientOverride ?? loadedClient;
}

function enqueueOrRun(fn: () => void): void {
	if (!isAnalyticsEnabled() || optedOutState) return;
	if (clientReady && getClient()) {
		fn();
		return;
	}
	if (pendingOps.length < MAX_PENDING_OPS) {
		pendingOps.push(fn);
	}
}

function flushPendingOps(): void {
	if (optedOutState) {
		pendingOps = [];
		return;
	}
	if (!clientReady || !getClient() || pendingOps.length === 0) return;
	const ops = pendingOps;
	pendingOps = [];
	for (const op of ops) {
		try {
			op();
		} catch {
			// Ignore analytics errors
		}
	}
}

/**
 * Allows unit tests to inject a mock PostHog client and reset module state.
 */
export function _setPostHogClientForTests(mock: PostHogClientLike | null): void {
	clientOverride = mock;
	loadedClient = null;
	clientReady = false;
	initialized = false;
	enabled = false;
	currentIdentifiedId = null;
	lastSyncedPersonProps = {};
	optedOutState = false;
	lastPageviewSignature = '';
	pendingOps = [];
}

export function resolvePostHogConfig(input?: {
	apiKey?: string;
	apiHost?: string;
	apiBaseUrl?: string;
	isDev?: boolean;
	isTauri?: boolean;
}): PostHogResolvedConfig {
	const env = (import.meta.env ?? {}) as Record<string, string | boolean | undefined>;
	const apiKey = String(input?.apiKey ?? env.VITE_POSTHOG_KEY ?? '').trim();
	const rawHost = String(input?.apiHost ?? env.VITE_POSTHOG_HOST ?? '').trim().replace(/\/+$/, '');
	const apiBaseUrl = String(input?.apiBaseUrl ?? env.VITE_API_BASE_URL ?? '')
		.trim()
		.replace(/\/+$/, '');
	const isDev = Boolean(input?.isDev ?? env.DEV);
	const tauri = Boolean(input?.isTauri ?? detectTauriRuntime());
	const runtime: AnalyticsRuntime = tauri ? 'tauri' : 'web';

	let apiHost = DEFAULT_US_INGEST;
	if (rawHost) {
		if (rawHost.startsWith('/')) {
			if (tauri) {
				apiHost = apiBaseUrl ? `${apiBaseUrl}${rawHost}` : DEFAULT_US_INGEST;
			} else if (isDev) {
				apiHost = DEFAULT_US_INGEST;
			} else {
				apiHost = rawHost;
			}
		} else {
			apiHost = rawHost;
		}
	} else if (tauri) {
		apiHost = apiBaseUrl ? `${apiBaseUrl}/ingest` : DEFAULT_US_INGEST;
	} else if (!isDev) {
		apiHost = '/ingest';
	}

	const uiHost = apiHost.includes('eu.i.posthog.com') || apiHost.includes('eu.posthog.com')
		? 'https://eu.posthog.com'
		: 'https://us.posthog.com';

	return {
		enabled: apiKey.length > 0,
		apiKey,
		apiHost,
		uiHost,
		runtime
	};
}

export function sanitizeAnalyticsUrl(rawUrl: unknown): string | undefined {
	if (typeof rawUrl !== 'string' || !rawUrl) return undefined;
	try {
		const parsed = new URL(rawUrl, 'https://prepin.local');
		let mutated = false;
		for (const key of [...parsed.searchParams.keys()]) {
			if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
				parsed.searchParams.set(key, '[redacted]');
				mutated = true;
			}
		}
		if (!mutated) return rawUrl;
		if (rawUrl.startsWith('/')) {
			return `${parsed.pathname}${parsed.search}${parsed.hash}`;
		}
		return parsed.toString();
	} catch {
		return rawUrl;
	}
}

export function sanitizePostHogEvent<T extends { properties?: Record<string, unknown> }>(
	event: T | null
): T | null {
	if (!event || !event.properties) return event;
	const props = { ...event.properties };
	for (const urlKey of ['$current_url', '$referrer', '$initial_referrer', '$pathname']) {
		if (typeof props[urlKey] === 'string') {
			props[urlKey] = sanitizeAnalyticsUrl(props[urlKey]);
		}
	}
	return { ...event, properties: props };
}

export function classifyRoute(pathname: string): RouteContextInfo {
	const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';

	if (normalized === '/') {
		const meta = categoryRouteMap.get('/');
		return {
			path: normalized,
			route_group: 'index',
			category: meta?.category ?? 'all',
			track: meta?.track ?? 'short'
		};
	}

	const catMeta = categoryRouteMap.get(normalized);
	if (catMeta) {
		return {
			path: normalized,
			route_group: 'category',
			category: catMeta.category,
			track: catMeta.track
		};
	}

	if (normalized === '/dashboard') {
		return { path: normalized, route_group: 'dashboard' };
	}
	if (normalized === '/notes') {
		return { path: normalized, route_group: 'notes' };
	}
	if (normalized === '/questions') {
		return { path: normalized, route_group: 'questions_index' };
	}
	if (normalized.startsWith('/questions/')) {
		return {
			path: normalized,
			route_group: 'question',
			slug: normalized.slice('/questions/'.length)
		};
	}
	if (normalized === '/patterns') {
		return { path: normalized, route_group: 'patterns_index' };
	}
	if (normalized.startsWith('/patterns/')) {
		return {
			path: normalized,
			route_group: 'pattern',
			slug: normalized.slice('/patterns/'.length)
		};
	}
	if (normalized === '/data-structures') {
		return { path: normalized, route_group: 'data_structures_index' };
	}
	if (normalized.startsWith('/data-structures/')) {
		return {
			path: normalized,
			route_group: 'data_structure',
			slug: normalized.slice('/data-structures/'.length)
		};
	}

	return { path: normalized, route_group: 'other' };
}

export function isAnalyticsEnabled(): boolean {
	return initialized && enabled;
}

export function initPostHog(options?: {
	appVersion?: string;
	forceConfig?: PostHogResolvedConfig;
}): boolean {
	if (typeof window === 'undefined') return false;
	if (initialized) return enabled;

	const cfg = options?.forceConfig ?? resolvePostHogConfig();
	initialized = true;
	enabled = cfg.enabled;
	optedOutState = readStoredOptOut();

	if (!cfg.enabled) return false;

	const tracingHosts = cfg.runtime === 'web' && window.location.host ? [window.location.host] : [];
	const initOptions: Record<string, unknown> = {
		api_host: cfg.apiHost,
		ui_host: cfg.uiHost,
		defaults: '2026-08-30',
		disable_external_dependency_loading: true,
		autocapture: true,
		capture_pageview: 'history_change',
		capture_pageleave: true,
		capture_dead_clicks: true,
		capture_heatmaps: true,
		capture_exceptions: true,
		capture_performance: {
			web_vitals: true,
			network_timing: true
		},
		person_profiles: 'identified_only',
		persistence: 'localStorage',
		opt_out_capturing_by_default: optedOutState,
		session_recording: {
			maskAllInputs: true,
			maskTextSelector: '.os-note-preview, .ph-mask'
		},
		__add_tracing_headers: tracingHosts,
		before_send: sanitizePostHogEvent
	};
	const baseSuperProps = {
		app_name: 'prepin',
		app_version: options?.appVersion ?? '1.0.0',
		runtime: cfg.runtime
	};

	if (clientOverride) {
		clientOverride.init(cfg.apiKey, initOptions);
		if (optedOutState) {
			clientOverride.opt_out_capturing();
		}
		clientOverride.register(baseSuperProps);
		clientReady = true;
		flushPendingOps();
		return true;
	}

	void import('posthog-js/dist/module.full.no-external.js')
		.then((mod) => {
			const client = (mod.default ?? mod.posthog) as unknown as PostHogClientLike;
			loadedClient = client;
			client.init(cfg.apiKey, initOptions);
			if (optedOutState) {
				client.opt_out_capturing();
			}
			client.register(baseSuperProps);
			clientReady = true;
			flushPendingOps();
		})
		.catch(() => {
			enabled = false;
			pendingOps = [];
		});

	return true;
}

export function syncAnalyticsSuperProperties(props: Partial<AnalyticsSuperProps>): void {
	if (!isAnalyticsEnabled()) return;
	const clean: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(props)) {
		if (v !== undefined) clean[k] = v;
	}
	if (Object.keys(clean).length > 0) {
		enqueueOrRun(() => {
			getClient()?.register(clean);
		});
	}
}

export function trackEvent(eventName: string, properties?: Record<string, unknown>): void {
	if (!isAnalyticsEnabled()) return;
	enqueueOrRun(() => {
		try {
			getClient()?.capture(eventName, properties);
		} catch {
			// Never let analytics break product behavior
		}
	});
}

export function identifyUser(
	userId: string,
	traits?: AnalyticsPersonTraits,
	onceTraits?: Record<string, unknown>
): void {
	if (!isAnalyticsEnabled() || optedOutState || !userId) return;
	const setProps: Record<string, unknown> = {};
	if (traits) {
		for (const [k, v] of Object.entries(traits)) {
			if (v !== undefined) setProps[k] = v;
		}
	}
	enqueueOrRun(() => {
		try {
			const client = getClient();
			if (!client || optedOutState) return;
			if (currentIdentifiedId !== userId) {
				currentIdentifiedId = userId;
				lastSyncedPersonProps = { ...setProps };
				client.identify(userId, setProps, onceTraits);
			} else {
				const changed = Object.entries(setProps).some(
					([k, v]) => lastSyncedPersonProps[k] !== v
				);
				const hasOnce = Boolean(onceTraits && Object.keys(onceTraits).length > 0);
				if (changed || hasOnce) {
					lastSyncedPersonProps = { ...lastSyncedPersonProps, ...setProps };
					if (typeof client.setPersonProperties === 'function') {
						client.setPersonProperties(setProps, onceTraits);
					} else {
						client.identify(userId, setProps, onceTraits);
					}
				}
			}
		} catch {
			// Ignore analytics errors
		}
	});
}

export function resetAnalyticsUser(): void {
	currentIdentifiedId = null;
	lastSyncedPersonProps = {};
	if (!isAnalyticsEnabled()) return;
	enqueueOrRun(() => {
		try {
			getClient()?.reset();
		} catch {
			// Ignore analytics errors
		}
	});
}

export function trackPageContext(
	pathname: string,
	extra?: Record<string, unknown>
): RouteContextInfo {
	const info = classifyRoute(pathname);
	if (!isAnalyticsEnabled() || optedOutState) return info;

	syncAnalyticsSuperProperties({
		route_group: info.route_group,
		active_category: info.category ?? null,
		active_track: info.track ?? null
	});

	const sig = `${info.path}`;
	if (sig !== lastPageviewSignature) {
		lastPageviewSignature = sig;
		trackEvent('page_context_viewed', {
			...info,
			...extra
		});
	}
	return info;
}

export function captureAnalyticsException(
	error: unknown,
	properties?: Record<string, unknown>
): void {
	if (!isAnalyticsEnabled()) return;
	enqueueOrRun(() => {
		try {
			getClient()?.captureException(error, properties);
		} catch {
			// Ignore analytics errors
		}
	});
}

export function getAnalyticsTracingHeaders(): Record<string, string> {
	if (!isAnalyticsEnabled() || optedOutState || !clientReady) return {};
	try {
		const client = getClient();
		if (!client) return {};
		const headers: Record<string, string> = {};
		const distinctId = client.get_distinct_id?.();
		const sessionId = client.get_session_id?.();
		if (distinctId) headers['X-POSTHOG-DISTINCT-ID'] = distinctId;
		if (sessionId) headers['X-POSTHOG-SESSION-ID'] = sessionId;
		return headers;
	} catch {
		return {};
	}
}

export function setAnalyticsOptOut(optOut: boolean): void {
	optedOutState = optOut;
	writeStoredOptOut(optOut);
	if (optOut) {
		pendingOps = [];
	}
	if (!initialized || !enabled) return;
	const applyOpt = () => {
		try {
			const client = getClient();
			if (!client) return;
			if (optOut) {
				client.opt_out_capturing();
			} else {
				client.opt_in_capturing();
				client.capture('analytics_opt_out_changed', { opted_out: false });
			}
		} catch {
			// Ignore
		}
	};
	if (clientReady && getClient()) {
		applyOpt();
	} else if (!optOut) {
		enqueueOrRun(applyOpt);
	}
}

export function isAnalyticsOptedOut(): boolean {
	if (optedOutState || readStoredOptOut()) return true;
	if (!initialized || !enabled || !clientReady) return false;
	try {
		return Boolean(getClient()?.has_opted_out_capturing());
	} catch {
		return false;
	}
}

export { DEFAULT_EU_INGEST, DEFAULT_US_INGEST };
