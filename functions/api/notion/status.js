/**
 * Returns Notion integration configuration & current user's connection status.
 * Route: GET /api/notion/status
 */
import { getNotionConfig, getUserNotionConnection } from '../../_lib/notion.js';
import { getSessionSecret, jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet({ request, env }) {
	const cfg = getNotionConfig(env);
	const secret = getSessionSecret(env);
	if (!cfg.configured || !env.DB || !secret) {
		return jsonResponse({
			configured: cfg.configured,
			connected: false,
			connection: null,
			linksCount: 0,
			linksByKey: {}
		});
	}

	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) {
		return jsonResponse({
			configured: cfg.configured,
			connected: false,
			connection: null,
			linksCount: 0,
			linksByKey: {}
		});
	}

	try {
		const loaded = await getUserNotionConnection(env.DB, auth.session.uid, secret);
		if (!loaded || !loaded.token) {
			return jsonResponse({
				configured: true,
				connected: false,
				connection: null,
				linksCount: 0,
				linksByKey: {}
			});
		}

		const linksRes = await env.DB.prepare(
			'SELECT note_key, notion_url FROM notion_note_links WHERE user_id = ? AND archived = 0'
		)
			.bind(auth.session.uid)
			.all();

		/** @type {Record<string, string>} */
		const linksByKey = {};
		let linksCount = 0;
		for (const r of linksRes.results || []) {
			linksCount += 1;
			if (r.notion_url) linksByKey[r.note_key] = r.notion_url;
		}

		return jsonResponse({
			configured: true,
			connected: true,
			connection: {
				workspaceId: loaded.row.workspace_id,
				workspaceName: loaded.row.workspace_name || 'Notion Workspace',
				workspaceIcon: loaded.row.workspace_icon || '',
				targetDatabaseId: loaded.row.target_database_id || null,
				targetDatabaseTitle: loaded.row.target_database_title || null,
				targetParentPageId: loaded.row.target_parent_page_id || null,
				lastSyncAt: loaded.row.last_sync_at ? Number(loaded.row.last_sync_at) : null
			},
			linksCount,
			linksByKey
		});
	} catch (err) {
		const msg = err instanceof Error ? err.message : '';
		if (msg.includes('no such table')) {
			return jsonResponse({
				configured: cfg.configured,
				connected: false,
				connection: null,
				linksCount: 0,
				linksByKey: {},
				migrationNeeded: true
			});
		}
		return jsonResponse({ error: 'Unable to load Notion connection status.' }, 500);
	}
}
