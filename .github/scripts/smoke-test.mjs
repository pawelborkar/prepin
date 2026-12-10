#!/usr/bin/env node
/**
 * Post-deploy HTTP smoke test for Cloudflare Pages deployments (static routes + Pages Functions).
 * Usage: node .github/scripts/smoke-test.mjs <base-url>
 */

const rawBaseUrl = process.argv[2];
if (!rawBaseUrl) {
	console.error('Usage: smoke-test.mjs <base-url>');
	process.exit(1);
}

const baseUrl = rawBaseUrl.replace(/\/+$/, '');
const MAX_ATTEMPTS = Number(process.env.SMOKE_MAX_ATTEMPTS || 8);
const RETRY_DELAY_MS = Number(process.env.SMOKE_RETRY_DELAY_MS || 4000);
const REQUEST_TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 10000);

/** @type {Array<{ path: string; validate: (body: string, contentType: string) => string | null }>} */
const CHECKS = [
	{
		path: '/',
		validate: (body, contentType) => {
			if (!contentType.includes('text/html')) return `Expected text/html, got "${contentType}"`;
			if (!/<html[\s>]/i.test(body)) return 'Missing <html tag in root response';
			return null;
		}
	},
	{
		path: '/questions',
		validate: (body, contentType) => {
			if (!contentType.includes('text/html')) return `Expected text/html, got "${contentType}"`;
			if (!/<html[\s>]/i.test(body)) return 'Missing <html tag in /questions response';
			return null;
		}
	},
	{
		path: '/sitemap.xml',
		validate: (body, contentType) => {
			if (!contentType.includes('xml')) return `Expected XML content-type, got "${contentType}"`;
			if (!body.includes('<urlset')) return 'Missing <urlset in /sitemap.xml';
			return null;
		}
	},
	{
		path: '/api/auth/me',
		validate: (body, contentType) => {
			if (!contentType.includes('application/json')) {
				return `Expected application/json, got "${contentType}"`;
			}
			let parsed;
			try {
				parsed = JSON.parse(body);
			} catch (err) {
				return `Invalid JSON from /api/auth/me: ${err instanceof Error ? err.message : String(err)}`;
			}
			if (typeof parsed.authenticated !== 'boolean') {
				return 'Expected boolean "authenticated" field in /api/auth/me response';
			}
			return null;
		}
	}
];

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(check) {
	const url = `${baseUrl}${check.path}`;
	let lastError = 'Unknown error';

	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		try {
			const res = await fetch(url, {
				redirect: 'follow',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				headers: { 'User-Agent': 'prepin-ci-smoke-test/1.0' }
			});

			const body = await res.text();
			const contentType = (res.headers.get('content-type') || '').toLowerCase();

			if (res.status !== 200) {
				lastError = `HTTP ${res.status} from ${url}`;
			} else {
				const validationError = check.validate(body, contentType);
				if (!validationError) {
					console.log(`PASS ${check.path} (HTTP 200, attempt ${attempt}/${MAX_ATTEMPTS})`);
					return;
				}
				lastError = `${check.path}: ${validationError}`;
			}
		} catch (err) {
			lastError = `${url}: ${err instanceof Error ? err.message : String(err)}`;
		}

		if (attempt < MAX_ATTEMPTS) {
			console.log(`RETRY ${check.path} (${attempt}/${MAX_ATTEMPTS}): ${lastError}`);
			await sleep(RETRY_DELAY_MS);
		}
	}

	throw new Error(`Smoke check failed for ${check.path} after ${MAX_ATTEMPTS} attempts: ${lastError}`);
}

async function main() {
	console.log(`Running smoke tests against ${baseUrl}...`);
	for (const check of CHECKS) {
		await fetchWithRetry(check);
	}
	console.log(`All ${CHECKS.length} smoke checks passed for ${baseUrl}.`);
}

main().catch((err) => {
	console.error(err instanceof Error ? err.message : String(err));
	process.exit(1);
});
