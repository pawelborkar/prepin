import { describe, expect, it } from 'vitest';
import {
	CATEGORY_ROUTES,
	DATA_STRUCTURE_ENTRIES,
	PATTERN_ENTRIES,
	QUESTION_ENTRIES,
	SITE_URL,
	computeAverageStars,
	getCategoryItems,
	getCategoryModules,
	questionEntryBySlug
} from '$lib/seo/catalog';
import {
	buildCanonical,
	buildCategoryJsonLd,
	buildQuestionJsonLd,
	clampDescription,
	formatQuestionDescription,
	formatQuestionTitle,
	serializeJsonLd
} from '$lib/seo/head';

describe('SEO Catalog & pSEO Route Generation', () => {
	it('defines 11 unique category routes with valid SEO metadata lengths', () => {
		expect(CATEGORY_ROUTES).toHaveLength(11);
		const paths = CATEGORY_ROUTES.map((r) => r.path);
		expect(new Set(paths).size).toBe(11);

		for (const route of CATEGORY_ROUTES) {
			expect(route.title.length).toBeGreaterThan(20);
			expect(route.title.length).toBeLessThanOrEqual(70);
			expect(route.description.length).toBeGreaterThanOrEqual(100);
			expect(route.description.length).toBeLessThanOrEqual(160);
			expect(getCategoryItems(route.category, route.track).length).toBeGreaterThan(0);
		}
	});

	it('generates 591 unique, URL-safe question pSEO entries with merged appearances', () => {
		expect(QUESTION_ENTRIES).toHaveLength(591);
		const slugs = QUESTION_ENTRIES.map((e) => e.slug);
		expect(new Set(slugs).size).toBe(591);
		for (const s of slugs) {
			expect(s).toMatch(/^[a-z0-9-]+$/);
		}

		const twoSum = questionEntryBySlug('two-sum');
		expect(twoSum).toBeDefined();
		expect(twoSum!.isDsa).toBe(true);
		expect(twoSum!.lists).toEqual(
			expect.arrayContaining(['Blind 75', 'NeetCode 150', 'MeetAPro FG 300'])
		);
		expect(twoSum!.appearances.length).toBe(3);
		expect(twoSum!.related.length).toBeGreaterThan(0);
	});

	it('computes DSA pattern and data structure hubs with indexability guard (>= 3 problems)', () => {
		const indexablePatterns = PATTERN_ENTRIES.filter((p) => p.indexable);
		const thinPatterns = PATTERN_ENTRIES.filter((p) => !p.indexable);
		expect(indexablePatterns.length).toBeGreaterThanOrEqual(25);
		expect(thinPatterns.every((p) => p.problems.length < 3)).toBe(true);

		expect(DATA_STRUCTURE_ENTRIES.length).toBe(14);
		expect(DATA_STRUCTURE_ENTRIES.every((d) => d.indexable && d.problems.length >= 3)).toBe(true);
	});

	it('computes 1-decimal average star ratings ignoring unrated items', () => {
		expect(computeAverageStars([])).toBe(0);
		expect(computeAverageStars([{ stars: undefined }, { stars: 0 }])).toBe(0);
		expect(computeAverageStars([{ stars: 5 }, { stars: 4 }, { stars: undefined }])).toBe(4.5);
		expect(computeAverageStars([{ stars: 3 }, { stars: 3 }, { stars: 2 }])).toBe(2.7);
		const dp = PATTERN_ENTRIES.find((p) => p.slug === 'dynamic-programming')!;
		expect(dp.avgStars).toBe(2.8);
	});
});

describe('Technical SEO Canonical, Clamping & JSON-LD Builders', () => {
	it('normalizes canonical URLs without trailing slashes except root and uses prepin.pawel.in', () => {
		expect(SITE_URL).toBe('https://prepin.pawel.in');
		expect(buildCanonical('/')).toBe(`${SITE_URL}/`);
		expect(buildCanonical('/blind-75')).toBe(`${SITE_URL}/blind-75`);
		expect(buildCanonical('questions/two-sum/')).toBe(`${SITE_URL}/questions/two-sum`);
	});

	it('clamps long meta descriptions cleanly at word boundaries', () => {
		const short = 'Concise meta description.';
		expect(clampDescription(short, 158)).toBe(short);

		const long =
			'This is a very long technical interview description covering JavaScript closures, React reconciliation, Blind 75 DSA patterns, PostgreSQL MVCC, Redis caching, Applied AI RAG, and distributed systems architecture.';
		const clamped = clampDescription(long, 158);
		expect(clamped.length).toBeLessThanOrEqual(158);
		expect(clamped.endsWith('…')).toBe(true);
	});

	it('emits LearningResource + FAQPage JSON-LD for answered questions and marks unenriched stubs non-indexable', () => {
		const answered = questionEntryBySlug('asyncio-concurrency-and-the-gil')!;
		expect(answered.indexable).toBe(true);
		const title = formatQuestionTitle(answered);
		const desc = formatQuestionDescription(answered);
		expect(title.length).toBeLessThanOrEqual(60);
		expect(desc.length).toBeLessThanOrEqual(158);
		const qaLd = buildQuestionJsonLd(answered, title, desc);
		const qaTypes = (qaLd['@graph'] as Array<{ '@type': string }>).map((n) => n['@type']);
		expect(qaTypes).toContain('LearningResource');
		expect(qaTypes).toContain('FAQPage');
		expect(qaTypes).toContain('BreadcrumbList');
		expect(qaTypes).not.toContain('QAPage');

		const dsa = questionEntryBySlug('two-sum')!;
		expect(dsa.indexable).toBe(false);
		const dsaTitle = formatQuestionTitle(dsa);
		const dsaDesc = formatQuestionDescription(dsa);
		expect(dsaTitle.length).toBeLessThanOrEqual(60);
		expect(dsaDesc.length).toBeLessThanOrEqual(158);
		expect(dsaDesc.endsWith('…')).toBe(false);
		const lrLd = buildQuestionJsonLd(dsa, dsaTitle, dsaDesc);
		const lrTypes = (lrLd['@graph'] as Array<{ '@type': string }>).map((n) => n['@type']);
		expect(lrTypes).toContain('LearningResource');
		expect(lrTypes).not.toContain('FAQPage');
	});

	it('emits CollectionPage + FAQPage for Q&A-rich categories and escapes script tags in JSON-LD', () => {
		const jsRoute = CATEGORY_ROUTES.find((r) => r.category === 'javascript')!;
		const jsLd = buildCategoryJsonLd(
			jsRoute,
			getCategoryModules('javascript', 'short'),
			getCategoryItems('javascript', 'short')
		);
		const jsTypes = (jsLd['@graph'] as Array<{ '@type': string }>).map((n) => n['@type']);
		expect(jsTypes).toContain('CollectionPage');
		expect(jsTypes).toContain('ItemList');
		expect(jsTypes).toContain('FAQPage');

		const serialized = serializeJsonLd({ test: '</script><script>alert(1)</script>' });
		expect(serialized).not.toContain('</script><script>');
		expect(serialized).toContain('\\u003c/script>');
	});
});
