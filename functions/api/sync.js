/**
 * Cloudflare D1 incremental delta sync endpoint.
 * Routes:
 *   GET  /api/sync?since=<seq>  -> returns rows with server_seq > since
 *   POST /api/sync              -> applies local mutations (merge or replace) + returns server deltas
 */
import { jsonResponse, requireAuthenticatedUser } from '../_lib/session.js';
import {
	enforceRateLimit,
	isPlainObject,
	readJsonBodyWithLimit,
	safeJsonReviver
} from '../_lib/security.js';
import { captureServerEvent } from '../_lib/posthog.js';

const BATCH_SIZE = 50;
const MAX_SYNC_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_NOTES_PER_SYNC = 2000;
const MAX_CARDS_PER_SYNC = 2000;
const MAX_REVLOGS_PER_SYNC = 5000;
const MAX_KV_PER_SYNC = 50;
const MAX_KEY_LENGTH = 256;
const MAX_RECORD_JSON_CHARS = 65_536;
const MAX_REVLOG_JSON_CHARS = 4_096;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

export const ALLOWED_KV_KEYS = new Set([
	'cr-roadmap-checks-v1',
	'cr-roadmap-activity-v1',
	'cr-roadmap-theme-v1',
	'cr-roadmap-sidebar-v1',
	'cr-roadmap-concept-queue-v1',
	'os_gamification_v1',
	'pawel_roadmap_v1',
	'auth_checklist_v1',
	'roadmap-state',
	'training_log_v3'
]);

/**
 * Clamps client-supplied timestamps to prevent future-timestamp LWW poisoning.
 * @param {unknown} rawTs
 * @param {number} now
 */
export function clampClientTimestamp(rawTs, now) {
	const num = Number(rawTs);
	if (!Number.isFinite(num) || num <= 0) return now;
	return Math.min(Math.floor(num), now + MAX_CLOCK_SKEW_MS);
}

/**
 * @param {unknown} rawKey
 * @returns {string | null}
 */
function sanitizeSyncKey(rawKey) {
	if (typeof rawKey !== 'string') return null;
	const trimmed = rawKey.trim();
	if (!trimmed || trimmed.length > MAX_KEY_LENGTH) return null;
	return trimmed;
}

/**
 * @param {any} db
 * @param {any[]} statements
 */
async function runBatched(db, statements) {
	for (let i = 0; i < statements.length; i += BATCH_SIZE) {
		await db.batch(statements.slice(i, i + BATCH_SIZE));
	}
}

/** @param {unknown} raw */
function safeParse(raw) {
	if (typeof raw !== 'string' || !raw) return null;
	try {
		return JSON.parse(raw, safeJsonReviver);
	} catch {
		return null;
	}
}

/**
 * @param {any} db
 * @param {string} userId
 * @param {number} since
 */
async function fetchDeltasSince(db, userId, since) {
	const [notesRes, cardsRes, revlogsRes, kvRes] = await db.batch([
		db
			.prepare(
				'SELECT key, data_json, updated_at, deleted_at, server_seq FROM notes WHERE user_id = ? AND server_seq > ?'
			)
			.bind(userId, since),
		db
			.prepare(
				'SELECT key, data_json, updated_at, deleted_at, server_seq FROM cards WHERE user_id = ? AND server_seq > ?'
			)
			.bind(userId, since),
		db
			.prepare(
				'SELECT rev_key, data_json, review_at, server_seq FROM revlogs WHERE user_id = ? AND server_seq > ?'
			)
			.bind(userId, since),
		db
			.prepare(
				'SELECT key, data_json, updated_at, server_seq FROM kv WHERE user_id = ? AND server_seq > ?'
			)
			.bind(userId, since)
	]);

	return {
		notes: (notesRes.results ?? []).map((/** @type {any} */ r) => ({
			key: r.key,
			record: safeParse(r.data_json),
			updatedAt: Number(r.updated_at),
			deletedAt: r.deleted_at !== null && r.deleted_at !== undefined ? Number(r.deleted_at) : null,
			serverSeq: Number(r.server_seq)
		})),
		cards: (cardsRes.results ?? []).map((/** @type {any} */ r) => ({
			key: r.key,
			record: safeParse(r.data_json),
			updatedAt: Number(r.updated_at),
			deletedAt: r.deleted_at !== null && r.deleted_at !== undefined ? Number(r.deleted_at) : null,
			serverSeq: Number(r.server_seq)
		})),
		revlogs: (revlogsRes.results ?? [])
			.map((/** @type {any} */ r) => ({
				revKey: r.rev_key,
				record: safeParse(r.data_json),
				reviewAt: Number(r.review_at),
				serverSeq: Number(r.server_seq)
			}))
			.filter((/** @type {any} */ r) => r.record !== null),
		kv: (kvRes.results ?? [])
			.filter((/** @type {any} */ r) => ALLOWED_KV_KEYS.has(r.key))
			.map((/** @type {any} */ r) => ({
				key: r.key,
				value: safeParse(r.data_json),
				updatedAt: Number(r.updated_at),
				serverSeq: Number(r.server_seq)
			}))
	};
}

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet({ request, env }) {
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `user:${userId}:get`);
	if (limited) return limited;

	const url = new URL(request.url);
	const rawSince = Number(url.searchParams.get('since') ?? '0');
	const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

	const serverSeq = Number(auth.userRow?.sync_seq ?? 0);
	if (since >= serverSeq) {
		return jsonResponse({
			serverSeq,
			notes: [],
			cards: [],
			revlogs: [],
			kv: []
		});
	}

	const deltas = await fetchDeltasSince(env.DB, userId, since);
	return jsonResponse({ serverSeq, ...deltas });
}

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const startMs = Date.now();
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const userId = auth.session.uid;
	const limited = await enforceRateLimit(env, 'RL_SYNC', `user:${userId}:post`);
	if (limited) return limited;

	const parsed = await readJsonBodyWithLimit(request, MAX_SYNC_BODY_BYTES);
	if (parsed.error) return parsed.error;
	const body = parsed.data;

	if (!isPlainObject(body)) {
		return jsonResponse({ error: 'Sync payload must be a JSON object.' }, 400);
	}

	if (
		(body.notes !== undefined && !Array.isArray(body.notes)) ||
		(body.cards !== undefined && !Array.isArray(body.cards)) ||
		(body.revlogs !== undefined && !Array.isArray(body.revlogs)) ||
		(body.kv !== undefined && !Array.isArray(body.kv))
	) {
		return jsonResponse({ error: 'Invalid sync collection format.' }, 400);
	}

	const mode = body.mode === 'replace' ? 'replace' : 'merge';
	const rawSince = Number(body.since ?? 0);
	const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

	const notes = body.notes ?? [];
	const cards = body.cards ?? [];
	const revlogs = body.revlogs ?? [];
	const kv = body.kv ?? [];

	if (
		notes.length > MAX_NOTES_PER_SYNC ||
		cards.length > MAX_CARDS_PER_SYNC ||
		revlogs.length > MAX_REVLOGS_PER_SYNC ||
		kv.length > MAX_KV_PER_SYNC
	) {
		return jsonResponse({ error: 'Sync batch exceeds allowed item limits.' }, 400);
	}

	const now = Date.now();
	const validatedNotes = [];
	for (const n of notes) {
		if (!isPlainObject(n)) return jsonResponse({ error: 'Invalid note delta.' }, 400);
		const key = sanitizeSyncKey(n.key);
		if (!key) return jsonResponse({ error: 'Invalid note key.' }, 400);
		const deletedAt = n.deletedAt ? clampClientTimestamp(n.deletedAt, now) : null;
		const updatedAt = clampClientTimestamp(n.updatedAt, now);
		let dataJson = null;
		if (!deletedAt) {
			if (!isPlainObject(n.record)) {
				return jsonResponse({ error: 'Invalid note record.' }, 400);
			}
			dataJson = JSON.stringify(n.record);
			if (dataJson.length > MAX_RECORD_JSON_CHARS) {
				return jsonResponse({ error: 'Note record exceeds size limit.' }, 400);
			}
		}
		validatedNotes.push({ key, dataJson, updatedAt, deletedAt });
	}

	const validatedCards = [];
	for (const c of cards) {
		if (!isPlainObject(c)) return jsonResponse({ error: 'Invalid card delta.' }, 400);
		const key = sanitizeSyncKey(c.key);
		if (!key) return jsonResponse({ error: 'Invalid card key.' }, 400);
		const deletedAt = c.deletedAt ? clampClientTimestamp(c.deletedAt, now) : null;
		const updatedAt = clampClientTimestamp(c.updatedAt, now);
		let dataJson = null;
		if (!deletedAt) {
			if (!isPlainObject(c.record)) {
				return jsonResponse({ error: 'Invalid card record.' }, 400);
			}
			dataJson = JSON.stringify(c.record);
			if (dataJson.length > MAX_RECORD_JSON_CHARS) {
				return jsonResponse({ error: 'Card record exceeds size limit.' }, 400);
			}
		}
		validatedCards.push({ key, dataJson, updatedAt, deletedAt });
	}

	const validatedRevlogs = [];
	for (const r of revlogs) {
		if (!isPlainObject(r)) return jsonResponse({ error: 'Invalid revlog delta.' }, 400);
		const revKey = sanitizeSyncKey(r.revKey);
		if (!revKey || !isPlainObject(r.record)) {
			return jsonResponse({ error: 'Invalid revlog record.' }, 400);
		}
		const dataJson = JSON.stringify(r.record);
		if (dataJson.length > MAX_REVLOG_JSON_CHARS) {
			return jsonResponse({ error: 'Revlog record exceeds size limit.' }, 400);
		}
		validatedRevlogs.push({
			revKey,
			dataJson,
			reviewAt: clampClientTimestamp(r.reviewAt, now)
		});
	}

	const validatedKv = [];
	for (const item of kv) {
		if (!isPlainObject(item)) return jsonResponse({ error: 'Invalid KV delta.' }, 400);
		const key = sanitizeSyncKey(item.key);
		if (!key || !ALLOWED_KV_KEYS.has(key)) {
			return jsonResponse({ error: 'Disallowed KV key.' }, 400);
		}
		const dataJson = JSON.stringify(item.value ?? null);
		if (dataJson.length > MAX_RECORD_JSON_CHARS) {
			return jsonResponse({ error: 'KV value exceeds size limit.' }, 400);
		}
		validatedKv.push({
			key,
			dataJson,
			updatedAt: clampClientTimestamp(item.updatedAt, now)
		});
	}

	const currentServerSeq = Number(auth.userRow?.sync_seq ?? 0);

	if (mode === 'replace') {
		const seqRow = await env.DB.prepare(
			'UPDATE users SET sync_seq = sync_seq + 1, updated_at = ? WHERE id = ? RETURNING sync_seq'
		)
			.bind(now, userId)
			.first();
		const nextSeq = Number(seqRow?.sync_seq ?? currentServerSeq + 1);

		const statements = [
			env.DB.prepare('DELETE FROM notes WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM cards WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM revlogs WHERE user_id = ?').bind(userId),
			env.DB.prepare('DELETE FROM kv WHERE user_id = ?').bind(userId)
		];

		for (const n of validatedNotes) {
			statements.push(
				env.DB.prepare(
					'INSERT INTO notes (user_id, key, data_json, updated_at, deleted_at, server_seq) VALUES (?, ?, ?, ?, ?, ?)'
				).bind(userId, n.key, n.dataJson, n.updatedAt, n.deletedAt, nextSeq)
			);
		}

		for (const c of validatedCards) {
			statements.push(
				env.DB.prepare(
					'INSERT INTO cards (user_id, key, data_json, updated_at, deleted_at, server_seq) VALUES (?, ?, ?, ?, ?, ?)'
				).bind(userId, c.key, c.dataJson, c.updatedAt, c.deletedAt, nextSeq)
			);
		}

		for (const r of validatedRevlogs) {
			statements.push(
				env.DB.prepare(
					'INSERT OR IGNORE INTO revlogs (user_id, rev_key, data_json, review_at, server_seq) VALUES (?, ?, ?, ?, ?)'
				).bind(userId, r.revKey, r.dataJson, r.reviewAt, nextSeq)
			);
		}

		for (const item of validatedKv) {
			statements.push(
				env.DB.prepare(
					'INSERT INTO kv (user_id, key, data_json, updated_at, server_seq) VALUES (?, ?, ?, ?, ?)'
				).bind(userId, item.key, item.dataJson, item.updatedAt, nextSeq)
			);
		}

		await runBatched(env.DB, statements);

		await captureServerEvent(context, {
			distinctId: userId,
			event: 'api_sync_completed',
			properties: {
				mode: 'replace',
				applied_notes: validatedNotes.length,
				applied_cards: validatedCards.length,
				applied_revlogs: validatedRevlogs.length,
				applied_kv: validatedKv.length,
				delta_notes: 0,
				delta_cards: 0,
				delta_revlogs: 0,
				delta_kv: 0,
				server_seq: nextSeq,
				duration_ms: Date.now() - startMs
			}
		});

		return jsonResponse({
			serverSeq: nextSeq,
			notes: [],
			cards: [],
			revlogs: [],
			kv: []
		});
	}

	const serverDeltas =
		since < currentServerSeq
			? await fetchDeltasSince(env.DB, userId, since)
			: { notes: [], cards: [], revlogs: [], kv: [] };

	const hasIncoming =
		validatedNotes.length > 0 ||
		validatedCards.length > 0 ||
		validatedRevlogs.length > 0 ||
		validatedKv.length > 0;
	if (!hasIncoming) {
		return jsonResponse({ serverSeq: currentServerSeq, ...serverDeltas });
	}

	const seqRow = await env.DB.prepare(
		'UPDATE users SET sync_seq = sync_seq + 1, updated_at = ? WHERE id = ? RETURNING sync_seq'
	)
		.bind(now, userId)
		.first();
	const nextSeq = Number(seqRow?.sync_seq ?? currentServerSeq + 1);

	const statements = [];

	for (const n of validatedNotes) {
		statements.push(
			env.DB.prepare(
				`INSERT INTO notes (user_id, key, data_json, updated_at, deleted_at, server_seq)
				 VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT(user_id, key) DO UPDATE SET
				   data_json = CASE WHEN excluded.updated_at >= notes.updated_at THEN excluded.data_json ELSE notes.data_json END,
				   deleted_at = CASE WHEN excluded.updated_at >= notes.updated_at THEN excluded.deleted_at ELSE notes.deleted_at END,
				   updated_at = CASE WHEN excluded.updated_at >= notes.updated_at THEN excluded.updated_at ELSE notes.updated_at END,
				   server_seq = CASE WHEN excluded.updated_at >= notes.updated_at THEN excluded.server_seq ELSE notes.server_seq END`
			).bind(userId, n.key, n.dataJson, n.updatedAt, n.deletedAt, nextSeq)
		);
	}

	for (const c of validatedCards) {
		statements.push(
			env.DB.prepare(
				`INSERT INTO cards (user_id, key, data_json, updated_at, deleted_at, server_seq)
				 VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT(user_id, key) DO UPDATE SET
				   data_json = CASE WHEN excluded.updated_at >= cards.updated_at THEN excluded.data_json ELSE cards.data_json END,
				   deleted_at = CASE WHEN excluded.updated_at >= cards.updated_at THEN excluded.deleted_at ELSE cards.deleted_at END,
				   updated_at = CASE WHEN excluded.updated_at >= cards.updated_at THEN excluded.updated_at ELSE cards.updated_at END,
				   server_seq = CASE WHEN excluded.updated_at >= cards.updated_at THEN excluded.server_seq ELSE cards.server_seq END`
			).bind(userId, c.key, c.dataJson, c.updatedAt, c.deletedAt, nextSeq)
		);
	}

	for (const r of validatedRevlogs) {
		statements.push(
			env.DB.prepare(
				'INSERT OR IGNORE INTO revlogs (user_id, rev_key, data_json, review_at, server_seq) VALUES (?, ?, ?, ?, ?)'
			).bind(userId, r.revKey, r.dataJson, r.reviewAt, nextSeq)
		);
	}

	for (const item of validatedKv) {
		statements.push(
			env.DB.prepare(
				`INSERT INTO kv (user_id, key, data_json, updated_at, server_seq)
				 VALUES (?, ?, ?, ?, ?)
				 ON CONFLICT(user_id, key) DO UPDATE SET
				   data_json = CASE WHEN excluded.updated_at >= kv.updated_at THEN excluded.data_json ELSE kv.data_json END,
				   updated_at = CASE WHEN excluded.updated_at >= kv.updated_at THEN excluded.updated_at ELSE kv.updated_at END,
				   server_seq = CASE WHEN excluded.updated_at >= kv.updated_at THEN excluded.server_seq ELSE kv.server_seq END`
			).bind(userId, item.key, item.dataJson, item.updatedAt, nextSeq)
		);
	}

	await runBatched(env.DB, statements);

	await captureServerEvent(context, {
		distinctId: userId,
		event: 'api_sync_completed',
		properties: {
			mode: 'merge',
			applied_notes: validatedNotes.length,
			applied_cards: validatedCards.length,
			applied_revlogs: validatedRevlogs.length,
			applied_kv: validatedKv.length,
			delta_notes: serverDeltas.notes.length,
			delta_cards: serverDeltas.cards.length,
			delta_revlogs: serverDeltas.revlogs.length,
			delta_kv: serverDeltas.kv.length,
			server_seq: nextSeq,
			duration_ms: Date.now() - startMs
		}
	});

	return jsonResponse({
		serverSeq: nextSeq,
		...serverDeltas
	});
}
