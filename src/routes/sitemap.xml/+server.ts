import {
	CATEGORY_ROUTES,
	DATA_STRUCTURE_ENTRIES,
	DEFAULT_OG_IMAGE,
	LAST_MODIFIED,
	PATTERN_ENTRIES,
	QUESTION_ENTRIES,
	SITE_URL
} from '$lib/seo/catalog';
import type { RequestHandler } from './$types';

export const prerender = true;

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

interface SitemapUrl {
	loc: string;
	lastmod: string;
	changefreq: 'daily' | 'weekly' | 'monthly';
	priority: string;
	image?: { loc: string; title: string };
}

export const GET: RequestHandler = () => {
	const urls: SitemapUrl[] = [];

	for (const route of CATEGORY_ROUTES) {
		const isHome = route.path === '/';
		urls.push({
			loc: `${SITE_URL}${route.path}`,
			lastmod: LAST_MODIFIED,
			changefreq: 'weekly',
			priority: isHome ? '1.0' : '0.9',
			...(isHome
				? {
						image: {
							loc: DEFAULT_OG_IMAGE,
							title: 'Prepin — JS, React, DSA, Python & AI Interview Prep'
						}
					}
				: {})
		});
	}

	urls.push(
		{
			loc: `${SITE_URL}/questions`,
			lastmod: LAST_MODIFIED,
			changefreq: 'weekly',
			priority: '0.8'
		},
		{
			loc: `${SITE_URL}/patterns`,
			lastmod: LAST_MODIFIED,
			changefreq: 'weekly',
			priority: '0.8'
		},
		{
			loc: `${SITE_URL}/data-structures`,
			lastmod: LAST_MODIFIED,
			changefreq: 'weekly',
			priority: '0.8'
		},
		{
			loc: `${SITE_URL}/about`,
			lastmod: LAST_MODIFIED,
			changefreq: 'monthly',
			priority: '0.6'
		},
		{
			loc: `${SITE_URL}/privacy`,
			lastmod: LAST_MODIFIED,
			changefreq: 'monthly',
			priority: '0.3'
		},
		{
			loc: `${SITE_URL}/terms`,
			lastmod: LAST_MODIFIED,
			changefreq: 'monthly',
			priority: '0.3'
		}
	);

	for (const pattern of PATTERN_ENTRIES) {
		if (!pattern.indexable) continue;
		urls.push({
			loc: `${SITE_URL}${pattern.path}`,
			lastmod: LAST_MODIFIED,
			changefreq: 'weekly',
			priority: '0.7'
		});
	}

	for (const ds of DATA_STRUCTURE_ENTRIES) {
		if (!ds.indexable) continue;
		urls.push({
			loc: `${SITE_URL}${ds.path}`,
			lastmod: LAST_MODIFIED,
			changefreq: 'weekly',
			priority: '0.7'
		});
	}

	for (const entry of QUESTION_ENTRIES) {
		if (!entry.indexable) continue;
		const highPriority = entry.item.priority === 'P0' || (entry.item.stars ?? 0) >= 4;
		urls.push({
			loc: `${SITE_URL}${entry.path}`,
			lastmod: LAST_MODIFIED,
			changefreq: 'monthly',
			priority: highPriority ? '0.7' : '0.6'
		});
	}

	const body = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
		'        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
		...urls.map((u) => {
			const lines = [
				'  <url>',
				`    <loc>${escapeXml(u.loc)}</loc>`,
				`    <lastmod>${u.lastmod}</lastmod>`,
				`    <changefreq>${u.changefreq}</changefreq>`,
				`    <priority>${u.priority}</priority>`
			];
			if (u.image) {
				lines.push(
					'    <image:image>',
					`      <image:loc>${escapeXml(u.image.loc)}</image:loc>`,
					`      <image:title>${escapeXml(u.image.title)}</image:title>`,
					'    </image:image>'
				);
			}
			lines.push('  </url>');
			return lines.join('\n');
		}),
		'</urlset>'
	].join('\n');

	return new Response(body, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
