/**
 * Selects an existing Notion database OR creates a new "Prepin Study Notes" database
 * inside a shared Notion page.
 * Route: POST /api/notion/target
 */
import {
	createPrepinDatabase,
	getUserNotionConnection,
	NotionApiError,
	parseTargetSelectionBody,
	prepareExistingDatabase
} from '../../_lib/notion.js';
import { enforceRateLimit, readJsonBodyWithLimit } from '../../_lib/security.js';
import { getSessionSecret, jsonResponse, requireAuthenticatedUser } from '../../_lib/session.js';
import { captureServerEvent, captureServerException } from '../../_lib/posthog.js';

/** @param {{ request: Request; env: Record<string, any>; waitUntil?: (p: Promise<any>) => void }} context */
export async function onRequestPost(context) {
	const { request, env } = context;
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const limited = await enforceRateLimit(env, 'RL_SYNC', `notion:${auth.session.uid}:target`);
	if (limited) return limited;

	const secret = getSessionSecret(env);
	const loaded = await getUserNotionConnection(env.DB, auth.session.uid, secret);
	if (!loaded || !loaded.token) {
		return jsonResponse({ error: 'Notion is not connected yet.' }, 400);
	}

	const parsed = await readJsonBodyWithLimit(request, 16_384);
	if (parsed.error) return parsed.error;

	const selection = parseTargetSelectionBody(parsed.data);
	if (!selection) {
		return jsonResponse({ error: 'Invalid Notion target selection.' }, 400);
	}

	try {
		const dbMeta =
			selection.mode === 'create_in_page'
				? await createPrepinDatabase(
						loaded.token,
						selection.id,
						selection.title || 'Prepin Study Notes'
					)
				: await prepareExistingDatabase(loaded.token, selection.id);

		const parentPageId = selection.mode === 'create_in_page' ? selection.id : null;
		const now = Date.now();
		await env.DB.prepare(
			`UPDATE notion_connections
			 SET target_database_id = ?,
			     target_database_title = ?,
			     target_parent_page_id = ?,
			     target_title_prop = ?,
			     updated_at = ?
			 WHERE user_id = ?`
		)
			.bind(dbMeta.id, dbMeta.title, parentPageId, dbMeta.titleProp, now, auth.session.uid)
			.run();

		await captureServerEvent(context, {
			distinctId: auth.session.uid,
			event: 'api_notion_target_selected',
			properties: { mode: selection.mode },
			personProperties: { notion_has_target: true }
		});

		return jsonResponse({
			targetDatabaseId: dbMeta.id,
			targetDatabaseTitle: dbMeta.title,
			targetParentPageId: parentPageId,
			targetDatabaseUrl: dbMeta.url
		});
	} catch (err) {
		if (err instanceof NotionApiError && err.status === 401) {
			return jsonResponse(
				{ error: 'Notion access was revoked. Please reconnect Notion.', code: 'notion_revoked' },
				401
			);
		}
		await captureServerException(context, err, {
			distinctId: auth.session.uid,
			properties: { endpoint: '/api/notion/target' }
		});
		const msg = err instanceof Error ? err.message : 'Unable to configure Notion database.';
		return jsonResponse({ error: msg }, 502);
	}
}
