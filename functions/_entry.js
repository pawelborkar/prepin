/**
 * Cloudflare Workers entrypoint replacing the generated `.wrangler/pages-functions/index.js` bundle.
 * Routes `/api/*` through `functions/_middleware.js`, proxies `/ingest` and `/ingest/*` to PostHog,
 * and falls back to Workers Static Assets (`env.ASSETS`).
 */
import { onRequest as apiMiddleware } from './_middleware.js';
import { onRequest as ingestOnRequest } from './ingest/[[path]].js';

import { onRequestGet as accountabilitySummaryGet } from './api/accountability/summary.js';
import { onRequestPost as accountabilityOptInPost } from './api/accountability/opt-in.js';
import { onRequestPost as accountabilityPactsPost } from './api/accountability/pacts.js';
import { onRequestPost as accountabilityPactsJoinPost } from './api/accountability/pacts/join.js';
import { onRequestPost as accountabilityPactsLeavePost } from './api/accountability/pacts/leave.js';

import { onRequestPost as authDeletePost } from './api/auth/delete.js';
import { onRequestPost as authExchangePost } from './api/auth/exchange.js';
import { onRequestGet as authGithubGet } from './api/auth/github.js';
import { onRequestGet as authGithubCallbackGet } from './api/auth/github/callback.js';
import { onRequestGet as authGoogleGet } from './api/auth/google.js';
import { onRequestGet as authGoogleCallbackGet } from './api/auth/google/callback.js';
import { onRequestPost as authLogoutPost } from './api/auth/logout.js';
import { onRequestGet as authMeGet } from './api/auth/me.js';
import { onRequestPost as authTokenPost } from './api/auth/token.js';

import { onRequestGet as notionCallbackGet } from './api/notion/callback.js';
import { onRequestGet as notionConnectGet } from './api/notion/connect.js';
import { onRequestPost as notionConnectIntentPost } from './api/notion/connect-intent.js';
import { onRequestPost as notionDisconnectPost } from './api/notion/disconnect.js';
import { onRequestGet as notionStatusGet } from './api/notion/status.js';
import { onRequestPost as notionSyncPost } from './api/notion/sync.js';
import { onRequestPost as notionTargetPost } from './api/notion/target.js';
import { onRequestGet as notionTargetsGet } from './api/notion/targets.js';

import { onRequestGet as syncGet, onRequestPost as syncPost } from './api/sync.js';

/** @type {Record<string, Record<string, (ctx: { request: Request; env: Record<string, any>; waitUntil: (p: Promise<any>) => void }) => Promise<Response>>>} */
const API_ROUTES = {
	GET: {
		'/api/accountability/summary': accountabilitySummaryGet,
		'/api/auth/github': authGithubGet,
		'/api/auth/github/callback': authGithubCallbackGet,
		'/api/auth/google': authGoogleGet,
		'/api/auth/google/callback': authGoogleCallbackGet,
		'/api/auth/me': authMeGet,
		'/api/notion/callback': notionCallbackGet,
		'/api/notion/connect': notionConnectGet,
		'/api/notion/status': notionStatusGet,
		'/api/notion/targets': notionTargetsGet,
		'/api/sync': syncGet
	},
	POST: {
		'/api/accountability/opt-in': accountabilityOptInPost,
		'/api/accountability/pacts': accountabilityPactsPost,
		'/api/accountability/pacts/join': accountabilityPactsJoinPost,
		'/api/accountability/pacts/leave': accountabilityPactsLeavePost,
		'/api/auth/delete': authDeletePost,
		'/api/auth/exchange': authExchangePost,
		'/api/auth/logout': authLogoutPost,
		'/api/auth/token': authTokenPost,
		'/api/notion/connect-intent': notionConnectIntentPost,
		'/api/notion/disconnect': notionDisconnectPost,
		'/api/notion/sync': notionSyncPost,
		'/api/notion/target': notionTargetPost,
		'/api/sync': syncPost
	}
};

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 */
async function serveAsset(request, env) {
	if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
		return env.ASSETS.fetch(request);
	}
	return new Response('Not Found', { status: 404 });
}

export default {
	/**
	 * @param {Request} request
	 * @param {Record<string, any>} env
	 * @param {{ waitUntil?: (promise: Promise<any>) => void }} ctx
	 * @returns {Promise<Response>}
	 */
	async fetch(request, env, ctx) {
		const waitUntil =
			typeof ctx?.waitUntil === 'function' ? ctx.waitUntil.bind(ctx) : () => {};
		const url = new URL(request.url);

		if (url.pathname === '/ingest' || url.pathname.startsWith('/ingest/')) {
			return ingestOnRequest({ request, env });
		}

		if (url.pathname.startsWith('/api/')) {
			const method = request.method.toUpperCase();
			const handler = API_ROUTES[method]?.[url.pathname];

			return apiMiddleware({
				request,
				env,
				next: async () => {
					if (handler) {
						return handler({ request, env, waitUntil });
					}
					return serveAsset(request, env);
				}
			});
		}

		return serveAsset(request, env);
	}
};
