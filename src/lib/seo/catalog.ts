import { allQuestions, moduleKind, modules, progressKey } from '$lib/data/interviewQuestions';
import type { FlattenedQuestion, QuestionModule, Track } from '$lib/data/types';

export const SITE_URL = 'https://prepin.pawel.in';
export const SITE_NAME = 'Prepin';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/assets/og/og-interview-questions.png`;
export const DATE_PUBLISHED = '2026-11-25';
export const LAST_MODIFIED = '2026-12-10';

export interface CategoryRouteMeta {
	slug: string;
	path: string;
	track: Track;
	category: string;
	navLabel: string;
	h1: string;
	title: string;
	description: string;
	ogDescription: string;
	intro: string;
	group: 'frontend' | 'backend' | 'dsa' | 'systems';
	keywords: string[];
}

export const CATEGORY_ROUTES: CategoryRouteMeta[] = [
	{
		slug: '',
		path: '/',
		track: 'short',
		category: 'all-dsa',
		navLabel: 'All DSA',
		h1: 'DSA Interview Prep',
		title: 'Prepin — DSA, Blind 75, NeetCode 150 & Full-Stack Prep',
		description:
			'Interactive DSA interview prep for Blind 75, NeetCode 150, MeetAPro FG 300, JS, React, Python, PostgreSQL & RAG with Markdown notes and FSRS flashcards.',
		ogDescription:
			'DSA-first interview prep across Blind 75, NeetCode 150, MeetAPro FG 300, pattern hubs, plus JS, React, Python/FastAPI, PostgreSQL, RAG & system design.',
		intro:
			'Practice 338 unique DSA interview problems across Blind 75, NeetCode 150, and MeetAPro FG 300 with pattern filters, company frequency scores, Markdown notes, and FSRS flashcards.',
		group: 'dsa',
		keywords: [
			'dsa interview prep',
			'blind 75',
			'neetcode 150',
			'meetapro fg 300',
			'leetcode patterns',
			'technical interview prep',
			'system design interview',
			'fsrs flashcards'
		]
	},
	{
		slug: 'blind-75',
		path: '/blind-75',
		track: 'short',
		category: 'blind75',
		navLabel: 'Blind 75',
		h1: 'Blind 75',
		title: 'Blind 75 DSA Problems & Company Frequency | Prepin',
		description:
			'Complete Blind 75 LeetCode checklist across 18 DSA patterns with difficulty breakdown, company interview frequency ratings & FSRS spaced repetition.',
		ogDescription:
			'Track all 75 Blind 75 coding interview problems by pattern, data structure, difficulty, and company frequency.',
		intro:
			'The essential 75 coding interview problems grouped by pattern—from Arrays & Hashing and Sliding Window to Dynamic Programming, Graphs, and Tries—with synced progress across lists.',
		group: 'dsa',
		keywords: [
			'blind 75',
			'blind 75 leetcode',
			'blind 75 checklist',
			'dsa interview patterns',
			'coding interview tracker'
		]
	},
	{
		slug: 'neetcode-150',
		path: '/neetcode-150',
		track: 'short',
		category: 'neetcode150',
		navLabel: 'NeetCode 150',
		h1: 'NeetCode 150',
		title: 'NeetCode 150 DSA Roadmap & Problems | Prepin',
		description:
			'Complete NeetCode 150 roadmap across 18 algorithm patterns with difficulty filters, technique tags, company frequency & spaced-repetition flashcards.',
		ogDescription:
			'Practice all 150 NeetCode problems organized by pattern, data structure, difficulty, and interview frequency.',
		intro:
			'A complete 150-problem DSA curriculum extending Blind 75 across 18 structured modules, letting you filter by algorithm, data structure, difficulty, and company frequency.',
		group: 'dsa',
		keywords: [
			'neetcode 150',
			'neetcode 150 checklist',
			'neetcode roadmap',
			'leetcode 150 patterns',
			'dsa interview preparation'
		]
	},
	{
		slug: 'dsa',
		path: '/dsa',
		track: 'short',
		category: 'dsa',
		navLabel: 'MeetAPro FG 300',
		h1: 'DSA · MeetAPro FG 300',
		title: 'MeetAPro FG 300 DSA Problems & Frequency | Prepin',
		description:
			'295 high-frequency FAANG DSA problems from MeetAPro FG 300 with company frequency scores, algorithm filters, data structure tags & FSRS review.',
		ogDescription:
			'295 high-frequency DSA interview problems ranked by company appearance rate across Google, Amazon, Meta, Microsoft, and Bloomberg.',
		intro:
			'High-frequency algorithmic problems ranked by real interview frequency across top tech companies, cross-linked with Blind 75 and NeetCode 150 plus pattern and data-structure hubs.',
		group: 'dsa',
		keywords: [
			'meetapro fg 300',
			'high frequency leetcode problems',
			'faang coding interview questions',
			'dsa problem list',
			'algorithm interview prep'
		]
	},
	{
		slug: 'frontend',
		path: '/frontend',
		track: 'short',
		category: 'all',
		navLabel: 'All frontend',
		h1: 'JavaScript & React Interviews',
		title: 'JavaScript, React & Frontend Machine Coding | Prepin',
		description:
			'158 frontend interview questions covering JavaScript internals, React hooks, event loop output quizzes & UI machine coding with FSRS flashcards.',
		ogDescription:
			'Practice 158 JavaScript, React, and frontend machine coding interview questions with model answers, Markdown notes, and FSRS flashcards.',
		intro:
			'Practice high-yield frontend interview questions across JavaScript internals, React hooks and rendering, and timed UI machine coding with interactive self-review and FSRS flashcards.',
		group: 'frontend',
		keywords: [
			'frontend interview prep',
			'javascript interview questions',
			'react interview questions',
			'frontend machine coding'
		]
	},
	{
		slug: 'javascript',
		path: '/javascript',
		track: 'short',
		category: 'javascript',
		navLabel: 'JavaScript',
		h1: 'JavaScript Interview Questions',
		title: 'JavaScript Interview Questions & Output Quizzes | Prepin',
		description:
			'78 JavaScript interview questions on closures, event loop output prediction, Promise polyfills, debounce, deepClone, prototypes & concept drills.',
		ogDescription:
			'Practice 78 JavaScript coding polyfills, event loop output puzzles, and core theory questions with model answers and FSRS flashcards.',
		intro:
			'Master JavaScript internals from scratch: implement core Array/Function/Promise polyfills, trace event-loop microtask output quizzes, and drill closures, coercion, and prototypes.',
		group: 'frontend',
		keywords: [
			'javascript interview questions',
			'javascript polyfills',
			'javascript event loop output',
			'closures prototypes interview',
			'promise all polyfill'
		]
	},
	{
		slug: 'react',
		path: '/react',
		track: 'short',
		category: 'react',
		navLabel: 'React',
		h1: 'React Interview Questions',
		title: 'React Interview Questions & Custom Hooks | Prepin',
		description:
			'44 React interview questions covering custom hooks (useDebounce, useFetch), reconciliation, stale closures, render output quizzes & state patterns.',
		ogDescription:
			'Practice 44 React coding tasks, custom hooks, rendering output quizzes, and conceptual deep dives with model answers.',
		intro:
			'Build production React custom hooks, debug stale closures and effect lifecycles, predict re-render output traces, and review React reconciliation and concurrent rendering concepts.',
		group: 'frontend',
		keywords: [
			'react interview questions',
			'react custom hooks interview',
			'react rendering output quiz',
			'useeffect stale closure',
			'react reconciliation'
		]
	},
	{
		slug: 'machine-coding',
		path: '/machine-coding',
		track: 'short',
		category: 'machine',
		navLabel: 'Machine coding',
		h1: 'Frontend Machine Coding',
		title: 'Frontend Machine Coding & UI LLD Challenges | Prepin',
		description:
			'36 timed frontend machine coding prompts: Autocomplete, Virtualized List, Kanban Board, Data Table, Infinite Scroll, Toast queue & UI widgets.',
		ogDescription:
			'36 real-world frontend machine coding and UI low-level design challenges with accessibility, state, and edge-case checklists.',
		intro:
			'Prepare for frontend machine coding and UI LLD rounds with 36 realistic widget prompts covering keyboard navigation, async race conditions, virtualization, and state modeling.',
		group: 'frontend',
		keywords: [
			'frontend machine coding',
			'ui lld interview questions',
			'autocomplete machine coding',
			'react machine coding round',
			'frontend system design'
		]
	},
	{
		slug: 'python',
		path: '/python',
		track: 'long',
		category: 'python',
		navLabel: 'Python & FastAPI',
		h1: 'Python & FastAPI Interviews',
		title: 'Python & FastAPI Interview Questions (80/20) | Prepin',
		description:
			'29 Python and FastAPI interview questions on the GIL, asyncio, Pydantic v2, typing protocols, async SQLAlchemy, pytest & output tracing.',
		ogDescription:
			'Master Python internals, asyncio concurrency, FastAPI dependency injection, and backend testing with 29 curated 80/20 interview questions.',
		intro:
			'Deepen Python & FastAPI backend fluency: CPython data model, GIL vs asyncio vs multiprocessing, Pydantic validation, async SQLAlchemy sessions, output puzzles, and API testing.',
		group: 'backend',
		keywords: [
			'python interview questions',
			'fastapi interview questions',
			'python gil asyncio interview',
			'pydantic backend interview',
			'python output questions'
		]
	},
	{
		slug: 'postgresql-redis',
		path: '/postgresql-redis',
		track: 'long',
		category: 'database',
		navLabel: 'PostgreSQL & Redis',
		h1: 'PostgreSQL & Redis Engineering',
		title: 'PostgreSQL, SQL & Redis Interview Questions | Prepin',
		description:
			'25 PostgreSQL and Redis interview questions on B-tree & GIN indexes, EXPLAIN ANALYZE, MVCC isolation levels, window functions & caching patterns.',
		ogDescription:
			'25 database engineering interview questions on PostgreSQL indexing, MVCC transactions, SQL query optimization, and Redis distributed caching.',
		intro:
			'Build 80/20 mastery in PostgreSQL and Redis: relational joins and window functions, EXPLAIN ANALYZE query plans, MVCC and locking, connection pooling, and Redis caching/rate limiting.',
		group: 'backend',
		keywords: [
			'postgresql interview questions',
			'redis interview questions',
			'sql window functions interview',
			'mvcc isolation levels',
			'explain analyze postgres'
		]
	},
	{
		slug: 'applied-ai',
		path: '/applied-ai',
		track: 'long',
		category: 'ai',
		navLabel: 'Applied AI & RAG',
		h1: 'Applied AI & RAG Engineering',
		title: 'Applied AI, LLM & RAG Interview Questions | Prepin',
		description:
			'20 Applied AI & RAG interview questions on hybrid search, chunking, embeddings, reranking, LLM evals, structured outputs & agent tool loops.',
		ogDescription:
			'20 practical Applied AI interview questions on production RAG pipelines, retrieval evaluation, structured JSON outputs, and AI agents.',
		intro:
			'Prepare for AI Engineer interviews with practical depth in RAG chunking and hybrid retrieval, reranking, hallucination evals, structured tool calling, latency/cost budgets, and safety.',
		group: 'backend',
		keywords: [
			'applied ai interview questions',
			'rag interview questions',
			'llm engineer interview prep',
			'hybrid search reranking',
			'ai evaluation metrics'
		]
	},
	{
		slug: 'system-design',
		path: '/system-design',
		track: 'long',
		category: 'systems',
		navLabel: 'Architecture & scale',
		h1: 'System Design & Architecture',
		title: 'System Design & Architecture Interview Questions | Prepin',
		description:
			'21 system design questions covering API boundaries, idempotency, rate limiters, queues, outbox pattern, caching, observability & SLOs.',
		ogDescription:
			'21 80/20 system design interview questions covering distributed reliability, idempotency, event-driven queues, caching, and SLO observability.',
		intro:
			'Reason cleanly about distributed systems: API contracts, idempotency keys, transactional outbox, backpressure, multi-region caching, distributed rate limiters, and SLO error budgets.',
		group: 'systems',
		keywords: [
			'system design interview questions',
			'distributed systems interview',
			'idempotency outbox pattern',
			'rate limiter system design',
			'backend architecture interview'
		]
	}
];

const routeBySlugMap = new Map(CATEGORY_ROUTES.map((r) => [r.slug, r]));
const routeByCategoryMap = new Map(CATEGORY_ROUTES.map((r) => [r.category, r]));

export function categoryRouteBySlug(slug: string): CategoryRouteMeta | undefined {
	return routeBySlugMap.get(slug);
}

export function categoryRouteByCategory(category: string): CategoryRouteMeta {
	return routeByCategoryMap.get(category) ?? CATEGORY_ROUTES[0];
}

export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 90)
		.replace(/-+$/g, '');
}

export function questionSlug(item: Pick<FlattenedQuestion, 'id' | 'slug' | 'title'>): string {
	return item.slug || slugify(item.title);
}

export interface QuestionAppearance {
	category: string;
	categoryPath: string;
	categoryLabel: string;
	moduleId: string;
	moduleName: string;
	moduleDescription: string;
	moduleRef: string;
	moduleRefLabel: string;
}

export interface QuestionSeoEntry {
	slug: string;
	path: string;
	pKey: string;
	item: FlattenedQuestion;
	isDsa: boolean;
	indexable: boolean;
	primaryCategory: CategoryRouteMeta;
	appearances: QuestionAppearance[];
	lists: string[];
	tech: string[];
	ds: string[];
	csvTopics: string[];
	related: QuestionSeoEntry[];
}

export interface TaxonomyEntry {
	slug: string;
	name: string;
	path: string;
	kind: 'pattern' | 'data-structure';
	problems: QuestionSeoEntry[];
	easyCount: number;
	mediumCount: number;
	hardCount: number;
	avgStars: number;
	indexable: boolean;
}

const moduleById = new Map<string, QuestionModule>(modules.map((m) => [m.id, m]));

function buildQuestionEntries(): QuestionSeoEntry[] {
	const bySlug = new Map<
		string,
		{
			item: FlattenedQuestion;
			appearances: QuestionAppearance[];
			lists: Set<string>;
			tech: Set<string>;
			ds: Set<string>;
			csvTopics: Set<string>;
		}
	>();

	for (const q of allQuestions) {
		const slug = questionSlug(q);
		const mod = moduleById.get(q.moduleId);
		const catMeta = categoryRouteByCategory(q.category);
		const appearance: QuestionAppearance = {
			category: q.category,
			categoryPath: catMeta.path,
			categoryLabel: catMeta.navLabel,
			moduleId: q.moduleId,
			moduleName: mod?.name ?? catMeta.h1,
			moduleDescription: mod?.description ?? catMeta.description,
			moduleRef: mod?.ref ?? '',
			moduleRefLabel: mod?.refLabel ?? 'Reference'
		};

		const existing = bySlug.get(slug);
		if (!existing) {
			bySlug.set(slug, {
				item: q,
				appearances: [appearance],
				lists: new Set(q.lists ?? []),
				tech: new Set(q.tech ?? []),
				ds: new Set(q.ds ?? []),
				csvTopics: new Set(q.csvTopics ?? [])
			});
		} else {
			existing.appearances.push(appearance);
			for (const l of q.lists ?? []) existing.lists.add(l);
			for (const t of q.tech ?? []) existing.tech.add(t);
			for (const d of q.ds ?? []) existing.ds.add(d);
			for (const c of q.csvTopics ?? []) existing.csvTopics.add(c);
			// Prefer higher-detail item (with stars/peak/freqSummary or answer)
			if ((q.stars ?? 0) > (existing.item.stars ?? 0) || (q.answer && !existing.item.answer)) {
				existing.item = q;
			}
		}
	}

	const listPriority = ['blind75', 'neetcode150', 'dsa'];
	const entries: QuestionSeoEntry[] = [];
	for (const [slug, rec] of bySlug) {
		const sortedAppearances = [...rec.appearances].sort((a, b) => {
			const ia = listPriority.indexOf(a.category);
			const ib = listPriority.indexOf(b.category);
			if (ia !== -1 && ib !== -1) return ia - ib;
			return 0;
		});
		const primaryCat = categoryRouteByCategory(sortedAppearances[0].category);
		entries.push({
			slug,
			path: `/questions/${slug}`,
			pKey: rec.item.pKey,
			item: rec.item,
			isDsa: Boolean(rec.item.slug),
			indexable: Boolean(rec.item.answer?.trim()),
			primaryCategory: primaryCat,
			appearances: sortedAppearances,
			lists: [...rec.lists],
			tech: [...rec.tech],
			ds: [...rec.ds],
			csvTopics: [...rec.csvTopics],
			related: []
		});
	}

	// Populate related questions for strong internal linking
	const byModule = new Map<string, QuestionSeoEntry[]>();
	const byTech = new Map<string, QuestionSeoEntry[]>();
	const byCategory = new Map<string, QuestionSeoEntry[]>();

	for (const entry of entries) {
		for (const app of entry.appearances) {
			const mList = byModule.get(app.moduleId) ?? [];
			mList.push(entry);
			byModule.set(app.moduleId, mList);

			const cList = byCategory.get(app.category) ?? [];
			cList.push(entry);
			byCategory.set(app.category, cList);
		}
		for (const t of entry.tech) {
			const tList = byTech.get(t) ?? [];
			tList.push(entry);
			byTech.set(t, tList);
		}
	}

	for (const entry of entries) {
		const related: QuestionSeoEntry[] = [];
		const seen = new Set<string>([entry.slug]);

		const candidates: QuestionSeoEntry[] = [];
		for (const app of entry.appearances) {
			candidates.push(...(byModule.get(app.moduleId) ?? []));
		}
		for (const t of entry.tech) {
			candidates.push(...(byTech.get(t) ?? []));
		}
		candidates.push(...(byCategory.get(entry.primaryCategory.category) ?? []));

		for (const cand of candidates) {
			if (seen.has(cand.slug)) continue;
			seen.add(cand.slug);
			related.push(cand);
			if (related.length >= 6) break;
		}
		entry.related = related;
	}

	return entries;
}

export const QUESTION_ENTRIES: QuestionSeoEntry[] = buildQuestionEntries();
const questionEntryBySlugMap = new Map(QUESTION_ENTRIES.map((e) => [e.slug, e]));

export function questionEntryBySlug(slug: string): QuestionSeoEntry | undefined {
	return questionEntryBySlugMap.get(slug);
}

export function computeAverageStars(items: ReadonlyArray<{ stars?: number }>): number {
	let starSum = 0;
	let ratedCount = 0;
	for (const item of items) {
		if (typeof item.stars === 'number' && Number.isFinite(item.stars) && item.stars > 0) {
			starSum += item.stars;
			ratedCount++;
		}
	}
	return ratedCount ? Math.round((starSum / ratedCount + Number.EPSILON) * 10) / 10 : 0;
}

function buildTaxonomyEntries(kind: 'pattern' | 'data-structure'): TaxonomyEntry[] {
	const groups = new Map<string, QuestionSeoEntry[]>();
	for (const entry of QUESTION_ENTRIES) {
		if (!entry.isDsa) continue;
		const keys = kind === 'pattern' ? entry.tech : entry.ds;
		for (const k of keys) {
			const list = groups.get(k) ?? [];
			list.push(entry);
			groups.set(k, list);
		}
	}

	const prefix = kind === 'pattern' ? '/patterns' : '/data-structures';
	const results: TaxonomyEntry[] = [];

	for (const [name, problems] of groups) {
		const sorted = [...problems].sort(
			(a, b) =>
				(b.item.stars ?? 0) - (a.item.stars ?? 0) ||
				(b.item.score ?? 0) - (a.item.score ?? 0) ||
				a.item.title.localeCompare(b.item.title)
		);
		const slug = slugify(name);
		let easyCount = 0;
		let mediumCount = 0;
		let hardCount = 0;
		for (const p of sorted) {
			if (p.item.difficulty === 'Easy') easyCount++;
			else if (p.item.difficulty === 'Medium') mediumCount++;
			else hardCount++;
		}
		results.push({
			slug,
			name,
			path: `${prefix}/${slug}`,
			kind,
			problems: sorted,
			easyCount,
			mediumCount,
			hardCount,
			avgStars: computeAverageStars(sorted.map((p) => p.item)),
			indexable: sorted.length >= 3
		});
	}

	return results.sort((a, b) => b.problems.length - a.problems.length || a.name.localeCompare(b.name));
}

export const PATTERN_ENTRIES: TaxonomyEntry[] = buildTaxonomyEntries('pattern');
export const DATA_STRUCTURE_ENTRIES: TaxonomyEntry[] = buildTaxonomyEntries('data-structure');

const patternBySlugMap = new Map(PATTERN_ENTRIES.map((p) => [p.slug, p]));
const dsBySlugMap = new Map(DATA_STRUCTURE_ENTRIES.map((d) => [d.slug, d]));

export function patternEntryBySlug(slug: string): TaxonomyEntry | undefined {
	return patternBySlugMap.get(slug);
}

export function dataStructureEntryBySlug(slug: string): TaxonomyEntry | undefined {
	return dsBySlugMap.get(slug);
}

const allDsaModules: QuestionModule[] = (() => {
	const ncModules = modules.filter((m) => m.track === 'short' && m.category === 'neetcode150');
	const seenKeys = new Set(ncModules.flatMap((m) => m.items.map((item) => progressKey(item))));
	const dsaSourceMods = modules.filter((m) => m.track === 'short' && m.category === 'dsa');
	const primaryDsaMod = dsaSourceMods[0];
	const fgExtraItems = dsaSourceMods
		.flatMap((m) => m.items)
		.filter((item) => {
			const key = progressKey(item);
			if (seenKeys.has(key)) return false;
			seenKeys.add(key);
			return true;
		});
	if (fgExtraItems.length === 0) return ncModules;
	return [
		...ncModules,
		{
			id: 'dsa-fg300-extended',
			track: 'short',
			category: 'dsa',
			name: 'MeetAPro FG 300 · Extended High-Frequency',
			description: 'Additional high-frequency company problems from MeetAPro FG 300 beyond NeetCode 150',
			ref: primaryDsaMod?.ref ?? 'https://meetapro.com/',
			refLabel: primaryDsaMod?.refLabel ?? 'MeetAPro FG 300',
			items: fgExtraItems
		}
	];
})();

export function getCategoryModules(category: string, track: Track): QuestionModule[] {
	if (category === 'all-dsa' && track === 'short') {
		return allDsaModules;
	}
	return modules.filter(
		(m) =>
			m.track === track &&
			(category === 'all'
				? !['dsa', 'blind75', 'neetcode150'].includes(m.category)
				: m.category === category)
	);
}

export function getCategoryItems(category: string, track: Track): FlattenedQuestion[] {
	if (category === 'all-dsa' && track === 'short') {
		return allDsaModules.flatMap((m) =>
			m.items.map((item) => ({
				...item,
				moduleId: m.id,
				track: m.track,
				category: m.category,
				kind: moduleKind(m),
				pKey: progressKey(item)
			}))
		);
	}
	const mods = new Set(getCategoryModules(category, track).map((m) => m.id));
	return allQuestions.filter((q) => mods.has(q.moduleId));
}

export function formatKindLabel(kind: ReturnType<typeof moduleKind>): string {
	switch (kind) {
		case 'theory':
			return 'Theory';
		case 'output':
			return 'Predict Output';
		case 'concept':
			return 'Concept Queue';
		case 'study':
			return 'Engineering Study';
		default:
			return 'Coding';
	}
}
