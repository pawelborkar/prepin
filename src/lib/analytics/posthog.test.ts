import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	_setPostHogClientForTests,
	captureAnalyticsException,
	classifyRoute,
	getAnalyticsTracingHeaders,
	identifyUser,
	initPostHog,
	isAnalyticsEnabled,
	isAnalyticsOptedOut,
	KEY_ANALYTICS_OPT_OUT,
	resetAnalyticsUser,
	resolvePostHogConfig,
	sanitizeAnalyticsUrl,
	sanitizePostHogEvent,
	setAnalyticsOptOut,
	syncAnalyticsSuperProperties,
	trackEvent,
	trackPageContext,
	type PostHogClientLike
} from '$lib/analytics/posthog';

function createMockClient() {
	let optedOut = false;
	const client: PostHogClientLike = {
		init: vi.fn(),
		capture: vi.fn(),
		identify: vi.fn(),
		reset: vi.fn(),
		register: vi.fn(),
		captureException: vi.fn(),
		get_distinct_id: vi.fn(() => 'github:42'),
		get_session_id: vi.fn(() => 'sess_abc123'),
		opt_out_capturing: vi.fn(() => {
			optedOut = true;
		}),
		opt_in_capturing: vi.fn(() => {
			optedOut = false;
		}),
		has_opted_out_capturing: vi.fn(() => optedOut),
		setPersonProperties: vi.fn()
	};
	return client;
}

describe('PostHog client analytics configuration & routing', () => {
	it('disables analytics when VITE_POSTHOG_KEY is empty', () => {
		const cfg = resolvePostHogConfig({ apiKey: '   ', isDev: false, isTauri: false });
		expect(cfg.enabled).toBe(false);
	});

	it('resolves first-party /ingest proxy in production web and direct US host in Vite dev', () => {
		const prodWeb = resolvePostHogConfig({
			apiKey: 'phc_test',
			apiHost: '',
			isDev: false,
			isTauri: false
		});
		expect(prodWeb.enabled).toBe(true);
		expect(prodWeb.apiHost).toBe('/ingest');
		expect(prodWeb.uiHost).toBe('https://us.posthog.com');
		expect(prodWeb.runtime).toBe('web');

		const devWeb = resolvePostHogConfig({
			apiKey: 'phc_test',
			apiHost: '',
			isDev: true,
			isTauri: false
		});
		expect(devWeb.apiHost).toBe('https://us.i.posthog.com');
	});

	it('resolves Tauri proxy URL from VITE_API_BASE_URL and derives EU uiHost', () => {
		const tauri = resolvePostHogConfig({
			apiKey: 'phc_test',
			apiHost: '/ingest',
			apiBaseUrl: 'https://prepin.pawel.in/',
			isDev: false,
			isTauri: true
		});
		expect(tauri.apiHost).toBe('https://prepin.pawel.in/ingest');
		expect(tauri.runtime).toBe('tauri');

		const eu = resolvePostHogConfig({
			apiKey: 'phc_test',
			apiHost: 'https://eu.i.posthog.com',
			isDev: false,
			isTauri: false
		});
		expect(eu.uiHost).toBe('https://eu.posthog.com');
	});

	it('classifies all Prepin route groups cleanly', () => {
		expect(classifyRoute('/')).toEqual({
			path: '/',
			route_group: 'index',
			category: 'all-dsa',
			track: 'short'
		});
		expect(classifyRoute('/frontend')).toEqual({
			path: '/frontend',
			route_group: 'category',
			category: 'all',
			track: 'short'
		});
		expect(classifyRoute('/blind-75/')).toEqual({
			path: '/blind-75',
			route_group: 'category',
			category: 'blind75',
			track: 'short'
		});
		expect(classifyRoute('/python')).toEqual({
			path: '/python',
			route_group: 'category',
			category: 'python',
			track: 'long'
		});
		expect(classifyRoute('/questions/two-sum')).toEqual({
			path: '/questions/two-sum',
			route_group: 'question',
			slug: 'two-sum'
		});
		expect(classifyRoute('/patterns/sliding-window')).toEqual({
			path: '/patterns/sliding-window',
			route_group: 'pattern',
			slug: 'sliding-window'
		});
		expect(classifyRoute('/data-structures/trie')).toEqual({
			path: '/data-structures/trie',
			route_group: 'data_structure',
			slug: 'trie'
		});
		expect(classifyRoute('/dashboard')).toEqual({
			path: '/dashboard',
			route_group: 'dashboard'
		});
		expect(classifyRoute('/notes')).toEqual({
			path: '/notes',
			route_group: 'notes'
		});
	});

	it('redacts sensitive query parameters without touching safe URLs', () => {
		expect(sanitizeAnalyticsUrl('https://prepin.pawel.in/questions?q=bfs')).toBe(
			'https://prepin.pawel.in/questions?q=bfs'
		);
		expect(
			sanitizeAnalyticsUrl('https://prepin.pawel.in/?ticket=secret123&code=oauthcode&auth_ok=github')
		).toBe('https://prepin.pawel.in/?ticket=%5Bredacted%5D&code=%5Bredacted%5D&auth_ok=github');

		const sanitized = sanitizePostHogEvent({
			properties: {
				$current_url: 'https://prepin.pawel.in/?token=abc&state=xyz',
				$referrer: 'https://github.com/login?code=1234',
				category: 'dsa'
			}
		});
		expect(sanitized?.properties?.$current_url).toBe(
			'https://prepin.pawel.in/?token=%5Bredacted%5D&state=%5Bredacted%5D'
		);
		expect(sanitized?.properties?.$referrer).toBe('https://github.com/login?code=%5Bredacted%5D');
		expect(sanitized?.properties?.category).toBe('dsa');
	});
});

describe('PostHog client wrapper lifecycle & tracking', () => {
	const origWindow = globalThis.window;

	function makeStorageMock(initial: Record<string, string> = {}) {
		const map = new Map<string, string>(Object.entries(initial));
		return {
			getItem: (k: string) => map.get(k) ?? null,
			setItem: (k: string, v: string) => {
				map.set(k, v);
			},
			removeItem: (k: string) => {
				map.delete(k);
			}
		};
	}

	beforeEach(() => {
		(globalThis as Record<string, unknown>).window = {
			location: { host: 'prepin.pawel.in', pathname: '/dashboard' },
			localStorage: makeStorageMock()
		};
	});

	afterEach(() => {
		_setPostHogClientForTests(null);
		if (origWindow === undefined) {
			delete (globalThis as Record<string, unknown>).window;
		} else {
			(globalThis as Record<string, unknown>).window = origWindow;
		}
	});

	it('initializes with strict CSP / no-external settings, identifies once per user, and tracks events', () => {
		const mock = createMockClient();
		_setPostHogClientForTests(mock);

		const ok = initPostHog({
			appVersion: '1.0.0',
			forceConfig: {
				enabled: true,
				apiKey: 'phc_test_123',
				apiHost: '/ingest',
				uiHost: 'https://us.posthog.com',
				runtime: 'web'
			}
		});
		expect(ok).toBe(true);
		expect(isAnalyticsEnabled()).toBe(true);
		expect(mock.init).toHaveBeenCalledWith(
			'phc_test_123',
			expect.objectContaining({
				api_host: '/ingest',
				disable_external_dependency_loading: true,
				capture_pageview: 'history_change',
				capture_pageleave: true,
				capture_exceptions: true,
				person_profiles: 'identified_only',
				persistence: 'localStorage',
				opt_out_capturing_by_default: false
			})
		);

		identifyUser('github:42', { auth_provider: 'github', notes_count: 3 });
		identifyUser('github:42', { auth_provider: 'github', notes_count: 3 });
		identifyUser('github:42', { notes_count: 4 });
		expect(mock.identify).toHaveBeenCalledTimes(1);
		expect(mock.setPersonProperties).toHaveBeenCalledTimes(1);
		expect(mock.setPersonProperties).toHaveBeenCalledWith({ notes_count: 4 }, undefined);

		syncAnalyticsSuperProperties({ theme_preference: 'dark', is_authenticated: true });
		expect(mock.register).toHaveBeenCalledWith({ theme_preference: 'dark', is_authenticated: true });

		trackEvent('srs_card_reviewed', { grade: 3, category: 'dsa' });
		expect(mock.capture).toHaveBeenCalledWith('srs_card_reviewed', { grade: 3, category: 'dsa' });

		trackPageContext('/blind-75', { due_count: 5 });
		trackPageContext('/blind-75', { due_count: 5 });
		expect(mock.capture).toHaveBeenCalledWith(
			'page_context_viewed',
			expect.objectContaining({ route_group: 'category', category: 'blind75', due_count: 5 })
		);

		captureAnalyticsException(new Error('Boom'), { source: 'test' });
		expect(mock.captureException).toHaveBeenCalledTimes(1);

		expect(getAnalyticsTracingHeaders()).toEqual({
			'X-POSTHOG-DISTINCT-ID': 'github:42',
			'X-POSTHOG-SESSION-ID': 'sess_abc123'
		});

		setAnalyticsOptOut(true);
		expect(isAnalyticsOptedOut()).toBe(true);
		setAnalyticsOptOut(false);
		expect(isAnalyticsOptedOut()).toBe(false);

		resetAnalyticsUser();
		expect(mock.reset).toHaveBeenCalledTimes(1);
	});

	it('respects stored opt-out across init, suppresses capture/headers, and resumes on opt-in', () => {
		(globalThis as Record<string, unknown>).window = {
			location: { host: 'prepin.pawel.in', pathname: '/' },
			localStorage: makeStorageMock({ [KEY_ANALYTICS_OPT_OUT]: '1' })
		};

		const mock = createMockClient();
		_setPostHogClientForTests(mock);

		initPostHog({
			appVersion: '1.0.0',
			forceConfig: {
				enabled: true,
				apiKey: 'phc_test_123',
				apiHost: '/ingest',
				uiHost: 'https://us.posthog.com',
				runtime: 'web'
			}
		});

		expect(isAnalyticsOptedOut()).toBe(true);
		expect(mock.init).toHaveBeenCalledWith(
			'phc_test_123',
			expect.objectContaining({
				persistence: 'localStorage',
				opt_out_capturing_by_default: true
			})
		);
		expect(mock.opt_out_capturing).toHaveBeenCalledTimes(1);

		trackEvent('question_completion_toggled', { completed: true });
		trackPageContext('/dsa');
		identifyUser('google:99', { streak_days: 5 });
		expect(mock.capture).not.toHaveBeenCalled();
		expect(mock.identify).not.toHaveBeenCalled();
		expect(getAnalyticsTracingHeaders()).toEqual({});

		setAnalyticsOptOut(false);
		expect(isAnalyticsOptedOut()).toBe(false);
		expect(mock.opt_in_capturing).toHaveBeenCalledTimes(1);
		expect(mock.capture).toHaveBeenCalledWith('analytics_opt_out_changed', { opted_out: false });

		trackEvent('srs_card_reviewed', { suspect_speed: false });
		expect(mock.capture).toHaveBeenCalledWith('srs_card_reviewed', { suspect_speed: false });
	});
});
