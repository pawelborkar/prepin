/**
 * Runs a bounded two-way sync pass between Prepin D1 notes and the linked Notion database.
 * Route: POST /api/notion/sync
 */
import {
	getUserNotionConnection,
	NotionApiError,
	runNotionTwoWaySync
} from '../../_lib/notion.js';
import { enforceRateLimit, isPlainObject, readJsonBodyWithLimit } from '../../_lib/security.js';
import { getSessionSecret, jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';
import { captureServerEvent, captureServerException } from '../../_lib/posthog.js';

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const startMs = Date.now();
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const limited = await enforceRateLimit(env, 'RL_SYNC', `notion:${auth.session.uid}:sync`);
	if (limited) return limited;

	const secret = getSessionSecret(env);
	const loaded = await getUserNotionConnection(env.DB, auth.session.uid, secret);
	if (!loaded || !loaded.token) {
		return jsonResponse({ error: 'Notion is not connected yet.' }, 400);
	}

	const parsed = await readJsonBodyWithLimit(request, 256 * 1024);
	if (parsed.error) return parsed.error;
	const body = parsed.data;
	if (!isPlainObject(body)) {
		return jsonResponse({ error: 'Sync payload must be a JSON object.' }, 400);
	}

	/** @type {Record<string, string>} */
	const titlesByKey = {};
	if (isPlainObject(body.titlesByKey)) {
		let count = 0;
		for (const [k, v] of Object.entries(body.titlesByKey)) {
			if (count >= 2000) break;
			if (typeof v === 'string' && v.trim() && k.length <= 256) {
				titlesByKey[k] = v.trim().slice(0, 300);
				count += 1;
			}
		}
	}

	const rawMax = Number(body.maxOps ?? 10);
	const maxOps = Number.isFinite(rawMax) ? Math.min(15, Math.max(1, Math.floor(rawMax))) : 10;

	try {
		const result = await runNotionTwoWaySync({
			db: env.DB,
			userId: auth.session.uid,
			conn: loaded.row,
			token: loaded.token,
			titlesByKey,
			maxOps
		});

		/** @type {Record<string, string> | undefined} */
		let linksByKey;
		let linksCount;
		if (!result.hasMore) {
			const linksRes = await env.DB.prepare(
				'SELECT note_key, notion_url FROM notion_note_links WHERE user_id = ? AND archived = 0'
			)
				.bind(auth.session.uid)
				.all();
			linksByKey = {};
			linksCount = 0;
			for (const r of linksRes.results || []) {
				linksCount += 1;
				if (r.notion_url) linksByKey[r.note_key] = r.notion_url;
			}
		}

		await captureServerEvent(context, {
			distinctId: auth.session.uid,
			event: 'api_notion_sync_completed',
			properties: {
				pushed: result.pushed,
				pulled: result.pulled,
				archived_in_notion: result.archivedInNotion,
				deleted_in_prepin: result.deletedInPrepin,
				errors_count: result.errors?.length ?? 0,
				has_more: result.hasMore,
				remaining: result.remaining ?? 0,
				duration_ms: Date.now() - startMs
			}
		});

		return jsonResponse({
			...result,
			...(linksByKey !== undefined ? { linksByKey, linksCount } : {})
		});
	} catch (err) {
		if (err instanceof NotionApiError) {
			if (err.status === 401) {
				return jsonResponse(
					{
						error: 'Notion access was revoked. Please reconnect Notion.',
						code: 'notion_revoked'
					},
					401
				);
			}
			return jsonResponse({ error: err.message, code: err.code }, err.status === 400 ? 400 : 502);
		}
		await captureServerException(context, err, {
			distinctId: auth.session.uid,
			properties: { endpoint: '/api/notion/sync' }
		});
		const msg = err instanceof Error ? err.message : 'Notion sync failed.';
		return jsonResponse({ error: msg }, 500);
	}
}
