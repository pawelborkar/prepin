import { describe, expect, it } from 'vitest';
import {
	getSessionSecret,
	readCookie,
	sanitizeAvatarUrl,
	signSessionToken,
	signTauriAuthTicket,
	verifySessionToken,
	verifyTauriAuthTicket
} from '../../functions/_lib/session.js';
import {
	applyApiSecurityHeaders,
	enforceCsrfProtection,
	enforceRateLimit,
	readJsonBodyWithLimit
} from '../../functions/_lib/security.js';
import { clampClientTimestamp, onRequestPost as syncPost } from '../../functions/api/sync.js';
import { onRequestGet as accSummaryGet } from '../../functions/api/accountability/summary.js';
import { onRequestPost as accOptInPost } from '../../functions/api/accountability/opt-in.js';
import { onRequestPost as accCreatePactPost } from '../../functions/api/accountability/pacts.js';
import { onRequestPost as accJoinPactPost } from '../../functions/api/accountability/pacts/join.js';
import { onRequestPost as exchangePost } from '../../functions/api/auth/exchange.js';
import { onRequestPost as logoutPost } from '../../functions/api/auth/logout.js';
import { onRequest as apiMiddleware } from '../../functions/_middleware.js';
import {
	buildAnkiTsvExport,
	isValidSnapshot,
	mergeLocalStorageKey
} from '$lib/sync/backup';
import { buildOAuthStartUrl, parseDeepLinkAuthUrl } from '$lib/sync/d1Sync';
import { safeExternalUrl } from '$lib/markdown/render';
import { sanitizeHljsMarkup } from '$lib/markdown/highlight';

const TEST_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';

function createMockDb(initialUser = { id: 'github:1', login: 'pawel', sync_seq: 3, session_version: 1 }) {
	const users = new Map<string, any>([[initialUser.id, { ...initialUser }]]);
	const usedTickets = new Set<string>();

	const prepare = (sql: string) => {
		let args: any[] = [];
		const stmt = {
			bind(...bound: any[]) {
				args = bound;
				return stmt;
			},
			async first() {
				if (sql.includes('SELECT id, login, name, avatar_url, sync_seq, session_version FROM users')) {
					return users.get(args[0]) ?? null;
				}
				if (sql.includes('UPDATE users SET sync_seq = sync_seq + 1')) {
					const u = users.get(args[1]);
					if (!u) return null;
					u.sync_seq += 1;
					return { sync_seq: u.sync_seq };
				}
				return null;
			},
			async run() {
				if (sql.includes('INSERT OR IGNORE INTO used_auth_tickets')) {
					const jti = args[0];
					if (usedTickets.has(jti)) {
						return { meta: { changes: 0 } };
					}
					usedTickets.add(jti);
					return { meta: { changes: 1 } };
				}
				if (sql.includes('UPDATE users SET session_version = session_version + 1')) {
					const u = users.get(args[1]);
					if (u) u.session_version += 1;
					return { meta: { changes: u ? 1 : 0 } };
				}
				return { meta: { changes: 0 } };
			}
		};
		return stmt;
	};

	return {
		users,
		usedTickets,
		prepare,
		async batch(stmts: any[]) {
			return Promise.all(stmts.map((s) => s.run()));
		}
	};
}

describe('Session, Secret Separation & Token Hardening', () => {
	it('requires a dedicated 32+ char SESSION_SECRET and never falls back to OAuth secrets', () => {
		expect(
			getSessionSecret({
				GITHUB_CLIENT_SECRET: TEST_SECRET,
				GOOGLE_CLIENT_SECRET: TEST_SECRET
			})
		).toBe('');
		expect(getSessionSecret({ SESSION_SECRET: 'too-short-secret' })).toBe('');
		expect(getSessionSecret({ SESSION_SECRET: TEST_SECRET })).toBe(TEST_SECRET);
	});

	it('signs and verifies session JWTs with issuer, audience, and session version', async () => {
		const token = await signSessionToken(
			{ uid: 'github:1', login: 'pawel', provider: 'github', ver: 2 },
			TEST_SECRET
		);
		const verified = await verifySessionToken(`os_session=${token}`, TEST_SECRET);
		expect(verified).not.toBeNull();
		expect(verified?.uid).toBe('github:1');
		expect(verified?.ver).toBe(2);

		// A Tauri auth ticket must never verify as a session token (purpose & audience isolation)
		const ticket = await signTauriAuthTicket(
			{ uid: 'github:1', login: 'pawel', provider: 'github' },
			TEST_SECRET
		);
		expect(await verifySessionToken(`os_session=${ticket}`, TEST_SECRET)).toBeNull();
		expect(await verifyTauriAuthTicket(token, TEST_SECRET)).toBeNull();
	});

	it('enforces single-use Tauri auth tickets and server-side logout revocation', async () => {
		const db = createMockDb();
		const env = { DB: db, SESSION_SECRET: TEST_SECRET };
		const ticket = await signTauriAuthTicket(
			{ uid: 'github:1', login: 'pawel', provider: 'github' },
			TEST_SECRET
		);

		const req1 = new Request('https://prepin.pawel.in/api/auth/exchange', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ticket })
		});
		const res1 = await exchangePost({ request: req1, env });
		expect(res1.status).toBe(200);
		const setCookie = res1.headers.get('Set-Cookie') ?? '';
		const sessionMatch = setCookie.match(/os_session=([^;]+)/);
		expect(sessionMatch).not.toBeNull();
		const sessionCookie = `os_session=${sessionMatch![1]}`;

		// Replaying the same ticket must fail with 401
		const req2 = new Request('https://prepin.pawel.in/api/auth/exchange', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ticket })
		});
		const res2 = await exchangePost({ request: req2, env });
		expect(res2.status).toBe(401);

		// Logout increments session_version, invalidating the previously issued JWT
		const logoutRes = await logoutPost({
			request: new Request('https://prepin.pawel.in/api/auth/logout', {
				method: 'POST',
				headers: { Cookie: sessionCookie }
			}),
			env
		});
		expect(logoutRes.status).toBe(200);
		expect(db.users.get('github:1').session_version).toBe(2);

		const postLogoutSync = await syncPost({
			request: new Request('https://prepin.pawel.in/api/sync', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
				body: JSON.stringify({ mode: 'merge', since: 0 })
			}),
			env
		});
		expect(postLogoutSync.status).toBe(401);
	});

	it('sanitizes avatar URLs and guards readCookie against oversized values', () => {
		expect(sanitizeAvatarUrl('https://avatars.githubusercontent.com/u/1?v=4')).toBe(
			'https://avatars.githubusercontent.com/u/1?v=4'
		);
		expect(sanitizeAvatarUrl('http://insecure.example/a.png')).toBe('');
		expect(sanitizeAvatarUrl('javascript:alert(1)')).toBe('');
		expect(readCookie(`os_session=${'a'.repeat(5000)}`, 'os_session')).toBeNull();
	});
});

describe('CSRF Protection, Rate Limiting & API Security Headers', () => {
	it('blocks cross-site requests and untrusted Origins while permitting native Tauri JSON calls', () => {
		const crossSite = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: {
				'Sec-Fetch-Site': 'cross-site',
				Origin: 'https://evil.example',
				'Content-Type': 'application/json'
			}
		});
		expect(enforceCsrfProtection(crossSite, {})?.status).toBe(403);

		const badOrigin = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: {
				Origin: 'https://evil.example',
				'Content-Type': 'application/json'
			}
		});
		expect(enforceCsrfProtection(badOrigin, {})?.status).toBe(403);

		const formPost = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: {
				Origin: 'https://prepin.pawel.in',
				'Content-Type': 'application/x-www-form-urlencoded'
			}
		});
		expect(enforceCsrfProtection(formPost, {})?.status).toBe(415);

		const tauriCall = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' }
		});
		expect(enforceCsrfProtection(tauriCall, {})).toBeNull();
	});

	it('enforces byte limits and strips prototype-pollution keys during JSON parsing', async () => {
		const bigReq = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ data: 'x'.repeat(2000) })
		});
		const bigRes = await readJsonBodyWithLimit(bigReq, 512);
		expect(bigRes.error?.status).toBe(413);

		const pollutedReq = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{"ok":true,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1}}}'
		});
		const parsed = await readJsonBodyWithLimit(pollutedReq, 4096);
		expect(parsed.data?.ok).toBe(true);
		expect(Object.prototype.hasOwnProperty.call(parsed.data, '__proto__')).toBe(false);
		expect(Object.prototype.hasOwnProperty.call(parsed.data.nested, 'constructor')).toBe(false);
		expect(({} as any).polluted).toBeUndefined();
	});

	it('returns 429 on rate limit failure and applies security headers preserving cookies', async () => {
		const blocked = await enforceRateLimit(
			{ RL_AUTH: { limit: async () => ({ success: false }) } },
			'RL_AUTH',
			'1.2.3.4'
		);
		expect(blocked?.status).toBe(429);
		expect(blocked?.headers.get('Retry-After')).toBe('60');

		const headers = new Headers();
		headers.append('Set-Cookie', 'a=1; HttpOnly');
		headers.append('Set-Cookie', 'b=2; HttpOnly');
		const secured = applyApiSecurityHeaders(new Response('ok', { status: 200, headers }));
		expect(secured.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(secured.headers.get('X-Frame-Options')).toBe('DENY');
		expect(secured.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
		expect(secured.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
		expect(secured.headers.get('Permissions-Policy')).toContain('camera=()');
		expect(secured.headers.getSetCookie()).toHaveLength(2);
	});

	it('aborts streamed chunked payloads over maxBytes early without reading remaining chunks', async () => {
		let pulled = 0;
		const stream = new ReadableStream<Uint8Array>({
			pull(controller) {
				pulled += 1;
				controller.enqueue(new Uint8Array(300).fill(97));
			}
		});
		const req = new Request('https://prepin.pawel.in/api/sync', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: stream,
			// @ts-expect-error Node Request requires duplex for ReadableStream bodies
			duplex: 'half'
		});
		const res = await readJsonBodyWithLimit(req, 512);
		expect(res.error?.status).toBe(413);
		expect(pulled).toBe(2);
	});

	it('enforces RL_AUTH on pact join/create, RL_SYNC on fallback /api/*, and catches unhandled errors cleanly', async () => {
		const calls: Array<{ binding: string; key: string }> = [];
		const makeEnv = (blockBinding?: 'RL_AUTH' | 'RL_SYNC') => ({
			RL_AUTH: {
				limit: async ({ key }: { key: string }) => {
					calls.push({ binding: 'RL_AUTH', key });
					return { success: blockBinding !== 'RL_AUTH' };
				}
			},
			RL_SYNC: {
				limit: async ({ key }: { key: string }) => {
					calls.push({ binding: 'RL_SYNC', key });
					return { success: blockBinding !== 'RL_SYNC' };
				}
			}
		});

		const joinBlocked = await apiMiddleware({
			request: new Request('https://prepin.pawel.in/api/accountability/pacts/join', {
				method: 'POST',
				headers: {
					Origin: 'https://prepin.pawel.in',
					'Content-Type': 'application/json',
					'CF-Connecting-IP': '1.2.3.4'
				},
				body: '{}'
			}),
			env: makeEnv('RL_AUTH'),
			next: async () => new Response('should-not-run')
		});
		expect(joinBlocked.status).toBe(429);
		expect(calls[0]).toEqual({
			binding: 'RL_AUTH',
			key: 'auth:1.2.3.4:/api/accountability/pacts/join'
		});

		const unknownBlocked = await apiMiddleware({
			request: new Request('https://prepin.pawel.in/api/unknown-probe', {
				method: 'GET',
				headers: { 'CF-Connecting-IP': '5.6.7.8' }
			}),
			env: makeEnv('RL_SYNC'),
			next: async () => new Response('should-not-run')
		});
		expect(unknownBlocked.status).toBe(429);
		expect(calls[1]).toEqual({
			binding: 'RL_SYNC',
			key: 'ip:5.6.7.8:/api/unknown-probe'
		});

		const errorSpy = console.error;
		const logged: string[] = [];
		console.error = (msg?: unknown) => logged.push(String(msg));
		try {
			const errRes = await apiMiddleware({
				request: new Request('https://prepin.pawel.in/api/auth/me', {
					headers: { 'CF-Connecting-IP': '9.9.9.9' }
				}),
				env: makeEnv(),
				next: async () => {
					throw new Error('boom');
				}
			});
			expect(errRes.status).toBe(500);
			expect(errRes.headers.get('X-Frame-Options')).toBe('DENY');
			expect(await errRes.json()).toEqual({ error: 'Internal server error.' });
			expect(logged[0]).toContain('"event":"api_unhandled_error"');
		} finally {
			console.error = errorSpy;
		}
	});
});

describe('Sync Validation, Backup Safety & XSS Defenses', () => {
	it('clamps future timestamps and rejects disallowed KV keys on /api/sync', async () => {
		const now = 1_700_000_000_000;
		expect(clampClientTimestamp(9_999_999_999_999, now)).toBe(now + 5 * 60_000);
		expect(clampClientTimestamp(-5, now)).toBe(now);

		const db = createMockDb();
		const token = await signSessionToken(
			{ uid: 'github:1', login: 'pawel', provider: 'github', ver: 1 },
			TEST_SECRET
		);
		const badKvRes = await syncPost({
			request: new Request('https://prepin.pawel.in/api/sync', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Cookie: `os_session=${token}`
				},
				body: JSON.stringify({
					mode: 'merge',
					since: 0,
					kv: [{ key: 'arbitrary_injected_key', value: { x: 1 }, updatedAt: now }]
				})
			}),
			env: { DB: db, SESSION_SECRET: TEST_SECRET }
		});
		expect(badKvRes.status).toBe(400);
	});

	it('prevents prototype pollution in mergeLocalStorageKey and validates snapshot items', () => {
		const malicious = JSON.parse('{"__proto__":{"polluted":true},"q1":true}');
		const merged = mergeLocalStorageKey('cr-roadmap-checks-v1', {}, malicious) as Record<
			string,
			boolean
		>;
		expect(merged.q1).toBe(true);
		expect(Object.prototype.hasOwnProperty.call(merged, '__proto__')).toBe(false);
		expect(({} as any).polluted).toBeUndefined();

		expect(
			isValidSnapshot({
				version: 2,
				exportedAt: 1,
				localStorage: {},
				notes: [{ key: 'n1', markdown: 123, updatedAt: 1 }],
				cards: [],
				revlogs: []
			})
		).toBe(false);
	});

	it('escapes HTML in Anki TSV exports, blocks unsafe URLs, and sanitizes SSR highlight markup', () => {
		const tsv = buildAnkiTsvExport(
			[
				{
					key: 'c1',
					page: 'js',
					category: 'core',
					title: '<img src=x onerror=alert(1)>',
					front: 'Front',
					back: 'Back <script>alert(1)</script>',
					card: {
						due: new Date().toISOString(),
						stability: 1,
						difficulty: 5,
						elapsed_days: 0,
						scheduled_days: 1,
						learning_steps: 0,
						reps: 0,
						lapses: 0,
						state: 0
					},
					suspended: false,
					createdAt: 1,
					updatedAt: 1
				}
			],
			new Map()
		);
		expect(tsv).not.toContain('<img');
		expect(tsv).not.toContain('<script>');
		expect(tsv).toContain('&lt;img');

		expect(safeExternalUrl('https://developer.mozilla.org/en-US/')).toBe(
			'https://developer.mozilla.org/en-US/'
		);
		expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
		expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();

		const ssrSafe = sanitizeHljsMarkup(
			'<span class="hljs-keyword">const</span><img src=x onerror=alert(1)>'
		);
		expect(ssrSafe).toContain('<span class="hljs-keyword">const</span>');
		expect(ssrSafe).not.toContain('<img');
		expect(ssrSafe).toContain('&lt;img');
	});

	it('tightens OAuth returnTo and Tauri deep-link callback parsing', () => {
		expect(buildOAuthStartUrl('github', '/\\evil.com')).toBe('/api/auth/github?returnTo=%2F');
		expect(parseDeepLinkAuthUrl('preppo://other/path?ticket=abc')).toBeNull();
		expect(parseDeepLinkAuthUrl('preppo://auth/callback?ticket=abc&provider=google')).toEqual({
			status: 'ticket',
			ticket: 'abc',
			provider: 'google'
		});
	});
});

describe('Accountability Endpoints, Anonymity Floor & Pact Bounds', () => {
	function createAccountabilityMockDb(optedInCount = 3) {
		const users = new Map<string, any>([
			['github:1', { id: 'github:1', login: 'pawel', sync_seq: 1, session_version: 1 }]
		]);
		const profiles = new Map<string, any>();
		for (let i = 0; i < optedInCount; i++) {
			const uid = i === 0 ? 'github:1' : `github:peer-${i}`;
			profiles.set(uid, {
				user_id: uid,
				opted_in: 1,
				display_alias: `peer-${i}`,
				weekly_goal_days: 5,
				daily_review_target: 10,
				consistency_7d: Math.min(7, i + 2),
				retention_30d: 75 + i * 4,
				calibration_score: 65 + i * 5,
				pact_streak: 0,
				updated_at: Date.now()
			});
		}
		const pacts = new Map<string, any>([
			[
				'pact-full',
				{
					id: 'pact-full',
					invite_code: 'FULL1234',
					title: 'Full Pact',
					week_key: '2026-W49',
					pact_streak: 1,
					created_by: 'github:peer-1',
					created_at: 1,
					updated_at: 1
				}
			]
		]);
		const members = new Map<string, any[]>();
		members.set('pact-full', [
			{ pact_id: 'pact-full', user_id: 'github:peer-1', weekly_days_hit: 3, goal_days: 5, calibration_score: 80 },
			{ pact_id: 'pact-full', user_id: 'github:peer-2', weekly_days_hit: 4, goal_days: 5, calibration_score: 82 },
			{ pact_id: 'pact-full', user_id: 'github:peer-3', weekly_days_hit: 5, goal_days: 5, calibration_score: 88 },
			{ pact_id: 'pact-full', user_id: 'github:peer-4', weekly_days_hit: 2, goal_days: 5, calibration_score: 79 }
		]);

		const prepare = (sql: string) => {
			let args: any[] = [];
			const stmt = {
				bind(...bound: any[]) {
					args = bound;
					return stmt;
				},
				async first() {
					if (sql.includes('FROM users WHERE id = ?')) {
						return users.get(args[0]) ?? null;
					}
					if (sql.includes('FROM accountability_profiles WHERE user_id = ?')) {
						return profiles.get(args[0]) ?? null;
					}
					if (sql.includes('FROM study_pacts WHERE invite_code = ?')) {
						return [...pacts.values()].find((p) => p.invite_code === args[0]) ?? null;
					}
					if (sql.includes('FROM study_pact_members WHERE pact_id = ? AND user_id = ?')) {
						const list = members.get(args[0]) ?? [];
						return list.find((m) => m.user_id === args[1]) ? { ok: 1 } : null;
					}
					if (sql.includes('SELECT COUNT(*) AS cnt FROM study_pact_members WHERE user_id = ?')) {
						let cnt = 0;
						for (const list of members.values()) {
							if (list.some((m) => m.user_id === args[0])) cnt++;
						}
						return { cnt };
					}
					if (sql.includes('SELECT COUNT(*) AS cnt FROM study_pact_members WHERE pact_id = ?')) {
						return { cnt: (members.get(args[0]) ?? []).length };
					}
					return null;
				},
				async all() {
					if (sql.includes('FROM accountability_profiles WHERE opted_in = 1')) {
						return { results: [...profiles.values()].filter((p) => p.opted_in === 1) };
					}
					if (sql.includes('FROM study_pacts p')) {
						return { results: [] };
					}
					if (sql.trim().toUpperCase().startsWith('SELECT')) {
						const row = await stmt.first();
						return { results: row ? [row] : [] };
					}
					return { results: [] };
				},
				async run() {
					return { meta: { changes: 1 } };
				}
			};
			return stmt;
		};

		return {
			prepare,
			async batch(stmts: any[]) {
				return Promise.all(stmts.map((s) => s.all()));
			}
		};
	}

	it('requires authentication and CSRF JSON enforcement on accountability routes', async () => {
		const res401 = await accSummaryGet({
			request: new Request('https://prepin.example/api/accountability/summary'),
			env: { DB: createAccountabilityMockDb(5), SESSION_SECRET: TEST_SECRET }
		});
		expect(res401.status).toBe(401);

		const csrfBlocked = enforceCsrfProtection(
			new Request('https://prepin.example/api/accountability/opt-in', {
				method: 'POST',
				headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }
			}),
			{}
		);
		expect(csrfBlocked?.status).toBe(403);

		const nonJsonBlocked = enforceCsrfProtection(
			new Request('https://prepin.example/api/accountability/pacts', {
				method: 'POST',
				headers: { Origin: 'https://prepin.example', 'Content-Type': 'text/plain' }
			}),
			{}
		);
		expect(nonJsonBlocked?.status).toBe(415);
	});

	it('withholds cohort percentiles when cohortSize < 5 and returns them when >= 5', async () => {
		const token = await signSessionToken(
			{ uid: 'github:1', login: 'pawel', provider: 'github', ver: 1 },
			TEST_SECRET
		);

		const smallRes = await accSummaryGet({
			request: new Request('https://prepin.example/api/accountability/summary', {
				headers: { Cookie: `os_session=${token}` }
			}),
			env: { DB: createAccountabilityMockDb(3), SESSION_SECRET: TEST_SECRET }
		});
		expect(smallRes.status).toBe(200);
		const smallJson = (await smallRes.json()) as any;
		expect(smallJson.cohort.cohortSize).toBe(3);
		expect(smallJson.cohort.percentiles).toBeNull();

		const fullRes = await accSummaryGet({
			request: new Request('https://prepin.example/api/accountability/summary', {
				headers: { Cookie: `os_session=${token}` }
			}),
			env: { DB: createAccountabilityMockDb(5), SESSION_SECRET: TEST_SECRET }
		});
		const fullJson = (await fullRes.json()) as any;
		expect(fullJson.cohort.cohortSize).toBe(5);
		expect(fullJson.cohort.percentiles).not.toBeNull();
		expect(fullJson.cohort.percentiles.calibrationPct).toBeGreaterThanOrEqual(0);
	});

	it('enforces MAX_PACT_MEMBERS (4) when joining a full Study Pact and validates opt-in payload', async () => {
		const token = await signSessionToken(
			{ uid: 'github:1', login: 'pawel', provider: 'github', ver: 1 },
			TEST_SECRET
		);
		const db = createAccountabilityMockDb(5);

		const joinRes = await accJoinPactPost({
			request: new Request('https://prepin.example/api/accountability/pacts/join', {
				method: 'POST',
				headers: {
					Cookie: `os_session=${token}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({ inviteCode: 'FULL1234' })
			}),
			env: { DB: db, SESSION_SECRET: TEST_SECRET }
		});
		expect(joinRes.status).toBe(409);

		const optRes = await accOptInPost({
			request: new Request('https://prepin.example/api/accountability/opt-in', {
				method: 'POST',
				headers: {
					Cookie: `os_session=${token}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					optedIn: true,
					displayAlias: 'PawelPrep',
					weeklyGoalDays: 5,
					calibrationScore: 88
				})
			}),
			env: { DB: db, SESSION_SECRET: TEST_SECRET }
		});
		expect(optRes.status).toBe(200);

		const createRes = await accCreatePactPost({
			request: new Request('https://prepin.example/api/accountability/pacts', {
				method: 'POST',
				headers: {
					Cookie: `os_session=${token}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({ title: 'Winter Loop' })
			}),
			env: { DB: db, SESSION_SECRET: TEST_SECRET }
		});
		expect(createRes.status).toBe(201);
	});
});
