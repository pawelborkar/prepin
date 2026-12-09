/**
 * Mints a short-lived, single-use connect ticket so Tauri (or Web) can launch
 * Notion OAuth in the system browser bound to the authenticated Prepin user.
 * Route: POST /api/notion/connect-intent
 */
import { getNotionConfig } from '../../_lib/notion.js';
import { signNotionConnectTicket } from '../../_lib/notionCrypto.js';
import { resolveNotionOrigin } from '../../_lib/notionOAuth.js';
import { enforceRateLimit, isPlainObject, readJsonBodyWithLimit } from '../../_lib/security.js';
import {
	getSessionSecret,
	jsonResponse,
	requireAuthenticatedUser,
	sanitizeReturnTo
} from '../../_lib/session.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestPost({ request, env }) {
	const auth = await requireAuthenticatedUser(request, env);
	if (auth.error) return auth.error;

	const limited = await enforceRateLimit(env, 'RL_AUTH', `notion:${auth.session.uid}:connect`);
	if (limited) return limited;

	const cfg = getNotionConfig(env);
	if (!cfg.configured) {
		return jsonResponse({ error: 'Notion OAuth is not configured on the server.' }, 501);
	}

	const parsed = await readJsonBodyWithLimit(request, 8192);
	if (parsed.error) return parsed.error;
	if (!isPlainObject(parsed.data)) {
		return jsonResponse({ error: 'Invalid connect payload.' }, 400);
	}

	const returnTo = sanitizeReturnTo(parsed.data.returnTo);
	const platform = parsed.data.platform === 'tauri' ? 'tauri' : 'web';
	const secret = getSessionSecret(env);
	const ticket = await signNotionConnectTicket(
		{ uid: auth.session.uid, returnTo, platform },
		secret
	);

	const origin = resolveNotionOrigin(request, env);
	const connectUrl = `${origin}/api/notion/connect?ticket=${encodeURIComponent(ticket)}`;
	return jsonResponse({ url: connectUrl });
}
