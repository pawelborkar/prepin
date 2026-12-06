/**
 * Shared OAuth redirect/origin/handoff helpers for Notion integration endpoints.
 */
import { parseAllowedOrigins } from './security.js';
import { sanitizeReturnTo } from './session.js';

/** @param {string} raw */
function escapeHtml(raw) {
	return raw
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/**
 * @param {Request} request
 * @param {Record<string, any> | undefined} env
 */
export function resolveNotionOrigin(request, env) {
	const url = new URL(request.url);
	const rawAllowed = String(env?.ALLOWED_ORIGINS ?? '').trim();
	if (!rawAllowed) return url.origin;
	const allowed = parseAllowedOrigins(env);
	if (allowed.has(url.origin)) return url.origin;
	const firstConfigured = rawAllowed
		.split(',')
		.map((s) => s.trim().replace(/\/+$/, ''))
		.find(Boolean);
	return firstConfigured || url.origin;
}

/**
 * @param {string} origin
 * @param {string} returnTo
 * @param {string} key
 * @param {string} value
 * @param {string[]} [extraCookies]
 */
export function redirectNotionWeb(origin, returnTo, key, value, extraCookies = []) {
	const target = new URL(sanitizeReturnTo(returnTo), origin);
	target.searchParams.set(key, value);
	const headers = new Headers({ Location: `${target.pathname}${target.search}${target.hash}` });
	for (const c of extraCookies) {
		if (c) headers.append('Set-Cookie', c);
	}
	return new Response(null, { status: 302, headers });
}

/**
 * Returns an HTML handoff page that deep-links back into the Prepin Tauri app
 * (`preppo://notion/callback`) after Notion OAuth finishes in the system browser.
 * @param {Record<string, string>} params
 * @param {string[]} [extraCookies]
 */
export function redirectNotionTauriDeepLink(params, extraCookies = []) {
	const qs = new URLSearchParams(params).toString();
	const deepLink = `preppo://notion/callback?${qs}`;
	const safeHref = escapeHtml(deepLink);
	const safeScriptUrl = JSON.stringify(deepLink).replace(/</g, '\\u003c');
	const isError = Boolean(params.notion_error);
	const heading = isError ? 'Notion connection failed' : 'Connected to Notion';
	const bodyText = isError
		? escapeHtml(params.notion_error)
		: 'Returning to Prepin automatically. If it does not open, click the button below.';

	const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${heading}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #09090b; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 1.5rem; }
    .card { max-width: 26rem; width: 100%; background: #18181b; border: 1px solid #27272a; border-radius: 14px; padding: 1.5rem; text-align: center; }
    h1 { margin: 0 0 0.5rem; font-size: 1.15rem; }
    p { margin: 0 0 1.25rem; font-size: 0.9rem; color: #a1a1aa; line-height: 1.5; }
    a.btn { display: inline-block; padding: 0.65rem 1.15rem; border-radius: 10px; background: #10b981; color: #052e16; font-weight: 600; text-decoration: none; font-size: 0.9rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${heading}</h1>
    <p>${bodyText}</p>
    <a class="btn" href="${safeHref}">Open Prepin</a>
  </div>
  <script>
    window.location.replace(${safeScriptUrl});
  </script>
</body>
</html>`;

	const headers = new Headers({
		'Content-Type': 'text/html;charset=utf-8',
		'Cache-Control': 'no-store',
		'Referrer-Policy': 'no-referrer',
		'X-Frame-Options': 'DENY',
		'Content-Security-Policy':
			"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
	});
	for (const c of extraCookies) {
		if (c) headers.append('Set-Cookie', c);
	}
	return new Response(html, { status: 200, headers });
}
