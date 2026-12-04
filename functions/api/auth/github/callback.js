import { handleOAuthCallback } from '../../../_lib/oauth.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet(context) {
	return handleOAuthCallback('github', context);
}
