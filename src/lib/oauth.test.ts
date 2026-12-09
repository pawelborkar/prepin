import { describe, expect, it } from 'vitest';
import { SignJWT, generateKeyPair } from 'jose';
import { handleOAuthCallback, handleOAuthStart } from '../../functions/_lib/oauth.js';
import { verifyOAuthStateToken, verifySessionToken, verifyTauriAuthTicket } from '../../functions/_lib/session.js';
import { onRequestPost as deleteAccountPost } from '../../functions/api/auth/delete.js';
import { enforceCsrfProtection } from '../../functions/_lib/security.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
const GOOGLE_CLIENT_SECRET = 'GOCSPX-test-google-client-secret';

function createOAuthMockDb() {
	const users = new Map<string, any>();
	const notes = new Map<string, any>();
	const cards = new Map<string, any>();
	const revlogs = new Map<string, any>();
	const kv = new Map<string, any>();
	const accProfiles = new Map<string, any>();
	const pactMembers = new Map<string, any>();
	const notionLinks = new Map<string, any>();
	const notionConns = new Map<string, any>();
	const pacts = new Map<string, any>();

	const prepare = (sql: string) => {
		let args: any[] = [];
		const stmt = {
			bind(...bound: any[]) {
				args = bound;
				return stmt;
			},
			async first() {
				if (sql.includes('SELECT sync_seq, session_version FROM users WHERE id = ?')) {
					const u = users.get(args[0]);
					return u ? { sync_seq: u.sync_seq, session_version: u.session_version } : null;
				}
				if (sql.includes('SELECT id, login, name, avatar_url, sync_seq, session_version FROM users WHERE id = ?')) {
					return users.get(args[0]) ?? null;
				}
				return null;
			},
			async run() {
				if (sql.includes('INSERT INTO users')) {
					const [id, login, name, avatarUrl, createdAt, updatedAt] = args;
					const existing = users.get(id);
					if (existing) {
						existing.login = login;
						existing.name = name;
						existing.avatar_url = avatarUrl;
						existing.updated_at = updatedAt;
					} else {
						users.set(id, {
							id,
							login,
							name,
							avatar_url: avatarUrl,
							sync_seq: 0,
							session_version: 1,
							created_at: createdAt,
							updated_at: updatedAt
						});
					}
					return { meta: { changes: 1 } };
				}
				if (sql.startsWith('DELETE FROM notes WHERE user_id = ?')) {
					notes.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM cards WHERE user_id = ?')) {
					cards.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM revlogs WHERE user_id = ?')) {
					revlogs.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM kv WHERE user_id = ?')) {
					kv.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM accountability_profiles WHERE user_id = ?')) {
					accProfiles.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM study_pact_members WHERE user_id = ?')) {
					pactMembers.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM notion_note_links WHERE user_id = ?')) {
					notionLinks.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM notion_connections WHERE user_id = ?')) {
					notionConns.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM users WHERE id = ?')) {
					users.delete(args[0]);
				} else if (sql.startsWith('DELETE FROM study_pacts')) {
					for (const [pactId] of pacts) {
						const hasMember = [...pactMembers.values()].some((m) => m.pact_id === pactId);
						if (!hasMember) pacts.delete(pactId);
					}
				}
				return { meta: { changes: 1 } };
			}
		};
		return stmt;
	};

	return {
		users,
		notes,
		cards,
		revlogs,
		kv,
		accProfiles,
		pactMembers,
		notionLinks,
		notionConns,
		pacts,
		prepare,
		async batch(stmts: any[]) {
			return Promise.all(stmts.map((s) => s.run()));
		}
	};
}

function extractCookiePair(setCookie: string | null, name: string): string {
	expect(setCookie).toBeTruthy();
	const match = setCookie!.match(new RegExp(`${name}=([^;]+)`));
	expect(match).not.toBeNull();
	return `${name}=${match![1]}`;
}

describe('Google OAuth Production Flow & Account Deletion', () => {
	it('starts Google OAuth with PKCE, nonce, prompt=select_account, and canonical origin redirect', async () => {
		const db = createOAuthMockDb();
		const env = {
			DB: db,
			SESSION_SECRET: TEST_SECRET,
			GOOGLE_CLIENT_ID,
			GOOGLE_CLIENT_SECRET,
			ALLOWED_ORIGINS: 'https://prepin.pawel.in'
		};

		// Request from preview/pages.dev origin redirects to canonical origin BEFORE minting state cookie
		const nonCanonicalRes = await handleOAuthStart('google', {
			request: new Request('https://prepin.pages.dev/api/auth/google?returnTo=%2Fquestions%2Ftwo-sum'),
			env
		});
		expect(nonCanonicalRes.status).toBe(302);
		expect(nonCanonicalRes.headers.get('Location')).toBe(
			'https://prepin.pawel.in/api/auth/google?returnTo=%2Fquestions%2Ftwo-sum'
		);
		expect(nonCanonicalRes.headers.get('Set-Cookie')).toBeNull();

		// Canonical origin sets state cookie and redirects to Google Accounts
		const startRes = await handleOAuthStart('google', {
			request: new Request('https://prepin.pawel.in/api/auth/google?returnTo=%2Fquestions%2Ftwo-sum'),
			env
		});
		expect(startRes.status).toBe(302);
		const location = new URL(startRes.headers.get('Location')!);
		expect(location.origin).toBe('https://accounts.google.com');
		expect(location.pathname).toBe('/o/oauth2/v2/auth');
		expect(location.searchParams.get('client_id')).toBe(GOOGLE_CLIENT_ID);
		expect(location.searchParams.get('redirect_uri')).toBe(
			'https://prepin.pawel.in/api/auth/google/callback'
		);
		expect(location.searchParams.get('scope')).toBe('openid email profile');
		expect(location.searchParams.get('code_challenge_method')).toBe('S256');
		expect(location.searchParams.get('prompt')).toBe('select_account');
		expect(location.searchParams.get('nonce')).toBeTruthy();

		const stateCookie = extractCookiePair(startRes.headers.get('Set-Cookie'), 'os_oauth_state');
		const savedState = await verifyOAuthStateToken(stateCookie, TEST_SECRET);
		expect(savedState?.provider).toBe('google');
		expect(savedState?.state).toBe(location.searchParams.get('state'));
		expect(savedState?.nonce).toBe(location.searchParams.get('nonce'));
		expect(savedState?.returnTo).toBe('/questions/two-sum');
	});

	it('completes Google OAuth callback with verified ID token claims and sets HttpOnly session cookie', async () => {
		const db = createOAuthMockDb();
		const env = {
			DB: db,
			SESSION_SECRET: TEST_SECRET,
			GOOGLE_CLIENT_ID,
			GOOGLE_CLIENT_SECRET,
			ALLOWED_ORIGINS: 'https://prepin.pawel.in'
		};

		const startRes = await handleOAuthStart('google', {
			request: new Request('https://prepin.pawel.in/api/auth/google?returnTo=%2Fdashboard'),
			env
		});
		const stateCookie = extractCookiePair(startRes.headers.get('Set-Cookie'), 'os_oauth_state');
		const savedState = (await verifyOAuthStateToken(stateCookie, TEST_SECRET))!;

		const { privateKey } = await generateKeyPair('RS256');
		const idToken = await new SignJWT({
			sub: '108234567890123456789',
			email: 'pawel@pawel.in',
			email_verified: true,
			name: 'Pawel',
			picture: 'https://lh3.googleusercontent.com/a/avatar',
			nonce: savedState.nonce
		})
			.setProtectedHeader({ alg: 'RS256' })
			.setIssuer('https://accounts.google.com')
			.setAudience(GOOGLE_CLIENT_ID)
			.setIssuedAt()
			.setExpirationTime('10m')
			.sign(privateKey);

		const mockFetch: typeof fetch = async (input) => {
			const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
			if (url === 'https://oauth2.googleapis.com/token') {
				return new Response(
					JSON.stringify({
						access_token: 'ya29.mock-access-token',
						token_type: 'Bearer',
						expires_in: 3600,
						id_token: idToken
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			throw new Error(`Unexpected fetch URL: ${url}`);
		};

		const cbRes = await handleOAuthCallback(
			'google',
			{
				request: new Request(
					`https://prepin.pawel.in/api/auth/google/callback?code=auth-code-123&state=${encodeURIComponent(savedState.state)}`,
					{ headers: { Cookie: stateCookie } }
				),
				env
			},
			{ fetchImpl: mockFetch }
		);

		expect(cbRes.status).toBe(302);
		expect(cbRes.headers.get('Location')).toBe('/dashboard?auth_ok=google');

		const cookies = cbRes.headers.getSetCookie();
		const sessionHeader = cookies.find((c) => c.startsWith('os_session='));
		expect(sessionHeader).toBeTruthy();
		expect(sessionHeader).toContain('HttpOnly');
		expect(sessionHeader).toContain('Secure');
		expect(sessionHeader).toContain('SameSite=Lax');

		const sessionCookie = extractCookiePair(sessionHeader!, 'os_session');
		const session = await verifySessionToken(sessionCookie, TEST_SECRET);
		expect(session?.uid).toBe('google:108234567890123456789');
		expect(session?.login).toBe('pawel@pawel.in');
		expect(session?.provider).toBe('google');
		expect(db.users.get('google:108234567890123456789')?.avatar_url).toBe(
			'https://lh3.googleusercontent.com/a/avatar'
		);
	});

	it('ignores unverified Google emails and supports Tauri deep-link handoff + user cancellation', async () => {
		const db = createOAuthMockDb();
		const env = {
			DB: db,
			SESSION_SECRET: TEST_SECRET,
			GOOGLE_CLIENT_ID,
			GOOGLE_CLIENT_SECRET
		};

		const startRes = await handleOAuthStart('google', {
			request: new Request('https://prepin.pawel.in/api/auth/google?platform=tauri'),
			env
		});
		const stateCookie = extractCookiePair(startRes.headers.get('Set-Cookie'), 'os_oauth_state');
		const savedState = (await verifyOAuthStateToken(stateCookie, TEST_SECRET))!;

		const { privateKey } = await generateKeyPair('RS256');
		const idToken = await new SignJWT({
			sub: 'google-sub-99',
			email: 'unverified@example.com',
			email_verified: false,
			nonce: savedState.nonce
		})
			.setProtectedHeader({ alg: 'RS256' })
			.setIssuer('https://accounts.google.com')
			.setAudience(GOOGLE_CLIENT_ID)
			.setIssuedAt()
			.setExpirationTime('10m')
			.sign(privateKey);

		const mockFetch: typeof fetch = async (input) => {
			const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
			if (url === 'https://oauth2.googleapis.com/token') {
				return new Response(
					JSON.stringify({
						access_token: 'ya29.mock',
						token_type: 'Bearer',
						expires_in: 3600,
						id_token: idToken
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
				return new Response(
					JSON.stringify({
						sub: 'google-sub-99',
						name: 'Fallback Name',
						email: 'unverified@example.com',
						email_verified: false
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			throw new Error(`Unexpected fetch URL: ${url}`);
		};

		const tauriRes = await handleOAuthCallback(
			'google',
			{
				request: new Request(
					`https://prepin.pawel.in/api/auth/google/callback?code=c1&state=${encodeURIComponent(savedState.state)}`,
					{ headers: { Cookie: stateCookie } }
				),
				env
			},
			{ fetchImpl: mockFetch }
		);

		expect(tauriRes.status).toBe(200);
		const html = await tauriRes.text();
		const ticketMatch = html.match(/preppo:\/\/auth\/callback\?ticket=([^&"]+)&amp;provider=google/);
		expect(ticketMatch).not.toBeNull();
		const verifiedTicket = await verifyTauriAuthTicket(
			decodeURIComponent(ticketMatch![1]),
			TEST_SECRET
		);
		expect(verifiedTicket?.uid).toBe('google:google-sub-99');
		expect(verifiedTicket?.login).toBe('Fallback Name');

		// User cancellation redirects cleanly with auth_error
		const cancelRes = await handleOAuthCallback('google', {
			request: new Request(
				`https://prepin.pawel.in/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(savedState.state)}`,
				{ headers: { Cookie: stateCookie } }
			),
			env
		});
		expect(cancelRes.status).toBe(200);
		const cancelHtml = await cancelRes.text();
		expect(cancelHtml).toContain('preppo://auth/callback?auth_error=');
	});

	it('deletes all D1 user records and clears session cookie on POST /api/auth/delete', async () => {
		const db = createOAuthMockDb();
		const userId = 'google:12345';
		db.users.set(userId, {
			id: userId,
			login: 'pawel@pawel.in',
			name: 'Pawel',
			avatar_url: '',
			sync_seq: 4,
			session_version: 1
		});
		db.notes.set(userId, { key: 'n1' });
		db.cards.set(userId, { key: 'c1' });
		db.revlogs.set(userId, { rev_key: 'r1' });
		db.kv.set(userId, { key: 'cr-roadmap-theme-v1' });
		db.accProfiles.set(userId, { user_id: userId });
		db.pacts.set('pact-1', { id: 'pact-1' });
		db.pactMembers.set(userId, { pact_id: 'pact-1', user_id: userId });
		db.notionLinks.set(userId, { user_id: userId });
		db.notionConns.set(userId, { user_id: userId });

		const env = { DB: db, SESSION_SECRET: TEST_SECRET };

		// CSRF requires JSON content-type
		const nonJson = enforceCsrfProtection(
			new Request('https://prepin.pawel.in/api/auth/delete', {
				method: 'POST',
				headers: { Origin: 'https://prepin.pawel.in', 'Content-Type': 'text/plain' }
			}),
			env
		);
		expect(nonJson?.status).toBe(415);

		const { signSessionToken } = await import('../../functions/_lib/session.js');
		const token = await signSessionToken(
			{ uid: userId, login: 'pawel@pawel.in', provider: 'google', ver: 1 },
			TEST_SECRET
		);

		const missingConfirm = await deleteAccountPost({
			request: new Request('https://prepin.pawel.in/api/auth/delete', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Cookie: `os_session=${token}` },
				body: JSON.stringify({ confirm: false })
			}),
			env
		});
		expect(missingConfirm.status).toBe(400);
		expect(db.users.has(userId)).toBe(true);

		const okRes = await deleteAccountPost({
			request: new Request('https://prepin.pawel.in/api/auth/delete', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Cookie: `os_session=${token}` },
				body: JSON.stringify({ confirm: true })
			}),
			env
		});
		expect(okRes.status).toBe(200);
		expect(await okRes.json()).toEqual({ deleted: true });
		expect(okRes.headers.get('Set-Cookie')).toContain('Max-Age=0');
		expect(db.users.has(userId)).toBe(false);
		expect(db.notes.has(userId)).toBe(false);
		expect(db.cards.has(userId)).toBe(false);
		expect(db.revlogs.has(userId)).toBe(false);
		expect(db.kv.has(userId)).toBe(false);
		expect(db.accProfiles.has(userId)).toBe(false);
		expect(db.pactMembers.has(userId)).toBe(false);
		expect(db.pacts.has('pact-1')).toBe(false);
		expect(db.notionLinks.has(userId)).toBe(false);
		expect(db.notionConns.has(userId)).toBe(false);
	});
});
