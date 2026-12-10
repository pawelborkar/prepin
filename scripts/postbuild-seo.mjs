import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const notFoundPath = join(process.cwd(), 'build', '404.html');
if (existsSync(notFoundPath)) {
	const html = readFileSync(notFoundPath, 'utf8');
	if (!html.includes('<title>')) {
		const metaBlock =
			'\t\t<title>404 — Page Not Found | Prepin</title>\n' +
			'\t\t<meta name="robots" content="noindex,follow" />\n' +
			'\t\t<meta name="description" content="The requested interview prep page could not be found on Prepin." />\n';
		const updated = html.replace('</head>', `${metaBlock}\t</head>`);
		writeFileSync(notFoundPath, updated, 'utf8');
	}
}
