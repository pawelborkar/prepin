import {
	CATEGORY_ROUTES,
	DATE_PUBLISHED,
	LAST_MODIFIED,
	QUESTION_ENTRIES,
	SITE_URL
} from '$lib/seo/catalog';
import type { RequestHandler } from './$types';

export const prerender = true;

export const GET: RequestHandler = () => {
	const answered = QUESTION_ENTRIES.filter((entry) => entry.indexable);

	const lines: string[] = [
		'# Prepin — Full Technical Interview Q&A Knowledge Base',
		'',
		'> Complete single-file reference of all answered technical interview questions on Prepin (https://prepin.pawel.in/).',
		`> Canonical site: ${SITE_URL}/ | Summary: ${SITE_URL}/llms.txt | Sitemap: ${SITE_URL}/sitemap.xml`,
		`> Published: ${DATE_PUBLISHED} | Last updated: ${LAST_MODIFIED}`,
		`> Total answered Q&A guides: ${answered.length} | Total unique directory prompts: ${QUESTION_ENTRIES.length}`,
		''
	];

	const byCategory = new Map<string, typeof answered>();
	for (const entry of answered) {
		const cat = entry.primaryCategory.category;
		const list = byCategory.get(cat) ?? [];
		list.push(entry);
		byCategory.set(cat, list);
	}

	for (const route of CATEGORY_ROUTES) {
		if (route.slug === '' || route.category === 'all') continue;
		const entries = byCategory.get(route.category);
		if (!entries || entries.length === 0) continue;

		lines.push(`## ${route.h1}`, '');
		lines.push(route.intro, '');

		for (const entry of entries) {
			const { item } = entry;
			const moduleName = entry.appearances[0]?.moduleName ?? route.h1;
			lines.push(`### ${item.title}`);
			lines.push(`- URL: ${SITE_URL}${entry.path}`);
			lines.push(
				`- Track: ${route.navLabel} (${moduleName}) | Difficulty: ${item.difficulty} | Priority: ${item.priority}`
			);
			if (item.brief) {
				lines.push(`- Prompt: ${item.brief.trim()}`);
			}
			if (item.code) {
				const lang =
					route.category === 'python'
						? 'python'
						: route.category === 'database'
							? 'sql'
							: 'js';
				lines.push('', `\`\`\`${lang}`, item.code.trim(), '```');
			}
			if (item.output) {
				lines.push('', 'Expected output:', '```text', item.output.trim(), '```');
			}
			lines.push('', `Answer: ${(item.answer ?? '').trim()}`);
			if (item.points?.length) {
				lines.push('', 'Key points:');
				for (const pt of item.points) {
					lines.push(`- ${pt}`);
				}
			}
			if (item.follow) {
				lines.push('', `Follow-up: ${item.follow.trim()}`);
			}
			if (item.ref) {
				lines.push(`Reference: ${item.ref}`);
			}
			lines.push('');
		}
	}

	return new Response(lines.join('\n'), {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
