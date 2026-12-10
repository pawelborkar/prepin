import type { FlattenedQuestion, QuestionModule } from '$lib/data/types';
import {
	DATE_PUBLISHED,
	DEFAULT_OG_IMAGE,
	LAST_MODIFIED,
	SITE_NAME,
	SITE_URL,
	questionSlug,
	type CategoryRouteMeta,
	type QuestionSeoEntry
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

const COMPACT_CATEGORY_LABELS: Record<string, string> = {
	javascript: 'JavaScript',
	react: 'React',
	machine: 'Machine Coding',
	python: 'Python',
	database: 'PostgreSQL & Redis',
	ai: 'Applied AI',
	systems: 'System Design',
	blind75: 'Blind 75',
	neetcode150: 'NeetCode 150',
	dsa: 'DSA'
};

export function formatQuestionTitle(entry: QuestionSeoEntry, maxLen = 60): string {
	const { item, primaryCategory, isDsa } = entry;
	const shortCat = COMPACT_CATEGORY_LABELS[primaryCategory.category] ?? primaryCategory.navLabel;

	const candidates = isDsa
		? [
				`${item.title} (${item.difficulty}) — Pattern & Freq | ${SITE_NAME}`,
				`${item.title} (${item.difficulty}) | ${SITE_NAME}`,
				`${item.title} | ${SITE_NAME}`
			]
		: item.answer?.trim()
			? [
					`${item.title} — ${shortCat} Q&A | ${SITE_NAME}`,
					`${item.title} — Q&A | ${SITE_NAME}`,
					`${item.title} | ${SITE_NAME}`
				]
			: [
					`${item.title} — ${shortCat} Prompt | ${SITE_NAME}`,
					`${item.title} | ${SITE_NAME}`
				];

	for (const candidate of candidates) {
		if (candidate.length <= maxLen) return candidate;
	}

	const suffix = ` | ${SITE_NAME}`;
	const budget = maxLen - suffix.length;
	const sliced = item.title.slice(0, budget - 1);
	const lastSpace = sliced.lastIndexOf(' ');
	const trimmed = (lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).replace(/[,.;:·\-—]+$/, '');
	return `${trimmed}…${suffix}`;
}

export function formatQuestionDescription(entry: QuestionSeoEntry, maxLen = 158): string {
	const { item, primaryCategory, isDsa } = entry;
	if (isDsa) {
		const patterns = entry.tech.slice(0, 2).join(', ');
		const lists = entry.lists.join(' · ');
		const candidates = [
			`${item.title} (${item.difficulty})${patterns ? ` — ${patterns}` : ''}${lists ? ` in ${lists}` : ''}. View company frequency and track spaced-repetition review on ${SITE_NAME}.`,
			`${item.title} (${item.difficulty})${patterns ? ` — ${patterns}` : ''}. Track company frequency and FSRS review on ${SITE_NAME}.`,
			`${item.title} (${item.difficulty}) DSA problem. Track company frequency and review on ${SITE_NAME}.`
		];
		for (const c of candidates) {
			if (c.length <= maxLen) return c;
		}
		return clampDescription(candidates[candidates.length - 1], maxLen);
	}

	const cleanBrief = item.brief.replace(/\s+/g, ' ').trim();
	const withSuffix = `${cleanBrief} (${primaryCategory.navLabel} · ${item.difficulty}).`;
	if (withSuffix.length <= maxLen) return withSuffix;
	if (cleanBrief.length <= maxLen) return cleanBrief;
	return clampDescription(cleanBrief, maxLen);
}

export function serializeJsonLd(data: Record<string, unknown>): string {
	const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
	return `<script type="application/ld+json">${safeJson}<\/script>`;
}

export const authorNode = {
	'@type': 'Person',
	'@id': `${SITE_URL}/#author`,
	name: 'Pawel',
	url: `${SITE_URL}/about`,
	sameAs: ['https://os.pawel.in/']
};

export const organizationNode = {
	'@type': 'Organization',
	'@id': `${SITE_URL}/#organization`,
	name: SITE_NAME,
	url: `${SITE_URL}/`,
	logo: {
		'@type': 'ImageObject',
		url: `${SITE_URL}/assets/apple-touch-icon.png`,
		width: 180,
		height: 180
	},
	founder: { '@id': `${SITE_URL}/#author` },
	sameAs: ['https://os.pawel.in/']
};

const websiteNode = {
	'@type': 'WebSite',
	'@id': `${SITE_URL}/#website`,
	url: `${SITE_URL}/`,
	name: `${SITE_NAME} — Technical Interview Prep`,
	description:
		'Interactive interview prep workbench covering JavaScript, React, frontend machine coding, Blind 75, NeetCode 150, MeetAPro FG 300, Python, FastAPI, PostgreSQL, Redis, Applied AI/RAG, and System Design.',
	inLanguage: 'en',
	publisher: { '@id': `${SITE_URL}/#organization` },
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
	entries: Array<{ name: string; path: string }>;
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

	const keywords = [
		primaryCategory.navLabel,
		item.difficulty,
		...entry.tech,
		...entry.ds,
		...entry.lists
	].filter(Boolean);

	const graph: Record<string, unknown>[] = [
		websiteNode,
		organizationNode,
		authorNode,
		primaryImageNode,
		buildBreadcrumbNode(`${canonical}#breadcrumb`, breadcrumbs),
		{
			'@type': 'LearningResource',
			'@id': `${canonical}#webpage`,
			url: canonical,
			name: item.title,
			headline: title,
			description,
			learningResourceType: item.answer?.trim()
				? 'Interview Q&A'
				: entry.isDsa
					? 'Practice problem'
					: 'Coding challenge',
			educationalLevel: item.difficulty,
			keywords: keywords.join(', '),
			author: { '@id': `${SITE_URL}/#author` },
			publisher: { '@id': `${SITE_URL}/#organization` },
			isPartOf: { '@id': `${SITE_URL}/#website` },
			primaryImageOfPage: { '@id': `${SITE_URL}/#primaryimage` },
			breadcrumb: { '@id': `${canonical}#breadcrumb` },
			datePublished: DATE_PUBLISHED,
			dateModified: LAST_MODIFIED,
			inLanguage: 'en',
			...(item.ref ? { sameAs: item.ref } : {})
		}
	];

	if (item.answer?.trim()) {
		const faqEntries: Array<Record<string, unknown>> = [
			{
				'@type': 'Question',
				name: item.title,
				acceptedAnswer: {
					'@type': 'Answer',
					text: item.answer
				}
			}
		];
		if (item.follow?.trim()) {
			faqEntries.push({
				'@type': 'Question',
				name: 'Follow-up interview question',
				acceptedAnswer: {
					'@type': 'Answer',
					text: item.follow
				}
			});
		}
		graph.push({
			'@type': 'FAQPage',
			'@id': `${canonical}#faq`,
			mainEntity: faqEntries
		});
	}

	return {
		'@context': 'https://schema.org',
		'@graph': graph
	};
}
