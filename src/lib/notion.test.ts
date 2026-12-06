import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	computeNoteSyncHash,
	decryptNotionToken,
	encryptNotionToken,
	signNotionConnectTicket,
	signNotionOAuthState,
	verifyNotionConnectTicket,
	verifyNotionOAuthState
} from '../../functions/_lib/notionCrypto.js';
import {
	markdownToNotionBlocks,
	normalizeNotionCodeLanguage,
	notionBlocksToMarkdown
} from '../../functions/_lib/notionMarkdown.js';
import {
	buildNotionAuthorizeUrl,
	runNotionTwoWaySync
} from '../../functions/_lib/notion.js';
import { enforceCsrfProtection } from '../../functions/_lib/security.js';
import { signSessionToken } from '../../functions/_lib/session.js';
import { onRequestGet as notionConnectGet } from '../../functions/api/notion/connect.js';
import {
	parseDeepLinkNotionUrl,
	parseNotionCallbackUrl
} from '$lib/sync/notion';

const TEST_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Notion Crypto & Token Isolation', () => {
	it('encrypts and decrypts Notion access tokens at rest with AES-256-GCM', async () => {
		const rawToken = 'secret_notion_oauth_token_12345';
		const enc = await encryptNotionToken(rawToken, TEST_SECRET);
		expect(enc.startsWith('v1:')).toBe(true);
		expect(enc).not.toContain(rawToken);
		expect(await decryptNotionToken(enc, TEST_SECRET)).toBe(rawToken);
		expect(await decryptNotionToken(enc, 'wrong-secret-0123456789abcdef0123456789')).toBe('');
		expect(await decryptNotionToken(`${enc}tampered`, TEST_SECRET)).toBe('');
	});

	it('isolates Notion OAuth state, connect tickets, and session JWTs', async () => {
		const sessionJwt = await signSessionToken(
			{ uid: 'github:1', login: 'pawel', provider: 'github', ver: 1 },
			TEST_SECRET
		);
		const connectTicket = await signNotionConnectTicket(
			{ uid: 'github:1', returnTo: '/notes', platform: 'tauri' },
			TEST_SECRET
		);
		const oauthStateJwt = await signNotionOAuthState(
			{ uid: 'github:1', state: 'abc', returnTo: '/notes', platform: 'web' },
			TEST_SECRET
		);

		expect(await verifyNotionConnectTicket(sessionJwt, TEST_SECRET)).toBeNull();
		expect(await verifyNotionConnectTicket(oauthStateJwt, TEST_SECRET)).toBeNull();
		expect(await verifyNotionOAuthState(`os_notion_oauth_state=${connectTicket}`, TEST_SECRET)).toBeNull();

		const verifiedTicket = await verifyNotionConnectTicket(connectTicket, TEST_SECRET);
		expect(verifiedTicket?.uid).toBe('github:1');
		expect(verifiedTicket?.platform).toBe('tauri');

		const verifiedState = await verifyNotionOAuthState(
			`os_notion_oauth_state=${oauthStateJwt}`,
			TEST_SECRET
		);
		expect(verifiedState?.state).toBe('abc');
		expect(verifiedState?.returnTo).toBe('/notes');
	});

	it('computes deterministic note sync hashes regardless of tag order or CRLF', async () => {
		const h1 = await computeNoteSyncHash({
			title: 'Two Sum',
			scope: 'item',
			page: 'arrays',
			tags: ['Tricky', 'asked'],
			confidence: 2,
			markdown: 'Line 1\r\nLine 2\n'
		});
		const h2 = await computeNoteSyncHash({
			title: ' Two Sum ',
			scope: 'item',
			page: 'arrays',
			tags: ['asked', 'tricky'],
			confidence: 2,
			markdown: 'Line 1\nLine 2'
		});
		expect(h1).toBe(h2);
	});
});

describe('Markdown <-> Notion Block Converter', () => {
	it('normalizes common code languages safely', () => {
		expect(normalizeNotionCodeLanguage('js')).toBe('javascript');
		expect(normalizeNotionCodeLanguage('TSX')).toBe('typescript');
		expect(normalizeNotionCodeLanguage('py')).toBe('python');
		expect(normalizeNotionCodeLanguage('cpp')).toBe('c++');
		expect(normalizeNotionCodeLanguage('unknown-lang-xyz')).toBe('plain text');
	});

	it('converts GFM markdown into valid Notion blocks and enforces 2000-char chunks + safe links', () => {
		const longPara = 'a'.repeat(4500);
		const md = [
			'# Binary Search',
			'',
			'Use **two pointers** and `O(log n)` with [safe](https://example.com) and [bad](javascript:alert(1)).',
			'',
			'- [x] Check bounds',
			'- [ ] Avoid overflow',
			'  - Inner bullet',
			'',
			'```py',
			'def bs(nums, target):',
			'    return -1',
			'```',
			'',
			'| Case | Time |',
			'| --- | --- |',
			'| Best | O(1) |',
			'',
			longPara
		].join('\n');

		const blocks = markdownToNotionBlocks(md);
		expect(blocks[0].type).toBe('heading_1');
		expect(blocks[1].type).toBe('paragraph');
		const links = blocks[1].paragraph.rich_text
			.filter((r: any) => r.text?.link?.url)
			.map((r: any) => r.text.link.url);
		expect(links).toEqual(['https://example.com/']);

		const todo = blocks.find((b: any) => b.type === 'to_do');
		expect(todo.to_do.checked).toBe(true);

		const code = blocks.find((b: any) => b.type === 'code');
		expect(code.code.language).toBe('python');

		const table = blocks.find((b: any) => b.type === 'table');
		expect(table.table.table_width).toBe(2);
		expect(table.table.children).toHaveLength(2);

		const longBlock = blocks[blocks.length - 1];
		for (const rt of longBlock.paragraph.rich_text) {
			expect(rt.text.content.length).toBeLessThanOrEqual(2000);
		}
	});

	it('converts Notion blocks back to GFM Markdown cleanly', () => {
		const md = notionBlocksToMarkdown([
			{
				type: 'heading_2',
				heading_2: { rich_text: [{ plain_text: 'Key Idea', annotations: {} }] }
			},
			{
				type: 'bulleted_list_item',
				bulleted_list_item: {
					rich_text: [
						{ plain_text: 'Invariant', annotations: { bold: true } },
						{ plain_text: ': keep window valid', annotations: {} }
					]
				},
				children: [
					{
						type: 'to_do',
						to_do: {
							checked: true,
							rich_text: [{ plain_text: 'Shrink left', annotations: {} }]
						}
					}
				]
			},
			{
				type: 'code',
				code: {
					language: 'typescript',
					rich_text: [{ plain_text: 'const x = 1;' }]
				}
			}
		]);

		expect(md).toContain('## Key Idea');
		expect(md).toContain('- **Invariant**: keep window valid');
		expect(md).toContain('  - [x] Shrink left');
		expect(md).toContain('```typescript\nconst x = 1;\n```');
	});
});

describe('Notion OAuth URLs, Security & Client Callback Parsers', () => {
	it('builds authorize URL cleanly whether NOTION_AUTH_URL has query params or not', () => {
		const url1 = buildNotionAuthorizeUrl(
			{ clientId: 'cid-1', authUrl: 'https://api.notion.com/v1/oauth/authorize' },
			'https://prepin.pawel.in/api/notion/callback',
			'state-1'
		);
		const parsed1 = new URL(url1);
		expect(parsed1.searchParams.get('client_id')).toBe('cid-1');
		expect(parsed1.searchParams.get('state')).toBe('state-1');
		expect(parsed1.searchParams.get('redirect_uri')).toBe(
			'https://prepin.pawel.in/api/notion/callback'
		);

		const url2 = buildNotionAuthorizeUrl(
			{
				clientId: 'cid-2',
				authUrl:
					'https://api.notion.com/v1/oauth/authorize?client_id=old&response_type=code&owner=user&redirect_uri=https%3A%2F%2Fold.test'
			},
			'http://127.0.0.1:8788/api/notion/callback',
			'state-2'
		);
		const parsed2 = new URL(url2);
		expect(parsed2.searchParams.get('client_id')).toBe('cid-2');
		expect(parsed2.searchParams.get('redirect_uri')).toBe(
			'http://127.0.0.1:8788/api/notion/callback'
		);
		expect(parsed2.searchParams.get('state')).toBe('state-2');
	});

	it('enforces single-use Tauri connect tickets and JSON Content-Type on Notion POST routes', async () => {
		const usedTickets = new Set<string>();
		const mockDb = {
			prepare(sql: string) {
				let args: any[] = [];
				const stmt = {
					bind(...b: any[]) {
						args = b;
						return stmt;
					},
					async first() {
						if (sql.includes('SELECT id FROM users')) return { id: 'github:1' };
						return null;
					},
					async run() {
						if (sql.includes('INSERT OR IGNORE INTO used_auth_tickets')) {
							if (usedTickets.has(args[0])) return { meta: { changes: 0 } };
							usedTickets.add(args[0]);
							return { meta: { changes: 1 } };
						}
						return { meta: { changes: 1 } };
					}
				};
				return stmt;
			}
		};

		const ticket = await signNotionConnectTicket(
			{ uid: 'github:1', returnTo: '/notes', platform: 'tauri' },
			TEST_SECRET
		);
		const env = {
			DB: mockDb,
			SESSION_SECRET: TEST_SECRET,
			NOTION_CLIENT_ID: 'notion-cid',
			NOTION_CLIENT_SECRET: 'notion-csec'
		};

		const firstRes = await notionConnectGet({
			request: new Request(`https://prepin.pawel.in/api/notion/connect?ticket=${ticket}`),
			env
		});
		expect(firstRes.status).toBe(302);
		expect(firstRes.headers.get('Location')).toContain('api.notion.com/v1/oauth/authorize');

		const replayRes = await notionConnectGet({
			request: new Request(`https://prepin.pawel.in/api/notion/connect?ticket=${ticket}`),
			env
		});
		expect(replayRes.status).toBe(200);
		expect(await replayRes.text()).toContain('already been used');

		const csrfRes = enforceCsrfProtection(
			new Request('https://prepin.pawel.in/api/notion/sync', {
				method: 'POST',
				headers: { 'Content-Type': 'text/plain' },
				body: '{}'
			}),
			{}
		);
		expect(csrfRes?.status).toBe(415);
	});

	it('parses Notion web & Tauri deep-link callback URLs cleanly', () => {
		const webOk = parseNotionCallbackUrl('https://prepin.pawel.in/notes?notion_ok=1&tab=all');
		expect(webOk.notice).toEqual({ status: 'ok' });
		expect(webOk.cleanedRelativeUrl).toBe('/notes?tab=all');

		const webErr = parseNotionCallbackUrl(
			'https://prepin.pawel.in/notes?notion_error=Cancelled'
		);
		expect(webErr.notice).toEqual({ status: 'error', message: 'Cancelled' });
		expect(webErr.cleanedRelativeUrl).toBe('/notes');

		expect(parseDeepLinkNotionUrl('preppo://notion/callback?notion_ok=1')).toEqual({
			status: 'ok'
		});
		expect(parseDeepLinkNotionUrl('preppo://auth/callback?ticket=abc')).toBeNull();
	});
});

describe('Two-Way Notion Sync Engine', () => {
	it('pushes new Prepin notes, pulls new Notion pages, skips unchanged, and handles deletions', async () => {
		const userId = 'github:1';
		const dbId = 'db-1';
		const now = Date.now();
		const prepinNotes = new Map<string, any>([
			[
				'item:two-sum',
				{
					key: 'item:two-sum',
					data_json: JSON.stringify({
						key: 'item:two-sum',
						scope: 'item',
						page: 'arrays',
						title: 'Two Sum',
						markdown: 'Use a hash map.',
						tags: ['arrays'],
						confidence: 3,
						createdAt: now - 5000,
						updatedAt: now - 2000
					}),
					updated_at: now - 2000,
					deleted_at: null
				}
			],
			[
				'page:deleted-note',
				{
					key: 'page:deleted-note',
					data_json: null,
					updated_at: now - 1000,
					deleted_at: now - 1000
				}
			]
		]);

		const unchangedHash = await computeNoteSyncHash({
			title: 'Unchanged',
			scope: 'page',
			page: 'custom-notes',
			tags: [],
			confidence: undefined,
			markdown: 'Same body'
		});
		prepinNotes.set('page:unchanged', {
			key: 'page:unchanged',
			data_json: JSON.stringify({
				key: 'page:unchanged',
				scope: 'page',
				page: 'custom-notes',
				title: 'Unchanged',
				markdown: 'Same body',
				tags: [],
				createdAt: now - 10_000,
				updatedAt: now - 9_000
			}),
			updated_at: now - 9_000,
			deleted_at: null
		});

		const links = new Map<string, any>([
			[
				'page:unchanged',
				{
					user_id: userId,
					note_key: 'page:unchanged',
					notion_page_id: 'np-unchanged',
					notion_url: 'https://notion.so/np-unchanged',
					content_hash: unchangedHash,
					notion_last_edited_at: Date.parse('2026-12-01T00:00:00.000Z'),
					prepin_updated_at: now - 300_000,
					archived: 0,
					updated_at: now - 300_000
				}
			],
			[
				'page:deleted-note',
				{
					user_id: userId,
					note_key: 'page:deleted-note',
					notion_page_id: 'np-to-archive',
					notion_url: 'https://notion.so/np-to-archive',
					content_hash: 'old',
					notion_last_edited_at: Date.parse('2026-12-01T00:00:00.000Z'),
					prepin_updated_at: now - 5_000,
					archived: 0,
					updated_at: now - 5_000
				}
			]
		]);

		let syncSeq = 4;
		const mockD1 = {
			prepare(sql: string) {
				let args: any[] = [];
				const stmt = {
					bind(...b: any[]) {
						args = b;
						return stmt;
					},
					async all() {
						if (sql.includes('FROM notes')) {
							return { results: [...prepinNotes.values()] };
						}
						if (sql.includes('FROM notion_note_links')) {
							return { results: [...links.values()] };
						}
						return { results: [] };
					},
					async first() {
						if (sql.includes('UPDATE users SET sync_seq')) {
							syncSeq += 1;
							return { sync_seq: syncSeq };
						}
						return null;
					},
					async run() {
						if (sql.includes('INSERT INTO notion_note_links')) {
							const [uid, nk, npId, url, hash, nEdited, pUpdated, uAt] = args;
							links.set(nk, {
								user_id: uid,
								note_key: nk,
								notion_page_id: npId,
								notion_url: url,
								content_hash: hash,
								notion_last_edited_at: nEdited,
								prepin_updated_at: pUpdated,
								archived: sql.includes(', 1, ?') ? 1 : 0,
								updated_at: uAt
							});
						} else if (sql.includes('INSERT INTO notes')) {
							const [uid, key, dataJson, uAt, delAt] = args;
							prepinNotes.set(key, {
								user_id: uid,
								key,
								data_json: dataJson,
								updated_at: uAt,
								deleted_at: delAt
							});
						}
						return { meta: { changes: 1 } };
					}
				};
				return stmt;
			},
			async batch(stmts: any[]) {
				return Promise.all(stmts.map((s) => s.run()));
			}
		};

		const createdCalls: any[] = [];
		const archivedCalls: string[] = [];

		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
			const url = typeof input === 'string' ? input : input.toString();
			const method = init?.method || 'GET';

			if (url.endsWith(`/databases/${dbId}`) && method === 'GET') {
				return new Response(
					JSON.stringify({
						id: dbId,
						object: 'database',
						title: [{ plain_text: 'Prepin Study Notes' }],
						properties: {
							Title: { type: 'title' },
							'Prepin Key': { type: 'rich_text' },
							Scope: { type: 'select' },
							Topic: { type: 'rich_text' },
							Tags: { type: 'multi_select' },
							Confidence: { type: 'select' },
							'Prepin Updated': { type: 'date' }
						}
					}),
					{ status: 200 }
				);
			}

			if (url.endsWith(`/databases/${dbId}/query`) && method === 'POST') {
				return new Response(
					JSON.stringify({
						results: [
							{
								id: 'np-unchanged',
								object: 'page',
								url: 'https://notion.so/np-unchanged',
								last_edited_time: '2026-12-01T00:00:00.000Z',
								properties: {
									Title: { type: 'title', title: [{ plain_text: 'Unchanged' }] },
									'Prepin Key': {
										type: 'rich_text',
										rich_text: [{ plain_text: 'page:unchanged' }]
									}
								}
							},
							{
								id: 'np-to-archive',
								object: 'page',
								url: 'https://notion.so/np-to-archive',
								last_edited_time: '2026-12-01T00:00:00.000Z',
								properties: {
									Title: { type: 'title', title: [{ plain_text: 'Deleted Note' }] },
									'Prepin Key': {
										type: 'rich_text',
										rich_text: [{ plain_text: 'page:deleted-note' }]
									}
								}
							},
							{
								id: 'np-brand-new-123456',
								object: 'page',
								url: 'https://notion.so/np-brand-new-123456',
								created_time: '2026-12-05T10:00:00.000Z',
								last_edited_time: '2026-12-06T12:00:00.000Z',
								properties: {
									Title: { type: 'title', title: [{ plain_text: 'Notes from Notion' }] },
									Tags: { type: 'multi_select', multi_select: [{ name: 'graphs' }] }
								}
							}
						],
						has_more: false
					}),
					{ status: 200 }
				);
			}

			if (url.endsWith('/pages') && method === 'POST') {
				const body = JSON.parse(String(init?.body || '{}'));
				createdCalls.push(body);
				return new Response(
					JSON.stringify({
						id: 'np-created-two-sum',
						url: 'https://notion.so/np-created-two-sum',
						last_edited_time: '2026-12-07T01:00:00.000Z'
					}),
					{ status: 200 }
				);
			}

			if (url.includes('/blocks/np-brand-new-123456/children') && method === 'GET') {
				return new Response(
					JSON.stringify({
						results: [
							{
								id: 'blk-1',
								type: 'paragraph',
								has_children: false,
								paragraph: {
									rich_text: [{ plain_text: 'BFS guarantees shortest path.', annotations: {} }]
								}
							}
						],
						has_more: false
					}),
					{ status: 200 }
				);
			}

			if (url.endsWith('/pages/np-brand-new-123456') && method === 'PATCH') {
				return new Response(
					JSON.stringify({
						id: 'np-brand-new-123456',
						last_edited_time: '2026-12-07T01:01:00.000Z'
					}),
					{ status: 200 }
				);
			}

			if (url.endsWith('/pages/np-to-archive') && method === 'PATCH') {
				archivedCalls.push(url);
				return new Response(JSON.stringify({ id: 'np-to-archive', archived: true }), {
					status: 200
				});
			}

			throw new Error(`Unexpected fetch: ${method} ${url}`);
		});

		const result = await runNotionTwoWaySync({
			db: mockD1,
			userId,
			conn: {
				target_database_id: dbId,
				target_database_title: 'Prepin Study Notes',
				target_title_prop: 'Title'
			},
			token: 'test-token'
		});

		expect(result.errors).toEqual([]);
		expect(result.pushed).toBe(1);
		expect(result.pulled).toBe(1);
		expect(result.archivedInNotion).toBe(1);
		expect(result.hasMore).toBe(false);
		expect(createdCalls).toHaveLength(1);
		expect(archivedCalls).toHaveLength(1);
		expect(result.pulledNotes).toHaveLength(1);
		expect(result.pulledNotes[0].title).toBe('Notes from Notion');
		expect(result.pulledNotes[0].markdown).toBe('BFS guarantees shortest path.');
		expect(result.pulledNotes[0].tags).toEqual(['graphs']);
		expect(result.serverSeq).toBe(5);
	});

	it('detects same-minute Notion edits within 90s of last sync', async () => {
		const userId = 'github:1';
		const dbId = 'db-1';
		const now = Date.now();
		const roundedMinuteIso = new Date(Math.floor(now / 60_000) * 60_000).toISOString();
		const roundedMs = Date.parse(roundedMinuteIso);

		const oldHash = await computeNoteSyncHash({
			title: 'Quick Note',
			scope: 'page',
			page: 'custom-notes',
			tags: [],
			confidence: undefined,
			markdown: 'Initial body'
		});

		const prepinNotes = new Map<string, any>([
			[
				'page:quick',
				{
					key: 'page:quick',
					data_json: JSON.stringify({
						key: 'page:quick',
						scope: 'page',
						page: 'custom-notes',
						title: 'Quick Note',
						markdown: 'Initial body',
						tags: [],
						createdAt: now - 20_000,
						updatedAt: now - 10_000
					}),
					updated_at: now - 10_000,
					deleted_at: null
				}
			]
		]);

		const links = new Map<string, any>([
			[
				'page:quick',
				{
					user_id: userId,
					note_key: 'page:quick',
					notion_page_id: 'np-quick',
					notion_url: 'https://notion.so/np-quick',
					content_hash: oldHash,
					notion_last_edited_at: roundedMs,
					prepin_updated_at: now - 10_000,
					archived: 0,
					updated_at: now - 5_000
				}
			]
		]);

		let syncSeq = 1;
		const mockD1 = {
			prepare(sql: string) {
				let args: any[] = [];
				const stmt = {
					bind(...b: any[]) {
						args = b;
						return stmt;
					},
					async all() {
						if (sql.includes('FROM notes')) return { results: [...prepinNotes.values()] };
						if (sql.includes('FROM notion_note_links')) return { results: [...links.values()] };
						return { results: [] };
					},
					async first() {
						if (sql.includes('UPDATE users SET sync_seq')) {
							syncSeq += 1;
							return { sync_seq: syncSeq };
						}
						return null;
					},
					async run() {
						if (sql.includes('INSERT INTO notes')) {
							const [uid, key, dataJson, uAt, delAt] = args;
							prepinNotes.set(key, {
								user_id: uid,
								key,
								data_json: dataJson,
								updated_at: uAt,
								deleted_at: delAt
							});
						}
						return { meta: { changes: 1 } };
					}
				};
				return stmt;
			},
			async batch(stmts: any[]) {
				return Promise.all(stmts.map((s) => s.run()));
			}
		};

		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
			const url = typeof input === 'string' ? input : input.toString();
			const method = init?.method || 'GET';
			if (url.endsWith(`/databases/${dbId}`) && method === 'GET') {
				return new Response(
					JSON.stringify({
						id: dbId,
						object: 'database',
						title: [{ plain_text: 'Prepin Study Notes' }],
						properties: {
							Title: { type: 'title' },
							'Prepin Key': { type: 'rich_text' },
							Scope: { type: 'select' },
							Topic: { type: 'rich_text' },
							Tags: { type: 'multi_select' },
							Confidence: { type: 'select' },
							'Prepin Updated': { type: 'date' }
						}
					}),
					{ status: 200 }
				);
			}
			if (url.endsWith(`/databases/${dbId}/query`) && method === 'POST') {
				return new Response(
					JSON.stringify({
						results: [
							{
								id: 'np-quick',
								object: 'page',
								url: 'https://notion.so/np-quick',
								last_edited_time: roundedMinuteIso,
								properties: {
									Title: { type: 'title', title: [{ plain_text: 'Quick Note' }] }
								}
							}
						],
						has_more: false
					}),
					{ status: 200 }
				);
			}
			if (url.includes('/blocks/np-quick/children') && method === 'GET') {
				return new Response(
					JSON.stringify({
						results: [
							{
								id: 'b1',
								type: 'paragraph',
								has_children: false,
								paragraph: {
									rich_text: [{ plain_text: 'Edited in Notion same minute!', annotations: {} }]
								}
							}
						],
						has_more: false
					}),
					{ status: 200 }
				);
			}
			throw new Error(`Unexpected fetch: ${method} ${url}`);
		});

		const result = await runNotionTwoWaySync({
			db: mockD1,
			userId,
			conn: {
				target_database_id: dbId,
				target_database_title: 'Prepin Study Notes',
				target_title_prop: 'Title'
			},
			token: 'test-token'
		});

		expect(result.errors).toEqual([]);
		expect(result.pulled).toBe(1);
		expect(result.pulledNotes[0].markdown).toBe('Edited in Notion same minute!');
	});
});
