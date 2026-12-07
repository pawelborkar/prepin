import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	_setPostHogFactoryForTests,
	captureServerEvent,
	captureServerException,
	extractClientTracingHeaders,
	getPostHogServerConfig
} from '../../functions/_lib/posthog.js';
import { handleIngestProxy, resolveProxyTarget } from '../../functions/ingest/[[path]].js';

describe('PostHog Cloudflare reverse proxy (/ingest/*)', () => {
	it('routes ingest vs static assets for US and EU PostHog hosts', () => {
		expect(resolveProxyTarget({}, '/e/')).toBe('https://us.i.posthog.com');
		expect(resolveProxyTarget({}, '/static/array.js')).toBe('https://us-assets.i.posthog.com');
		expect(resolveProxyTarget({ POSTHOG_HOST: 'https://eu.i.posthog.com' }, '/batch/')).toBe(
			'https://eu.i.posthog.com'
		);
		expect(
			resolveProxyTarget({ POSTHOG_HOST: 'https://eu.i.posthog.com' }, '/array/phc_test/config.js')
		).toBe('https://eu-assets.i.posthog.com');
	});

	it('strips session cookies, preserves CF-Connecting-IP, and handles Tauri CORS preflight', async () => {
		const preflight = await handleIngestProxy({
			request: new Request('https://prepin.pawel.in/ingest/e/', {
				method: 'OPTIONS',
				headers: { Origin: 'tauri://localhost' }
			}),
			env: {}
		});
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('tauri://localhost');

		const evilPreflight = await handleIngestProxy({
			request: new Request('https://prepin.pawel.in/ingest/e/', {
				method: 'OPTIONS',
				headers: { Origin: 'https://evil.example.com' }
			}),
			env: {}
		});
		expect(evilPreflight.headers.get('Access-Control-Allow-Origin')).toBeNull();

		let capturedUrl = '';
		let capturedHeaders: Headers | null = null;
		const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
			capturedUrl = String(url);
			capturedHeaders = new Headers(init?.headers);
			return new Response(JSON.stringify({ status: 1 }), {
				status: 200,
				headers: {
					'Content-Type': 'application/json',
					'Set-Cookie': 'upstream_cookie=bad'
				}
			});
		}) as unknown as typeof fetch;

		const res = await handleIngestProxy({
			request: new Request('https://prepin.pawel.in/ingest/e/?ip=1', {
				method: 'POST',
				headers: {
					Origin: 'https://prepin.pawel.in',
					Cookie: 'os_session=super_secret_jwt',
					'CF-Connecting-IP': '203.0.113.9',
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({ event: '$pageview' })
			}),
			env: {},
			fetchImpl
		});

		expect(res.status).toBe(200);
		expect(capturedUrl).toBe('https://us.i.posthog.com/e/?ip=1');
		expect(capturedHeaders!.get('cookie')).toBeNull();
		expect(capturedHeaders!.get('origin')).toBeNull();
		expect(capturedHeaders!.get('x-forwarded-for')).toBe('203.0.113.9');
		expect(res.headers.get('set-cookie')).toBeNull();
		expect(res.headers.get('cache-control')).toBe('no-store');
	});
});

describe('Server-side PostHog helper (posthog-node/edge)', () => {
	afterEach(() => {
		_setPostHogFactoryForTests(null);
	});

	it('is a safe no-op when POSTHOG_API_KEY is not configured', async () => {
		expect(getPostHogServerConfig({})).toEqual({
			enabled: false,
			apiKey: '',
			host: 'https://us.i.posthog.com'
		});
		await expect(
			captureServerEvent({ request: new Request('https://prepin.pawel.in/api/sync'), env: {} }, {
				distinctId: 'github:1',
				event: 'api_sync_completed'
			})
		).resolves.toBeUndefined();
	});

	it('extracts tracing headers, binds waitUntil, and captures events & exceptions', async () => {
		const capture = vi.fn();
		const captureException = vi.fn();
		const flush = vi.fn(async () => {});
		const on = vi.fn();
		let capturedOptions: Record<string, any> = {};

		_setPostHogFactoryForTests((_key, opts) => {
			capturedOptions = opts;
			return { capture, captureException, flush, on };
		});

		const waitUntil = vi.fn();
		const req = new Request('https://prepin.pawel.in/api/sync', {
			headers: {
				'X-POSTHOG-DISTINCT-ID': 'anon_client_id',
				'X-POSTHOG-SESSION-ID': 'sess_999',
				'CF-Connecting-IP': '198.51.100.7'
			}
		});

		expect(extractClientTracingHeaders(req)).toEqual({
			distinctId: 'anon_client_id',
			sessionId: 'sess_999',
			ip: '198.51.100.7'
		});

		await captureServerEvent(
			{ request: req, env: { POSTHOG_API_KEY: 'phc_srv_123' }, waitUntil },
			{
				distinctId: 'github:77',
				event: 'api_sync_completed',
				properties: { mode: 'merge', applied_notes: 2 }
			}
		);

		expect(capturedOptions.flushAt).toBe(1);
		expect(capturedOptions.flushInterval).toBe(0);
		expect(typeof capturedOptions.waitUntil).toBe('function');
		expect(flush).not.toHaveBeenCalled();
		expect(capture).toHaveBeenCalledWith({
			distinctId: 'github:77',
			event: 'api_sync_completed',
			properties: {
				runtime_env: 'cloudflare-pages',
				$session_id: 'sess_999',
				$ip: '198.51.100.7',
				mode: 'merge',
				applied_notes: 2
			}
		});

		// Without waitUntil (e.g. unit test / fallback), flush() is awaited
		await captureServerException(
			{ request: req, env: { POSTHOG_API_KEY: 'phc_srv_123' } },
			new Error('D1 failed'),
			{ properties: { endpoint: '/api/sync' } }
		);
		expect(captureException).toHaveBeenCalledWith(
			expect.any(Error),
			'anon_client_id',
			expect.objectContaining({
				runtime_env: 'cloudflare-pages',
				$session_id: 'sess_999',
				endpoint: '/api/sync'
			})
		);
		expect(flush).toHaveBeenCalledTimes(1);
	});
});
