/**
 * Notion OAuth + REST API v2022-06-28 client and two-way note sync engine.
 */
import {
	computeNoteSyncHash,
	decryptNotionToken,
	encryptNotionToken
} from './notionCrypto.js';
import {
	markdownToNotionBlocks,
	notionBlocksToMarkdown,
	richTextToMarkdown
} from './notionMarkdown.js';
import { isPlainObject, safeJsonReviver } from './security.js';

export const NOTION_API_BASE = 'https://api.notion.com/v1';
export const NOTION_API_VERSION = '2022-06-28';
const DEFAULT_NOTION_AUTH_URL = 'https://api.notion.com/v1/oauth/authorize';
const NOTION_TOKEN_URL = 'https://api.notion.com/v1/oauth/token';
const MAX_RETRY_AFTER_MS = 3000;
const BLOCK_BATCH_SIZE = 100;

export class NotionApiError extends Error {
	/**
	 * @param {number} status
	 * @param {string} code
	 * @param {string} message
	 */
	constructor(status, code, message) {
		super(message);
		this.name = 'NotionApiError';
		this.status = status;
		this.code = code;
	}
}

/** @param {Record<string, any> | undefined} env */
export function getNotionConfig(env) {
	const clientId = String(env?.NOTION_CLIENT_ID || '').trim();
	const clientSecret = String(env?.NOTION_CLIENT_SECRET || '').trim();
	const authUrl = String(env?.NOTION_AUTH_URL || '').trim() || DEFAULT_NOTION_AUTH_URL;
	return {
		configured: Boolean(clientId && clientSecret),
		clientId,
		clientSecret,
		authUrl
	};
}

/**
 * Builds the Notion OAuth authorization URL cleanly even if NOTION_AUTH_URL
 * already contains default query parameters copied from the Notion dashboard.
 * @param {{ clientId: string; authUrl: string }} cfg
 * @param {string} redirectUri
 * @param {string} state
 */
export function buildNotionAuthorizeUrl(cfg, redirectUri, state) {
	const url = new URL(cfg.authUrl || DEFAULT_NOTION_AUTH_URL);
	url.searchParams.set('client_id', cfg.clientId);
	url.searchParams.set('response_type', 'code');
	url.searchParams.set('owner', 'user');
	url.searchParams.set('redirect_uri', redirectUri);
	url.searchParams.set('state', state);
	return url.toString();
}

/**
 * Exchanges an OAuth authorization code for a Notion access token using HTTP Basic Auth.
 * @param {{ clientId: string; clientSecret: string }} cfg
 * @param {string} code
 * @param {string} redirectUri
 */
export async function exchangeNotionOAuthCode(cfg, code, redirectUri) {
	const basic = btoa(`${cfg.clientId}:${cfg.clientSecret}`);
	const res = await fetch(NOTION_TOKEN_URL, {
		method: 'POST',
		headers: {
			Authorization: `Basic ${basic}`,
			'Content-Type': 'application/json',
			'Notion-Version': NOTION_API_VERSION
		},
		body: JSON.stringify({
			grant_type: 'authorization_code',
			code,
			redirect_uri: redirectUri
		}),
		signal: AbortSignal.timeout(10_000)
	});

	const data = /** @type {any} */ (await res.json().catch(() => ({})));
	if (!res.ok || !data?.access_token) {
		throw new NotionApiError(
			res.status,
			String(data?.error || 'oauth_exchange_failed'),
			String(data?.error_description || data?.message || `Notion token exchange failed (${res.status}).`)
		);
	}
	return data;
}

/**
 * @param {string} token
 * @param {string} path
 * @param {{ method?: string; body?: unknown }} [options]
 */
export async function notionRequest(token, path, options = {}) {
	const method = options.method || 'GET';
	/** @type {Record<string, string>} */
	const headers = {
		Authorization: `Bearer ${token}`,
		'Notion-Version': NOTION_API_VERSION
	};
	if (options.body !== undefined) {
		headers['Content-Type'] = 'application/json';
	}

	for (let attempt = 0; attempt < 3; attempt += 1) {
		const res = await fetch(`${NOTION_API_BASE}${path}`, {
			method,
			headers,
			body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
			signal: AbortSignal.timeout(10_000)
		});

		if (res.status === 429 && attempt < 2) {
			const retrySec = Number(res.headers.get('Retry-After') || '1');
			const waitMs = Math.min(MAX_RETRY_AFTER_MS, Math.max(400, Math.round(retrySec * 1000)));
			await new Promise((resolve) => setTimeout(resolve, waitMs));
			continue;
		}

		const data = /** @type {any} */ (await res.json().catch(() => ({})));
		if (!res.ok) {
			throw new NotionApiError(
				res.status,
				String(data?.code || 'notion_error'),
				String(data?.message || `Notion API request failed (${res.status}).`)
			);
		}
		return data;
	}

	throw new NotionApiError(429, 'rate_limited', 'Notion rate limit exceeded. Please retry shortly.');
}

/** @param {any} pageOrDb */
function extractObjectTitle(pageOrDb) {
	if (!pageOrDb || typeof pageOrDb !== 'object') return 'Untitled';
	if (pageOrDb.object === 'database') {
		const txt = (pageOrDb.title || []).map((/** @type {any} */ t) => t?.plain_text ?? '').join('').trim();
		return txt || 'Untitled Database';
	}
	const props = pageOrDb.properties || {};
	for (const val of Object.values(props)) {
		if (val && typeof val === 'object' && val.type === 'title') {
			const txt = (val.title || []).map((/** @type {any} */ t) => t?.plain_text ?? '').join('').trim();
			if (txt) return txt;
		}
	}
	return 'Untitled Page';
}

/**
 * Lists pages and databases shared with the connected Notion integration.
 * @param {string} token
 */
export async function searchNotionTargets(token) {
	const res = await notionRequest(token, '/search', {
		method: 'POST',
		body: {
			page_size: 100,
			sort: { direction: 'descending', timestamp: 'last_edited_time' }
		}
	});

	const databases = [];
	const pages = [];

	for (const item of res?.results || []) {
		if (!item || item.archived || item.in_trash) continue;
		const summary = {
			id: String(item.id),
			title: extractObjectTitle(item),
			icon: item.icon?.type === 'emoji' ? String(item.icon.emoji || '') : '',
			url: typeof item.url === 'string' ? item.url : '',
			lastEditedTime: typeof item.last_edited_time === 'string' ? item.last_edited_time : ''
		};
		if (item.object === 'database') {
			databases.push(summary);
		} else if (item.object === 'page') {
			pages.push(summary);
		}
	}

	return { databases, pages };
}

/** @param {any} db */
function resolveDatabaseTitleProp(db) {
	const props = db?.properties || {};
	for (const [name, def] of Object.entries(props)) {
		if (def && typeof def === 'object' && def.type === 'title') {
			return name;
		}
	}
	return 'Title';
}

const PREPIN_DATABASE_SCHEMA = {
	'Prepin Key': { rich_text: {} },
	Scope: {
		select: {
			options: [
				{ name: 'Question', color: 'blue' },
				{ name: 'Cheat Sheet', color: 'purple' },
				{ name: 'Study Note', color: 'green' }
			]
		}
	},
	Topic: { rich_text: {} },
	Tags: { multi_select: {} },
	Confidence: {
		select: {
			options: [
				{ name: '1 - Needs Work', color: 'red' },
				{ name: '2 - Getting There', color: 'yellow' },
				{ name: '3 - Solid', color: 'green' }
			]
		}
	},
	'Prepin Updated': { date: {} }
};

/**
 * Creates a structured "Prepin Study Notes" database under a shared Notion page.
 * @param {string} token
 * @param {string} parentPageId
 * @param {string} [title]
 */
export async function createPrepinDatabase(token, parentPageId, title = 'Prepin Study Notes') {
	const cleanTitle = String(title || '').trim().slice(0, 100) || 'Prepin Study Notes';
	const db = await notionRequest(token, '/databases', {
		method: 'POST',
		body: {
			parent: { type: 'page_id', page_id: parentPageId },
			icon: { type: 'emoji', emoji: '📚' },
			title: [{ type: 'text', text: { content: cleanTitle } }],
			properties: {
				Title: { title: {} },
				...PREPIN_DATABASE_SCHEMA
			}
		}
	});

	return {
		id: String(db.id),
		title: extractObjectTitle(db),
		titleProp: 'Title',
		url: typeof db.url === 'string' ? db.url : '',
		properties: db.properties || {}
	};
}

/**
 * Inspects an existing Notion database and ensures Prepin's metadata columns exist.
 * @param {string} token
 * @param {string} databaseId
 */
export async function prepareExistingDatabase(token, databaseId) {
	const db = await notionRequest(token, `/databases/${encodeURIComponent(databaseId)}`);
	if (db?.archived || db?.in_trash) {
		throw new NotionApiError(400, 'database_archived', 'Selected Notion database is archived.');
	}

	const titleProp = resolveDatabaseTitleProp(db);
	const existingProps = db?.properties || {};
	/** @type {Record<string, any>} */
	const missingProps = {};

	for (const [name, schema] of Object.entries(PREPIN_DATABASE_SCHEMA)) {
		if (!Object.prototype.hasOwnProperty.call(existingProps, name)) {
			missingProps[name] = schema;
		}
	}

	let finalDb = db;
	if (Object.keys(missingProps).length > 0) {
		finalDb = await notionRequest(token, `/databases/${encodeURIComponent(databaseId)}`, {
			method: 'PATCH',
			body: { properties: missingProps }
		});
	}

	return {
		id: String(finalDb.id),
		title: extractObjectTitle(finalDb),
		titleProp,
		url: typeof finalDb.url === 'string' ? finalDb.url : '',
		properties: finalDb.properties || existingProps
	};
}

/** @param {string} scope */
function scopeToNotionName(scope) {
	if (scope === 'item') return 'Question';
	if (scope === 'module') return 'Cheat Sheet';
	return 'Study Note';
}

/** @param {string | undefined | null} name */
function notionNameToScope(name) {
	const lower = String(name || '').trim().toLowerCase();
	if (lower === 'question' || lower === 'item') return 'item';
	if (lower === 'cheat sheet' || lower === 'module') return 'module';
	return 'page';
}

/** @param {number | undefined | null} confidence */
function confidenceToNotionName(confidence) {
	if (confidence === 1) return '1 - Needs Work';
	if (confidence === 2) return '2 - Getting There';
	if (confidence === 3) return '3 - Solid';
	return null;
}

/** @param {string | undefined | null} name */
function notionNameToConfidence(name) {
	const s = String(name || '').trim();
	if (s.startsWith('1')) return 1;
	if (s.startsWith('2')) return 2;
	if (s.startsWith('3')) return 3;
	return undefined;
}

/**
 * @param {any} note
 * @param {string} resolvedTitle
 * @param {string} titleProp
 * @param {Record<string, any>} dbProps
 */
function buildNotionProperties(note, resolvedTitle, titleProp, dbProps) {
	const safeTitle = String(resolvedTitle || note.title || note.key || 'Untitled Note')
		.trim()
		.slice(0, 2000);
	/** @type {Record<string, any>} */
	const props = {
		[titleProp]: {
			title: [{ type: 'text', text: { content: safeTitle } }]
		}
	};

	if (dbProps['Prepin Key']?.type === 'rich_text') {
		props['Prepin Key'] = {
			rich_text: [{ type: 'text', text: { content: String(note.key).slice(0, 2000) } }]
		};
	}
	if (dbProps.Scope?.type === 'select') {
		props.Scope = { select: { name: scopeToNotionName(note.scope) } };
	}
	if (dbProps.Topic?.type === 'rich_text') {
		props.Topic = {
			rich_text: [
				{
					type: 'text',
					text: { content: String(note.page || 'custom-notes').slice(0, 2000) }
				}
			]
		};
	}
	if (dbProps.Tags?.type === 'multi_select') {
		/** @type {string[]} */
		const tags = Array.isArray(note.tags)
			? note.tags
					.map((/** @type {unknown} */ t) => String(t).trim().replace(/,/g, '').slice(0, 80))
					.filter(Boolean)
					.slice(0, 12)
			: [];
		props.Tags = { multi_select: tags.map((/** @type {string} */ name) => ({ name })) };
	}
	if (dbProps.Confidence?.type === 'select') {
		const confName = confidenceToNotionName(note.confidence);
		props.Confidence = { select: confName ? { name: confName } : null };
	}
	if (dbProps['Prepin Updated']?.type === 'date') {
		props['Prepin Updated'] = {
			date: { start: new Date(note.updatedAt || Date.now()).toISOString() }
		};
	}

	return props;
}

/**
 * @param {any} page
 * @param {string} titleProp
 */
export function extractPrepinMetadataFromPage(page, titleProp) {
	const props = page?.properties || {};
	const titlePropVal =
		props[titleProp]?.type === 'title'
			? props[titleProp]
			: Object.values(props).find((p) => p && typeof p === 'object' && p.type === 'title');
	const title =
		(titlePropVal?.title || []).map((/** @type {any} */ t) => t?.plain_text ?? '').join('').trim() ||
		'Untitled Notion Note';

	const keyProp = props['Prepin Key'];
	const prepinKey =
		keyProp?.type === 'rich_text'
			? richTextToMarkdown(keyProp.rich_text).trim()
			: '';

	const scopeProp = props.Scope;
	const scope =
		scopeProp?.type === 'select' ? notionNameToScope(scopeProp.select?.name) : 'page';

	const topicProp = props.Topic;
	const pageTopic =
		topicProp?.type === 'rich_text'
			? (topicProp.rich_text || []).map((/** @type {any} */ t) => t?.plain_text ?? '').join('').trim() ||
				'custom-notes'
			: 'custom-notes';

	const tagsProp = props.Tags;
	const tags =
		tagsProp?.type === 'multi_select'
			? (tagsProp.multi_select || [])
					.map((/** @type {any} */ opt) =>
						String(opt?.name || '')
							.trim()
							.toLowerCase()
							.replace(/\s+/g, '-')
							.replace(/[^a-z0-9_-]/g, '')
							.slice(0, 24)
					)
					.filter(Boolean)
					.slice(0, 12)
			: [];

	const confProp = props.Confidence;
	const confidence =
		confProp?.type === 'select' ? notionNameToConfidence(confProp.select?.name) : undefined;

	return { title, prepinKey, scope, page: pageTopic, tags, confidence };
}

/**
 * Queries all active pages in a Notion database.
 * @param {string} token
 * @param {string} databaseId
 */
async function queryAllDatabasePages(token, databaseId) {
	const pages = [];
	let startCursor;
	for (let pageIdx = 0; pageIdx < 20; pageIdx += 1) {
		/** @type {Record<string, any>} */
		const body = { page_size: 100 };
		if (startCursor) body.start_cursor = startCursor;
		const res = await notionRequest(token, `/databases/${encodeURIComponent(databaseId)}/query`, {
			method: 'POST',
			body
		});
		for (const item of res?.results || []) {
			if (item && item.object === 'page') pages.push(item);
		}
		if (!res?.has_more || !res?.next_cursor) break;
		startCursor = res.next_cursor;
	}
	return pages;
}

/**
 * Fetches all child blocks (up to 2 nested levels) for a Notion page or block.
 * @param {string} token
 * @param {string} blockId
 * @param {number} [depth]
 * @returns {Promise<any[]>}
 */
async function fetchBlockTree(token, blockId, depth = 0) {
	const blocks = [];
	let startCursor;
	for (let pageIdx = 0; pageIdx < 10; pageIdx += 1) {
		const qs = new URLSearchParams({ page_size: '100' });
		if (startCursor) qs.set('start_cursor', startCursor);
		const res = await notionRequest(
			token,
			`/blocks/${encodeURIComponent(blockId)}/children?${qs.toString()}`
		);
		for (const b of res?.results || []) {
			if (!b || b.archived || b.in_trash) continue;
			if (
				b.has_children &&
				depth < 2 &&
				b.type !== 'child_page' &&
				b.type !== 'child_database'
			) {
				b.children = await fetchBlockTree(token, b.id, depth + 1);
			}
			blocks.push(b);
		}
		if (!res?.has_more || !res?.next_cursor) break;
		startCursor = res.next_cursor;
	}
	return blocks;
}

/**
 * @param {string} token
 * @param {string} blockId
 * @param {any[]} blocks
 */
async function appendBlocksInChunks(token, blockId, blocks) {
	for (let i = 0; i < blocks.length; i += BLOCK_BATCH_SIZE) {
		const chunk = blocks.slice(i, i + BLOCK_BATCH_SIZE);
		await notionRequest(token, `/blocks/${encodeURIComponent(blockId)}/children`, {
			method: 'PATCH',
			body: { children: chunk }
		});
	}
}

/**
 * @param {string} token
 * @param {string} pageId
 * @param {any[]} newBlocks
 */
async function replacePageBlocks(token, pageId, newBlocks) {
	const existing = [];
	let startCursor;
	for (let i = 0; i < 10; i += 1) {
		const qs = new URLSearchParams({ page_size: '100' });
		if (startCursor) qs.set('start_cursor', startCursor);
		const res = await notionRequest(
			token,
			`/blocks/${encodeURIComponent(pageId)}/children?${qs.toString()}`
		);
		for (const b of res?.results || []) {
			if (b?.id && !b.archived) existing.push(b.id);
		}
		if (!res?.has_more || !res?.next_cursor) break;
		startCursor = res.next_cursor;
	}

	// Delete in small batches of 3 to stay comfortably within Notion rate limits
	for (let i = 0; i < existing.length; i += 3) {
		await Promise.all(
			existing.slice(i, i + 3).map((id) =>
				notionRequest(token, `/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
					() => null
				)
			)
		);
	}

	if (newBlocks.length > 0) {
		await appendBlocksInChunks(token, pageId, newBlocks);
	}
}

/**
 * @param {string} token
 * @param {string} databaseId
 * @param {Record<string, any>} properties
 * @param {any[]} blocks
 */
async function createDatabasePage(token, databaseId, properties, blocks) {
	const firstChunk = blocks.slice(0, BLOCK_BATCH_SIZE);
	const page = await notionRequest(token, '/pages', {
		method: 'POST',
		body: {
			parent: { type: 'database_id', database_id: databaseId },
			properties,
			...(firstChunk.length > 0 ? { children: firstChunk } : {})
		}
	});
	if (blocks.length > BLOCK_BATCH_SIZE) {
		await appendBlocksInChunks(token, page.id, blocks.slice(BLOCK_BATCH_SIZE));
	}
	return page;
}

/** @param {string} notionPageId */
function generatePrepinKeyFromNotionId(notionPageId) {
	const compact = String(notionPageId || '').replace(/-/g, '').slice(0, 16);
	return `page:notion-${compact || crypto.randomUUID().slice(0, 12)}`;
}

/** @param {unknown} raw */
function safeParseJson(raw) {
	if (typeof raw !== 'string' || !raw) return null;
	try {
		return JSON.parse(raw, safeJsonReviver);
	} catch {
		return null;
	}
}

/** @param {string} iso */
function parseIsoMs(iso) {
	if (!iso) return 0;
	const ms = Date.parse(iso);
	return Number.isFinite(ms) ? ms : 0;
}

/**
 * Loads and decrypts the user's Notion connection row from D1.
 * @param {any} db
 * @param {string} userId
 * @param {string} secret
 */
export async function getUserNotionConnection(db, userId, secret) {
	const row = await db
		.prepare('SELECT * FROM notion_connections WHERE user_id = ?')
		.bind(userId)
		.first();
	if (!row) return null;
	const token = await decryptNotionToken(row.access_token_enc, secret);
	return { row, token };
}

/**
 * Saves or updates an encrypted Notion OAuth connection for a Prepin user.
 * @param {any} db
 * @param {string} userId
 * @param {string} secret
 * @param {any} tokenPayload
 */
export async function saveUserNotionConnection(db, userId, secret, tokenPayload) {
	const now = Date.now();
	const encrypted = await encryptNotionToken(tokenPayload.access_token, secret);
	const workspaceId = String(tokenPayload.workspace_id || 'unknown');
	const workspaceName = tokenPayload.workspace_name ? String(tokenPayload.workspace_name) : null;
	const workspaceIcon = tokenPayload.workspace_icon ? String(tokenPayload.workspace_icon) : null;
	const botId = String(tokenPayload.bot_id || '');
	const duplicatedTemplateId =
		typeof tokenPayload.duplicated_template_id === 'string' && tokenPayload.duplicated_template_id
			? tokenPayload.duplicated_template_id
			: null;

	await db
		.prepare(
			`INSERT INTO notion_connections (
				user_id, workspace_id, workspace_name, workspace_icon, bot_id,
				access_token_enc, target_database_id, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(user_id) DO UPDATE SET
				workspace_id = excluded.workspace_id,
				workspace_name = excluded.workspace_name,
				workspace_icon = excluded.workspace_icon,
				bot_id = excluded.bot_id,
				access_token_enc = excluded.access_token_enc,
				updated_at = excluded.updated_at`
		)
		.bind(
			userId,
			workspaceId,
			workspaceName,
			workspaceIcon,
			botId,
			encrypted,
			duplicatedTemplateId,
			now,
			now
		)
		.run();
}

/**
 * Executes a bounded two-way sync pass between Prepin D1 `notes` and the user's linked Notion database.
 * Processes up to `maxOps` mutating Notion operations per request so Cloudflare Workers subrequest limits
 * are never exceeded; returns `hasMore: true` when additional passes should continue.
 *
 * @param {{
 *   db: any;
 *   userId: string;
 *   conn: any;
 *   token: string;
 *   titlesByKey?: Record<string, string>;
 *   maxOps?: number;
 * }} params
 */
export async function runNotionTwoWaySync({
	db,
	userId,
	conn,
	token,
	titlesByKey = {},
	maxOps = 10
}) {
	if (!conn?.target_database_id) {
		throw new NotionApiError(400, 'no_target_database', 'Select a Notion page or database first.');
	}

	const dbMeta = await prepareExistingDatabase(token, conn.target_database_id);
	const titleProp = dbMeta.titleProp;
	const dbProps = dbMeta.properties;

	if (dbMeta.title !== conn.target_database_title || titleProp !== conn.target_title_prop) {
		await db
			.prepare(
				'UPDATE notion_connections SET target_database_title = ?, target_title_prop = ?, updated_at = ? WHERE user_id = ?'
			)
			.bind(dbMeta.title, titleProp, Date.now(), userId)
			.run();
	}

	const [notesRes, linksRes, notionPages] = await Promise.all([
		db
			.prepare('SELECT key, data_json, updated_at, deleted_at FROM notes WHERE user_id = ?')
			.bind(userId)
			.all(),
		db
			.prepare('SELECT * FROM notion_note_links WHERE user_id = ?')
			.bind(userId)
			.all(),
		queryAllDatabasePages(token, conn.target_database_id)
	]);

	/** @type {Map<string, { key: string; record: any; updatedAt: number; deletedAt: number | null }>} */
	const prepinNotes = new Map();
	for (const r of notesRes.results || []) {
		prepinNotes.set(r.key, {
			key: r.key,
			record: safeParseJson(r.data_json),
			updatedAt: Number(r.updated_at || 0),
			deletedAt: r.deleted_at !== null && r.deleted_at !== undefined ? Number(r.deleted_at) : null
		});
	}

	/** @type {Map<string, any>} */
	const linkByKey = new Map();
	/** @type {Map<string, any>} */
	const linkByPageId = new Map();
	for (const l of linksRes.results || []) {
		linkByKey.set(l.note_key, l);
		linkByPageId.set(l.notion_page_id, l);
	}

	/** @type {Map<string, any>} */
	const notionPageById = new Map();
	/** @type {Map<string, any>} */
	const unlinkedNotionByPrepinKey = new Map();
	for (const page of notionPages) {
		notionPageById.set(page.id, page);
		if (!linkByPageId.has(page.id)) {
			const meta = extractPrepinMetadataFromPage(page, titleProp);
			if (meta.prepinKey) {
				unlinkedNotionByPrepinKey.set(meta.prepinKey, page);
			}
		}
	}

	/** @type {Array<{ kind: string; [k: string]: any }>} */
	const ops = [];
	const handledNotionIds = new Set();

	// 1. Inspect all Prepin notes (active & tombstoned) + existing links
	const allKeys = new Set([...prepinNotes.keys(), ...linkByKey.keys()]);
	for (const key of allKeys) {
		const noteRow = prepinNotes.get(key);
		const link = linkByKey.get(key);
		const note = noteRow && !noteRow.deletedAt && noteRow.record ? noteRow.record : null;
		const resolvedTitle =
			(note?.title && String(note.title).trim()) ||
			(typeof titlesByKey[key] === 'string' && titlesByKey[key].trim()) ||
			key;

		if (link) {
			handledNotionIds.add(link.notion_page_id);
			const activeNotionPage = notionPageById.get(link.notion_page_id);

			if (link.archived) {
				// Re-created locally after previous archive?
				if (note && noteRow && noteRow.updatedAt > Number(link.prepin_updated_at || 0)) {
					ops.push({ kind: 'create_in_notion', key, note, resolvedTitle });
				}
				continue;
			}

			if (!note) {
				// Note deleted in Prepin
				const delAt = noteRow?.deletedAt || Number(link.updated_at || 0);
				if (activeNotionPage) {
					const notionEditedMs = parseIsoMs(activeNotionPage.last_edited_time);
					if (notionEditedMs > delAt && notionEditedMs > Number(link.notion_last_edited_at || 0)) {
						ops.push({ kind: 'pull_from_notion', key, notionPage: activeNotionPage, link });
					} else {
						ops.push({ kind: 'archive_in_notion', key, notionPage: activeNotionPage, link });
					}
				} else {
					ops.push({ kind: 'mark_link_archived', key, link });
				}
				continue;
			}

			// Active in Prepin & linked
			const prepinHash = await computeNoteSyncHash({
				title: resolvedTitle,
				scope: note.scope,
				page: note.page,
				tags: note.tags || [],
				confidence: note.confidence,
				markdown: note.markdown || ''
			});
			const prepinUpdatedAt = Number(noteRow?.updatedAt || note.updatedAt || 0);
			const prepinChanged =
				prepinUpdatedAt > Number(link.prepin_updated_at || 0) &&
				prepinHash !== link.content_hash;

			if (!activeNotionPage) {
				// Linked page is missing from active DB query — check if archived/trashed in Notion
				ops.push({
					kind: 'check_missing_notion',
					key,
					note,
					noteUpdatedAt: prepinUpdatedAt,
					resolvedTitle,
					prepinHash,
					prepinChanged,
					link
				});
				continue;
			}

			const notionEditedMs = parseIsoMs(activeNotionPage.last_edited_time);
			const recentlySyncedSameMinute =
				notionEditedMs === Number(link.notion_last_edited_at || 0) &&
				Date.now() - Number(link.updated_at || 0) < 90_000;
			const notionChanged =
				notionEditedMs > Number(link.notion_last_edited_at || 0) || recentlySyncedSameMinute;

			if (prepinChanged && !notionChanged) {
				ops.push({
					kind: 'update_in_notion',
					key,
					note,
					noteUpdatedAt: prepinUpdatedAt,
					resolvedTitle,
					prepinHash,
					notionPage: activeNotionPage,
					link
				});
			} else if (notionChanged && !prepinChanged) {
				ops.push({
					kind: 'pull_from_notion',
					key,
					notionPage: activeNotionPage,
					existingNote: note,
					link
				});
			} else if (prepinChanged && notionChanged) {
				if (prepinUpdatedAt >= notionEditedMs) {
					ops.push({
						kind: 'update_in_notion',
						key,
						note,
						noteUpdatedAt: prepinUpdatedAt,
						resolvedTitle,
						prepinHash,
						notionPage: activeNotionPage,
						link
					});
				} else {
					ops.push({
						kind: 'pull_from_notion',
						key,
						notionPage: activeNotionPage,
						existingNote: note,
						link
					});
				}
			}
			continue;
		}

		// Unlinked Prepin note
		if (!note) continue;
		const matchedNotionPage = unlinkedNotionByPrepinKey.get(key);
		if (matchedNotionPage) {
			handledNotionIds.add(matchedNotionPage.id);
			const prepinUpdatedAt = Number(noteRow?.updatedAt || note.updatedAt || 0);
			const notionEditedMs = parseIsoMs(matchedNotionPage.last_edited_time);
			const prepinHash = await computeNoteSyncHash({
				title: resolvedTitle,
				scope: note.scope,
				page: note.page,
				tags: note.tags || [],
				confidence: note.confidence,
				markdown: note.markdown || ''
			});
			if (prepinUpdatedAt >= notionEditedMs) {
				ops.push({
					kind: 'update_in_notion',
					key,
					note,
					noteUpdatedAt: prepinUpdatedAt,
					resolvedTitle,
					prepinHash,
					notionPage: matchedNotionPage,
					link: null
				});
			} else {
				ops.push({
					kind: 'pull_from_notion',
					key,
					notionPage: matchedNotionPage,
					existingNote: note,
					link: null
				});
			}
		} else {
			ops.push({ kind: 'create_in_notion', key, note, resolvedTitle });
		}
	}

	// 2. Inspect Notion pages not yet handled (brand new pages created directly in Notion)
	for (const page of notionPages) {
		if (handledNotionIds.has(page.id)) continue;
		const meta = extractPrepinMetadataFromPage(page, titleProp);
		const candidateKey = meta.prepinKey || generatePrepinKeyFromNotionId(page.id);
		const existingRow = prepinNotes.get(candidateKey);
		const notionEditedMs = parseIsoMs(page.last_edited_time);
		if (existingRow?.deletedAt && existingRow.deletedAt >= notionEditedMs) {
			// Deleted in Prepin more recently than Notion edit -> archive in Notion
			ops.push({ kind: 'archive_in_notion', key: candidateKey, notionPage: page, link: null });
		} else {
			ops.push({
				kind: 'pull_from_notion',
				key: candidateKey,
				notionPage: page,
				existingNote: existingRow && !existingRow.deletedAt ? existingRow.record : null,
				link: null,
				backfillKeyInNotion: !meta.prepinKey
			});
		}
	}

	// Process bounded batch per request
	const batch = ops.slice(0, maxOps);
	const hasMore = ops.length > maxOps;

	const stats = {
		pushed: 0,
		pulled: 0,
		archivedInNotion: 0,
		deletedInPrepin: 0,
		skipped: 0,
		errors: /** @type {Array<{ key: string; message: string }>} */ ([])
	};
	const pulledNotes = [];
	const deletedKeys = [];
	const d1Statements = [];
	let d1NotesMutated = false;

	for (const op of batch) {
		const now = Date.now();
		try {
			if (op.kind === 'mark_link_archived') {
				d1Statements.push(
					db
						.prepare(
							'UPDATE notion_note_links SET archived = 1, updated_at = ? WHERE user_id = ? AND note_key = ?'
						)
						.bind(now, userId, op.key)
				);
				stats.skipped += 1;
				continue;
			}

			if (op.kind === 'create_in_notion') {
				const blocks = markdownToNotionBlocks(op.note.markdown || '');
				const properties = buildNotionProperties(op.note, op.resolvedTitle, titleProp, dbProps);
				const created = await createDatabasePage(token, conn.target_database_id, properties, blocks);
				const prepinHash = await computeNoteSyncHash({
					title: op.resolvedTitle,
					scope: op.note.scope,
					page: op.note.page,
					tags: op.note.tags || [],
					confidence: op.note.confidence,
					markdown: op.note.markdown || ''
				});
				const notionEditedMs = parseIsoMs(created.last_edited_time) || now;
				const prepinUpdatedAt = Number(op.note.updatedAt || now);
				d1Statements.push(
					db
						.prepare(
							`INSERT INTO notion_note_links (
								user_id, note_key, notion_page_id, notion_url, content_hash,
								notion_last_edited_at, prepin_updated_at, archived, updated_at
							) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
							ON CONFLICT(user_id, note_key) DO UPDATE SET
								notion_page_id = excluded.notion_page_id,
								notion_url = excluded.notion_url,
								content_hash = excluded.content_hash,
								notion_last_edited_at = excluded.notion_last_edited_at,
								prepin_updated_at = excluded.prepin_updated_at,
								archived = 0,
								updated_at = excluded.updated_at`
						)
						.bind(
							userId,
							op.key,
							created.id,
							created.url || null,
							prepinHash,
							notionEditedMs,
							prepinUpdatedAt,
							now
						)
				);
				stats.pushed += 1;
				continue;
			}

			if (op.kind === 'update_in_notion') {
				const blocks = markdownToNotionBlocks(op.note.markdown || '');
				const properties = buildNotionProperties(op.note, op.resolvedTitle, titleProp, dbProps);
				await notionRequest(token, `/pages/${encodeURIComponent(op.notionPage.id)}`, {
					method: 'PATCH',
					body: { properties }
				});
				await replacePageBlocks(token, op.notionPage.id, blocks);
				const refreshed = await notionRequest(
					token,
					`/pages/${encodeURIComponent(op.notionPage.id)}`
				);
				const notionEditedMs = parseIsoMs(refreshed.last_edited_time) || now;
				d1Statements.push(
					db
						.prepare(
							`INSERT INTO notion_note_links (
								user_id, note_key, notion_page_id, notion_url, content_hash,
								notion_last_edited_at, prepin_updated_at, archived, updated_at
							) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
							ON CONFLICT(user_id, note_key) DO UPDATE SET
								notion_page_id = excluded.notion_page_id,
								notion_url = excluded.notion_url,
								content_hash = excluded.content_hash,
								notion_last_edited_at = excluded.notion_last_edited_at,
								prepin_updated_at = excluded.prepin_updated_at,
								archived = 0,
								updated_at = excluded.updated_at`
						)
						.bind(
							userId,
							op.key,
							op.notionPage.id,
							refreshed.url || op.notionPage.url || null,
							op.prepinHash,
							notionEditedMs,
							op.noteUpdatedAt,
							now
						)
				);
				stats.pushed += 1;
				continue;
			}

			if (op.kind === 'archive_in_notion') {
				await notionRequest(token, `/pages/${encodeURIComponent(op.notionPage.id)}`, {
					method: 'PATCH',
					body: { archived: true }
				});
				d1Statements.push(
					db
						.prepare(
							`INSERT INTO notion_note_links (
								user_id, note_key, notion_page_id, notion_url, content_hash,
								notion_last_edited_at, prepin_updated_at, archived, updated_at
							) VALUES (?, ?, ?, ?, '', ?, ?, 1, ?)
							ON CONFLICT(user_id, note_key) DO UPDATE SET
								archived = 1,
								notion_last_edited_at = excluded.notion_last_edited_at,
								updated_at = excluded.updated_at`
						)
						.bind(
							userId,
							op.key,
							op.notionPage.id,
							op.notionPage.url || null,
							parseIsoMs(op.notionPage.last_edited_time) || now,
							now,
							now
						)
				);
				stats.archivedInNotion += 1;
				continue;
			}

			if (op.kind === 'check_missing_notion') {
				let remotePage = null;
				try {
					remotePage = await notionRequest(
						token,
						`/pages/${encodeURIComponent(op.link.notion_page_id)}`
					);
				} catch (err) {
					if (err instanceof NotionApiError && err.status === 404) {
						remotePage = { archived: true, last_edited_time: new Date(now).toISOString() };
					} else {
						throw err;
					}
				}
				const notionEditedMs = parseIsoMs(remotePage.last_edited_time) || now;
				if (remotePage.archived || remotePage.in_trash) {
					if (op.prepinChanged && op.noteUpdatedAt > notionEditedMs) {
						// Re-create in Notion because user edited locally after archiving in Notion
						const blocks = markdownToNotionBlocks(op.note.markdown || '');
						const properties = buildNotionProperties(op.note, op.resolvedTitle, titleProp, dbProps);
						const created = await createDatabasePage(token, conn.target_database_id, properties, blocks);
						d1Statements.push(
							db
								.prepare(
									'UPDATE notion_note_links SET notion_page_id = ?, notion_url = ?, content_hash = ?, notion_last_edited_at = ?, prepin_updated_at = ?, archived = 0, updated_at = ? WHERE user_id = ? AND note_key = ?'
								)
								.bind(
									created.id,
									created.url || null,
									op.prepinHash,
									parseIsoMs(created.last_edited_time) || now,
									op.noteUpdatedAt,
									now,
									userId,
									op.key
								)
						);
						stats.pushed += 1;
					} else {
						// Delete in Prepin D1 (use `now` floor in case Notion rounded last_edited_time to the minute)
						const deletedAt = Math.max(
							notionEditedMs,
							Number(op.link.prepin_updated_at || 0) + 1,
							now
						);
						d1NotesMutated = true;
						deletedKeys.push({ key: op.key, deletedAt });
						d1Statements.push(
							db
								.prepare(
									'UPDATE notion_note_links SET archived = 1, notion_last_edited_at = ?, updated_at = ? WHERE user_id = ? AND note_key = ?'
								)
								.bind(notionEditedMs, now, userId, op.key)
						);
						stats.deletedInPrepin += 1;
					}
				} else {
					// Page still exists somewhere (e.g. moved out of database) — mark archived link cleanly
					d1Statements.push(
						db
							.prepare(
								'UPDATE notion_note_links SET archived = 1, updated_at = ? WHERE user_id = ? AND note_key = ?'
							)
							.bind(now, userId, op.key)
					);
					stats.skipped += 1;
				}
				continue;
			}

			if (op.kind === 'pull_from_notion') {
				const meta = extractPrepinMetadataFromPage(op.notionPage, titleProp);
				const blocks = await fetchBlockTree(token, op.notionPage.id);
				const markdown = notionBlocksToMarkdown(blocks);
				const notionEditedMs = parseIsoMs(op.notionPage.last_edited_time) || now;

				const existing = op.existingNote;
				const nextRecord = {
					key: op.key,
					scope: existing?.scope || meta.scope || 'page',
					page: existing?.page || meta.page || 'custom-notes',
					title: meta.title || existing?.title,
					markdown,
					tags: meta.tags.length > 0 ? meta.tags : existing?.tags || [],
					...(meta.confidence !== undefined
						? { confidence: meta.confidence }
						: existing?.confidence !== undefined
							? { confidence: existing.confidence }
							: {}),
					createdAt: existing?.createdAt || parseIsoMs(op.notionPage.created_time) || now,
					updatedAt: Math.max(notionEditedMs, now)
				};

				const resolvedPullTitle =
					nextRecord.title ||
					(typeof titlesByKey[op.key] === 'string' && titlesByKey[op.key].trim()) ||
					op.key;
				const nextHash = await computeNoteSyncHash({
					title: resolvedPullTitle,
					scope: nextRecord.scope,
					page: nextRecord.page,
					tags: nextRecord.tags,
					confidence: nextRecord.confidence,
					markdown: nextRecord.markdown
				});

				// If content hash is identical to last synced hash, only advance Notion watermark
				if (op.link && nextHash === op.link.content_hash) {
					d1Statements.push(
						db
							.prepare(
								'UPDATE notion_note_links SET notion_last_edited_at = ?, notion_url = ?, updated_at = ? WHERE user_id = ? AND note_key = ?'
							)
							.bind(notionEditedMs, op.notionPage.url || null, now, userId, op.key)
					);
					stats.skipped += 1;
					continue;
				}

				let finalNotionEditedMs = notionEditedMs;
				if (op.backfillKeyInNotion && dbProps['Prepin Key']?.type === 'rich_text') {
					const patched = await notionRequest(
						token,
						`/pages/${encodeURIComponent(op.notionPage.id)}`,
						{
							method: 'PATCH',
							body: {
								properties: {
									'Prepin Key': {
										rich_text: [{ type: 'text', text: { content: op.key.slice(0, 2000) } }]
									}
								}
							}
						}
					);
					finalNotionEditedMs = parseIsoMs(patched.last_edited_time) || notionEditedMs;
				}

				d1NotesMutated = true;
				pulledNotes.push(nextRecord);
				d1Statements.push(
					db
						.prepare(
							`INSERT INTO notion_note_links (
								user_id, note_key, notion_page_id, notion_url, content_hash,
								notion_last_edited_at, prepin_updated_at, archived, updated_at
							) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
							ON CONFLICT(user_id, note_key) DO UPDATE SET
								notion_page_id = excluded.notion_page_id,
								notion_url = excluded.notion_url,
								content_hash = excluded.content_hash,
								notion_last_edited_at = excluded.notion_last_edited_at,
								prepin_updated_at = excluded.prepin_updated_at,
								archived = 0,
								updated_at = excluded.updated_at`
						)
						.bind(
							userId,
							op.key,
							op.notionPage.id,
							op.notionPage.url || null,
							nextHash,
							finalNotionEditedMs,
							nextRecord.updatedAt,
							now
						)
				);
				stats.pulled += 1;
			}
		} catch (err) {
			if (err instanceof NotionApiError && err.status === 401) {
				throw err;
			}
			stats.errors.push({
				key: op.key,
				message: err instanceof Error ? err.message : 'Sync failed for note.'
			});
		}
	}

	let nextServerSeq = null;
	if (d1NotesMutated) {
		const seqNow = Date.now();
		const seqRow = await db
			.prepare('UPDATE users SET sync_seq = sync_seq + 1, updated_at = ? WHERE id = ? RETURNING sync_seq')
			.bind(seqNow, userId)
			.first();
		nextServerSeq = Number(seqRow?.sync_seq ?? 1);

		for (const rec of pulledNotes) {
			d1Statements.push(
				db
					.prepare(
						`INSERT INTO notes (user_id, key, data_json, updated_at, deleted_at, server_seq)
						 VALUES (?, ?, ?, ?, NULL, ?)
						 ON CONFLICT(user_id, key) DO UPDATE SET
						   data_json = excluded.data_json,
						   deleted_at = NULL,
						   updated_at = excluded.updated_at,
						   server_seq = excluded.server_seq`
					)
					.bind(userId, rec.key, JSON.stringify(rec), rec.updatedAt, nextServerSeq)
			);
		}
		for (const del of deletedKeys) {
			d1Statements.push(
				db
					.prepare(
						`INSERT INTO notes (user_id, key, data_json, updated_at, deleted_at, server_seq)
						 VALUES (?, ?, NULL, ?, ?, ?)
						 ON CONFLICT(user_id, key) DO UPDATE SET
						   data_json = NULL,
						   deleted_at = excluded.deleted_at,
						   updated_at = excluded.updated_at,
						   server_seq = excluded.server_seq`
					)
					.bind(userId, del.key, del.deletedAt, del.deletedAt, nextServerSeq)
			);
		}
	}

	const completedAt = Date.now();
	if (!hasMore) {
		d1Statements.push(
			db
				.prepare('UPDATE notion_connections SET last_sync_at = ?, updated_at = ? WHERE user_id = ?')
				.bind(completedAt, completedAt, userId)
		);
	}

	for (let i = 0; i < d1Statements.length; i += 50) {
		await db.batch(d1Statements.slice(i, i + 50));
	}

	return {
		...stats,
		hasMore,
		remaining: Math.max(0, ops.length - batch.length),
		totalPending: ops.length,
		lastSyncAt: hasMore ? conn.last_sync_at ?? null : completedAt,
		serverSeq: nextServerSeq,
		pulledNotes,
		deletedKeys
	};
}

/**
 * Validates plain-object target payload safely.
 * @param {unknown} body
 */
export function parseTargetSelectionBody(body) {
	if (!isPlainObject(body)) return null;
	const mode = body.mode === 'create_in_page' ? 'create_in_page' : body.mode === 'existing_database' ? 'existing_database' : null;
	if (!mode) return null;
	const id = typeof body.id === 'string' ? body.id.trim() : '';
	if (!id || id.length > 128) return null;
	const title = typeof body.title === 'string' ? body.title.trim().slice(0, 100) : '';
	return { mode, id, title };
}
