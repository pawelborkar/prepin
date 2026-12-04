import type { FlattenedQuestion, QuestionModule } from '$lib/data/types';
import {
	DATE_PUBLISHED,
	DEFAULT_OG_IMAGE,
	LAST_MODIFIED,
	SITE_NAME,
	SITE_URL,
	questionSlug,
	type CategoryRouteMeta,
	type QuestionSeoEntry,
	type TaxonomyEntry
} from './catalog';

export interface BreadcrumbItem {
	name: string;
	path: string;
}

export function buildCanonical(path: string): string {
	if (!path || path === '/') return `${SITE_URL}/`;
	const normalized = path.startsWith('/') ? path : `/${path}`;
	return `${SITE_URL}${normalized.replace(/\/+$/, '')}`;
}

export function clampDescription(text: string, maxLen = 158): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	if (clean.length <= maxLen) return clean;
	const sliced = clean.slice(0, maxLen - 1);
	const lastSpace = sliced.lastIndexOf(' ');
	return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).replace(/[,.;:·-]+$/, '')}…`;
}

export function serializeJsonLd(data: Record<string, unknown>): string {
	const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
	return `<script type="application/ld+json">${safeJson}<\/script>`;
}

const websiteNode = {
	'@type': 'WebSite',
	'@id': `${SITE_URL}/#website`,
	url: `${SITE_URL}/`,
	name: `${SITE_NAME} — Technical Interview Prep`,
	description:
		'Interactive interview prep workbench covering JavaScript, React, frontend machine coding, Blind 75, NeetCode 150, MeetAPro FG 300, Python, FastAPI, PostgreSQL, Redis, Applied AI/RAG, and System Design.',
	inLanguage: 'en',
	potentialAction: {
		'@type': 'SearchAction',
		target: `${SITE_URL}/?q={search_term_string}`,
		'query-input': 'required name=search_term_string'
	}
};

const primaryImageNode = {
	'@type': 'ImageObject',
	'@id': `${SITE_URL}/#primaryimage`,
	url: DEFAULT_OG_IMAGE,
	width: 1200,
	height: 630,
	caption: 'Prepin — JS, React, DSA, Python & AI Interview Prep'
};

export function buildBreadcrumbNode(id: string, items: BreadcrumbItem[]) {
	return {
		'@type': 'BreadcrumbList',
		'@id': id,
		itemListElement: items.map((crumb, index) => ({
			'@type': 'ListItem',
			position: index + 1,
			name: crumb.name,
			item: buildCanonical(crumb.path)
		}))
	};
}

export function buildCategoryJsonLd(
	route: CategoryRouteMeta,
	mods: QuestionModule[],
	items: FlattenedQuestion[]
): Record<string, unknown> {
	const canonical = buildCanonical(route.path);
	const isHome = route.path === '/';

	const breadcrumbs: BreadcrumbItem[] = isHome
		? [{ name: 'Home', path: '/' }]
		: [
				{ name: 'Home', path: '/' },
				{ name: route.h1, path: route.path }
			];

	const itemListElements = items.slice(0, 30).map((item, idx) => ({
		'@type': 'ListItem',
		position: idx + 1,
		name: item.title,
		url: buildCanonical(`/questions/${questionSlug(item)}`)
	}));

	const qaItems = items.filter((item) => Boolean(item.answer?.trim())).slice(0, 12);

	const graph: Record<string, unknown>[] = [
		websiteNode,
		primaryImageNode,
		{
			'@type': 'CollectionPage',
			'@id': `${canonical}#webpage`,
			url: canonical,
			name: route.title,
			description: route.description,
			isPartOf: { '@id': `${SITE_URL}/#website` },
			primaryImageOfPage: { '@id': `${SITE_URL}/#primaryimage` },
			breadcrumb: { '@id': `${canonical}#breadcrumb` },
			datePublished: DATE_PUBLISHED,
			dateModified: LAST_MODIFIED,
			inLanguage: 'en',
			about: mods.slice(0, 10).map((m) => ({
				'@type': 'Thing',
				name: m.name
			}))
		},
		buildBreadcrumbNode(`${canonical}#breadcrumb`, breadcrumbs),
		{
			'@type': 'ItemList',
			'@id': `${canonical}#itemlist`,
			name: `${route.h1} Questions`,
			numberOfItems: items.length,
			itemListElement: itemListElements
		}
	];

	if (qaItems.length >= 3) {
		graph.push({
			'@type': 'FAQPage',
			'@id': `${canonical}#faq`,
			mainEntity: qaItems.map((q) => ({
				'@type': 'Question',
				name: q.title,
				acceptedAnswer: {
					'@type': 'Answer',
					text: q.answer
				}
			}))
		});
	}

	return {
		'@context': 'https://schema.org',
		'@graph': graph
	};
}

export function buildTaxonomyJsonLd(opts: {
	path: string;
	title: string;
	description: string;
	breadcrumbs: BreadcrumbItem[];
	problems: QuestionSeoEntry[];
}): Record<string, unknown> {
	const canonical = buildCanonical(opts.path);
	return {
		'@context': 'https://schema.org',
		'@graph': [
			websiteNode,
			primaryImageNode,
			{
				'@type': 'CollectionPage',
				'@id': `${canonical}#webpage`,
				url: canonical,
				name: opts.title,
				description: opts.description,
				isPartOf: { '@id': `${SITE_URL}/#website` },
				primaryImageOfPage: { '@id': `${SITE_URL}/#primaryimage` },
				breadcrumb: { '@id': `${canonical}#breadcrumb` },
				datePublished: DATE_PUBLISHED,
				dateModified: LAST_MODIFIED,
				inLanguage: 'en'
			},
			buildBreadcrumbNode(`${canonical}#breadcrumb`, opts.breadcrumbs),
			{
				'@type': 'ItemList',
				'@id': `${canonical}#itemlist`,
				name: opts.title,
				numberOfItems: opts.problems.length,
				itemListElement: opts.problems.slice(0, 50).map((p, idx) => ({
					'@type': 'ListItem',
					position: idx + 1,
					name: p.item.title,
					url: buildCanonical(p.path)
				}))
			}
		]
	};
}

export function buildTaxonomyIndexJsonLd(opts: {
	path: string;
	title: string;
	description: string;
	breadcrumbs: BreadcrumbItem[];
	entries: TaxonomyEntry[];
}): Record<string, unknown> {
	const canonical = buildCanonical(opts.path);
	return {
		'@context': 'https://schema.org',
		'@graph': [
			websiteNode,
			primaryImageNode,
			{
				'@type': 'CollectionPage',
				'@id': `${canonical}#webpage`,
				url: canonical,
				name: opts.title,
				description: opts.description,
				isPartOf: { '@id': `${SITE_URL}/#website` },
				breadcrumb: { '@id': `${canonical}#breadcrumb` },
				datePublished: DATE_PUBLISHED,
				dateModified: LAST_MODIFIED,
				inLanguage: 'en'
			},
			buildBreadcrumbNode(`${canonical}#breadcrumb`, opts.breadcrumbs),
			{
				'@type': 'ItemList',
				'@id': `${canonical}#itemlist`,
				name: opts.title,
				numberOfItems: opts.entries.length,
				itemListElement: opts.entries.map((e, idx) => ({
					'@type': 'ListItem',
					position: idx + 1,
					name: e.name,
					url: buildCanonical(e.path)
				}))
			}
		]
	};
}

export function buildQuestionJsonLd(
	entry: QuestionSeoEntry,
	title: string,
	description: string
): Record<string, unknown> {
	const canonical = buildCanonical(entry.path);
	const { item, primaryCategory } = entry;

	const breadcrumbs: BreadcrumbItem[] = [
		{ name: 'Home', path: '/' },
		{ name: primaryCategory.h1, path: primaryCategory.path },
		{ name: item.title, path: entry.path }
	];

	const graph: Record<string, unknown>[] = [
		websiteNode,
		primaryImageNode,
		buildBreadcrumbNode(`${canonical}#breadcrumb`, breadcrumbs)
	];

	if (item.answer?.trim()) {
		graph.push({
			'@type': 'QAPage',
			'@id': `${canonical}#webpage`,
			url: canonical,
			name: title,
			description,
			isPartOf: { '@id': `${SITE_URL}/#website` },
			breadcrumb: { '@id': `${canonical}#breadcrumb` },
			datePublished: DATE_PUBLISHED,
			dateModified: LAST_MODIFIED,
			inLanguage: 'en',
			mainEntity: {
				'@type': 'Question',
				name: item.title,
				text: item.brief,
				answerCount: 1,
				datePublished: DATE_PUBLISHED,
				author: {
					'@type': 'Person',
					name: 'Pawel'
				},
				acceptedAnswer: {
					'@type': 'Answer',
					text: item.answer,
					datePublished: DATE_PUBLISHED,
					upvoteCount: 1,
					url: canonical,
					author: {
						'@type': 'Person',
						name: 'Pawel'
					}
				}
			}
		});
	} else {
		const keywords = [
			primaryCategory.navLabel,
			item.difficulty,
			...entry.tech,
			...entry.ds,
			...entry.lists
		].filter(Boolean);

		graph.push({
			'@type': 'LearningResource',
			'@id': `${canonical}#webpage`,
			url: canonical,
			name: item.title,
			headline: title,
			description,
			learningResourceType: entry.isDsa ? 'Practice problem' : 'Coding challenge',
			educationalLevel: item.difficulty,
			keywords: keywords.join(', '),
			isPartOf: { '@id': `${SITE_URL}/#website` },
			breadcrumb: { '@id': `${canonical}#breadcrumb` },
			datePublished: DATE_PUBLISHED,
			dateModified: LAST_MODIFIED,
			inLanguage: 'en',
			...(item.ref ? { sameAs: item.ref } : {})
		});
	}

	return {
		'@context': 'https://schema.org',
		'@graph': graph
	};
}
