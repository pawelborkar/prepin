import { describe, expect, it, vi } from 'vitest';
import worker from '../../functions/_entry.js';

function createMockAssets(status = 200, body = 'asset-ok') {
	return {
		fetch: vi.fn(async (req: Request) => {
			const url = new URL(req.url);
			if (url.pathname.startsWith('/api/')) {
				return new Response('Not Found', { status: 404 });
			}
			return new Response(body, { status });
		})
	};
}

describe('Cloudflare Workers entrypoint (functions/_entry.js)', () => {
	it('routes /api/auth/me through API middleware with security headers', async () => {
		const assets = createMockAssets();
		const res = await worker.fetch(
			new Request('https://prepin.pawel.in/api/auth/me'),
			{ ASSETS: assets },
			{ waitUntil: () => {} }
		);

		expect(res.status).toBe(200);
		expect(res.headers.get('X-Frame-Options')).toBe('DENY');
		expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(await res.json()).toMatchObject({ authenticated: false, user: null });
		expect(assets.fetch).not.toHaveBeenCalled();
	});

	it('enforces middleware CSRF protection on state-changing /api/* routes', async () => {
		const assets = createMockAssets();
		const res = await worker.fetch(
			new Request('https://prepin.pawel.in/api/sync', {
				method: 'POST',
				headers: {
					Origin: 'https://evil.example',
					'Content-Type': 'application/json'
				},
				body: '{}'
			}),
			{ ASSETS: assets },
			{ waitUntil: () => {} }
		);

		expect(res.status).toBe(403);
		expect(res.headers.get('X-Frame-Options')).toBe('DENY');
		expect(assets.fetch).not.toHaveBeenCalled();
	});

	it('falls back to ASSETS for unknown /api/* paths and method mismatches while keeping API headers', async () => {
		const assets = createMockAssets();

		const unknownRes = await worker.fetch(
			new Request('https://prepin.pawel.in/api/nonexistent'),
			{ ASSETS: assets },
			{ waitUntil: () => {} }
		);
		expect(unknownRes.status).toBe(404);
		expect(unknownRes.headers.get('X-Frame-Options')).toBe('DENY');

		const wrongMethodRes = await worker.fetch(
			new Request('https://prepin.pawel.in/api/auth/logout', { method: 'GET' }),
			{ ASSETS: assets },
			{ waitUntil: () => {} }
		);
		expect(wrongMethodRes.status).toBe(404);
		expect(wrongMethodRes.headers.get('X-Frame-Options')).toBe('DENY');
		expect(assets.fetch).toHaveBeenCalledTimes(2);
	});

	it('routes /ingest and /ingest/* to the PostHog ingest proxy without hitting ASSETS', async () => {
		const assets = createMockAssets();

		for (const path of ['/ingest', '/ingest/e/']) {
			const res = await worker.fetch(
				new Request(`https://prepin.pawel.in${path}`, {
					method: 'OPTIONS',
					headers: { Origin: 'https://prepin.pawel.in' }
				}),
				{ ASSETS: assets },
				{ waitUntil: () => {} }
			);
			expect(res.status).toBe(204);
			expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://prepin.pawel.in');
		}
		expect(assets.fetch).not.toHaveBeenCalled();
	});

	it('serves non-API, non-ingest requests via env.ASSETS', async () => {
		const assets = createMockAssets(200, '<html>ok</html>');
		const res = await worker.fetch(
			new Request('https://prepin.pawel.in/questions'),
			{ ASSETS: assets },
			{ waitUntil: () => {} }
		);

		expect(res.status).toBe(200);
		expect(await res.text()).toBe('<html>ok</html>');
		expect(assets.fetch).toHaveBeenCalledTimes(1);
	});
});
