/** @param {{ request: Request; env: Record<string, any> }} context */
import { handleOAuthStart } from '../../_lib/oauth.js';

/** @param {{ request: Request; env: Record<string, any> }} context */
export async function onRequestGet(context) {
	return handleOAuthStart('google', context);
}
