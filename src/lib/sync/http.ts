import { isTauri } from '@tauri-apps/api/core';
import { getAnalyticsTracingHeaders } from '$lib/analytics/posthog';

export function isTauriRuntime(): boolean {
	if (typeof window === 'undefined') return false;
	try {
		return isTauri();
	} catch {
		return false;
	}
}

export function getApiBaseUrl(): string {
	const raw = (import.meta.env.VITE_API_BASE_URL ?? '').trim();
	return raw.replace(/\/+$/, '');
}

export function resolveApiUrl(path: string, forceAbsolute = isTauriRuntime()): string {
	if (/^https?:\/\//i.test(path)) return path;
	if (!forceAbsolute) return path;

	const base = getApiBaseUrl();
	if (!base) {
		throw new Error(
			'VITE_API_BASE_URL is not configured for the Tauri build. Set it in .env before building.'
		);
	}
	const normalizedPath = path.startsWith('/') ? path : `/${path}`;
	return `${base}${normalizedPath}`;
}

/**
 * Unified fetch wrapper:
 * - Web: uses browser `window.fetch` with `credentials: 'include'` (same-origin HttpOnly cookie).
 * - Tauri (macOS / iOS): routes through `tauri-plugin-http` (Rust reqwest + persistent cookie jar),
 *   bypassing WebView CORS and third-party cookie restrictions.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
	const tracing = getAnalyticsTracingHeaders();
	const mergedHeaders = new Headers(init.headers);
	for (const [key, val] of Object.entries(tracing)) {
		if (!mergedHeaders.has(key)) mergedHeaders.set(key, val);
	}
	const nextInit: RequestInit = {
		...init,
		headers: mergedHeaders
	};

	if (isTauriRuntime()) {
		const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http');
		return tauriFetch(resolveApiUrl(path, true), nextInit);
	}
	return window.fetch(path, {
		credentials: 'include',
		...nextInit
	});
}
