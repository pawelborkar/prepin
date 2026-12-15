import {
	allQuestions,
	itemByProgressKey,
	moduleKind,
	modules
} from '$lib/data/interviewQuestions';
import type { FlattenedQuestion, ModuleKind, QuestionModule } from '$lib/data/types';
import type { NoteRecord, SrsCardRecord, SrsRevlogRecord } from '$lib/db/dexie';
import {
	CATEGORY_ROUTES,
	DATA_STRUCTURE_ENTRIES,
	PATTERN_ENTRIES,
	QUESTION_ENTRIES,
	categoryRouteByCategory,
	formatKindLabel,
	type QuestionSeoEntry,
	type TaxonomyEntry
} from '$lib/seo/catalog';
import {
	getCardRetrievability,
	isCardDue,
	isCardLeech,
	Rating,
	State
} from '$lib/srs/fsrs';
import { CURATED_PACKS } from '$lib/srs/packs';

export type TimelineWindow =
	| 'this-week'
	| '7d'
	| '14d'
	| 'this-month'
	| '30d'
	| '90d'
	| '1y'
	| 'all';

export type TimelineMetric = 'combined' | 'solves' | 'reviews';
export type DonutDimension = 'topic' | 'format' | 'difficulty' | 'pattern';
export type ForecastWindow = '7d' | '14d' | '30d';

export interface DashboardGoals {
	dailyExercises: number;
	dailyReviews: number;
	targetDate: string;
}

export const DEFAULT_DASHBOARD_GOALS: DashboardGoals = {
	dailyExercises: 3,
	dailyReviews: 10,
	targetDate: ''
};

export interface ConceptQueueProgress {
	draftedIds: Set<string>;
	submittedIds: Set<string>;
}

export interface DashboardInput {
	checks: Record<string, boolean>;
	activity: Record<string, string[]>;
	cards: SrsCardRecord[];
	revlogs: SrsRevlogRecord[];
	notes: NoteRecord[];
	itemFocusMsByKey?: Record<string, number>;
	conceptProgress?: ConceptQueueProgress;
	goals?: Partial<DashboardGoals>;
	now?: Date;
}

export interface TrackRollup {
	id: 'frontend' | 'dsa' | 'backend' | 'ai-systems';
	label: string;
	subtitle: string;
	path: string;
	done: number;
	total: number;
	pct: number;
	essentialDone: number;
	essentialTotal: number;
	srsEnrolled: number;
	srsMastered: number;
	notesCount: number;
	focusMs: number;
}

export interface CategoryProgressRow {
	category: string;
	navLabel: string;
	h1: string;
	path: string;
	group: 'frontend' | 'backend' | 'dsa' | 'systems';
	track: 'short' | 'long';
	done: number;
	total: number;
	pct: number;
	essentialDone: number;
	essentialTotal: number;
	essentialLabel: string;
	easyDone: number;
	easyTotal: number;
	mediumDone: number;
	mediumTotal: number;
	hardDone: number;
	hardTotal: number;
	srsEnrolled: number;
	srsDue: number;
	srsMastered: number;
	notesCount: number;
	focusMs: number;
}

export interface BreakdownMetric {
	id: string;
	label: string;
	done: number;
	total: number;
	pct: number;
}

export interface TaxonomyProgressRow {
	slug: string;
	name: string;
	path: string;
	kind: 'pattern' | 'data-structure';
	done: number;
	total: number;
	pct: number;
	easyDone: number;
	easyTotal: number;
	mediumDone: number;
	mediumTotal: number;
	hardDone: number;
	hardTotal: number;
	avgStars: number;
	srsEnrolled: number;
	focusMs: number;
	indexable: boolean;
}

export interface StarTierRow {
	stars: number;
	label: string;
	done: number;
	total: number;
	pct: number;
}

export interface DistributionSlice {
	id: string;
	label: string;
	count: number;
	pct: number;
	color: string;
	solves?: number;
	reviews?: number;
}

export interface StabilityBucket {
	id: string;
	label: string;
	count: number;
	pct: number;
}

export interface ForecastDayDetail {
	dateKey: string;
	label: string;
	shortLabel: string;
	total: number;
	learningDue: number;
	reviewDue: number;
}

export interface PackCoverageRow {
	id: string;
	title: string;
	subtitle: string;
	total: number;
	enrolled: number;
	due: number;
	mastered: number;
	pct: number;
}

export interface WeakSpotCard {
	key: string;
	title: string;
	category: string;
	categoryLabel: string;
	lapses: number;
	reps: number;
	retrievabilityPct: number;
	isLeech: boolean;
	isDue: boolean;
	path: string | null;
}

export interface RecentNoteRow {
	key: string;
	title: string;
	snippet: string;
	tags: string[];
	scope: 'item' | 'module' | 'page';
	updatedAt: number;
	path: string;
}

export interface RecommendedItemRow {
	pKey: string;
	title: string;
	category: string;
	categoryLabel: string;
	trackGroup: 'frontend' | 'dsa' | 'backend' | 'ai-systems';
	priority: 'P0' | 'P1' | 'P2';
	difficulty: 'Easy' | 'Medium' | 'Hard';
	stars: number;
	path: string;
	inSrs: boolean;
	hasNote: boolean;
	item: FlattenedQuestion;
}

export interface HeatmapCell {
	empty: boolean;
	date?: string;
	solves?: number;
	reviews?: number;
	combined?: number;
	solveLevel?: number;
	reviewLevel?: number;
	combinedLevel?: number;
	solvedKeys?: string[];
}

export interface TimelineBucketPoint {
	key: string;
	label: string;
	tooltipLabel: string;
	solves: number;
	reviews: number;
	combined: number;
	cumulativeSolved: number;
	targetPaceSolved: number | null;
	passCount: number;
	totalRated: number;
	passRatePct: number | null;
}

export interface TimelineSeriesResult {
	window: TimelineWindow;
	windowLabel: string;
	rangeNote: string;
	bucketKind: 'day' | 'week' | 'month';
	points: TimelineBucketPoint[];
	totalSolves: number;
	totalReviews: number;
	totalCombined: number;
	avgPassRatePct: number | null;
}

export interface WindowDonutResult {
	window: TimelineWindow;
	windowLabel: string;
	metric: TimelineMetric;
	dimension: DonutDimension;
	total: number;
	totalLabel: string;
	slices: DistributionSlice[];
}

interface DailyTimelineRecord {
	solves: number;
	reviews: number;
	passCount: number;
	totalRated: number;
	solvedKeys: string[];
	checkedSolvedKeys: string[];
	reviewedKeys: string[];
}

export interface DashboardSnapshot {
	generatedAt: number;
	goals: DashboardGoals;
	overall: {
		done: number;
		total: number;
		pct: number;
		remaining: number;
		undatedSolves: number;
		focusMs: number;
	};
	essential: {
		done: number;
		total: number;
		pct: number;
		remaining: number;
		p0Done: number;
		p0Total: number;
		dsaHighFreqDone: number;
		dsaHighFreqTotal: number;
	};
	today: {
		dateKey: string;
		solvedToday: number;
		reviewedToday: number;
		exercisesGoal: number;
		reviewsGoal: number;
		exercisesPct: number;
		reviewsPct: number;
		daysRemaining: number | null;
		neededPerDay: number | null;
	};
	streaks: {
		currentCombined: number;
		longestCombined: number;
		currentSolve: number;
		currentReview: number;
		activeDays30d: number;
		activeDays365d: number;
		last7Solves: number;
		prev7Solves: number;
		last7Reviews: number;
		prev7Reviews: number;
		velocityDeltaPct: number | null;
	};
	tracks: TrackRollup[];
	byCategory: CategoryProgressRow[];
	uniqueDsa: {
		done: number;
		total: number;
		pct: number;
		easyDone: number;
		easyTotal: number;
		mediumDone: number;
		mediumTotal: number;
		hardDone: number;
		hardTotal: number;
		stars: StarTierRow[];
	};
	byPriority: BreakdownMetric[];
	byDifficulty: BreakdownMetric[];
	byFormat: BreakdownMetric[];
	conceptQueue: {
		total: number;
		drafted: number;
		submitted: number;
		reviewed: number;
	};
	patterns: TaxonomyProgressRow[];
	dataStructures: TaxonomyProgressRow[];
	srs: {
		total: number;
		dueNow: number;
		suspended: number;
		newCount: number;
		learningCount: number;
		reviewCount: number;
		masteredCount: number;
		leechCount: number;
		reviewedToday: number;
		streakDays: number;
		retention30dPct: number;
		nextDueText: string;
		avgRetrievabilityPct: number;
		coveragePct: number;
		stateDistribution: DistributionSlice[];
		ratingDistribution30d: DistributionSlice[];
		stabilityBuckets: StabilityBucket[];
		forecast30d: ForecastDayDetail[];
		packCoverage: PackCoverageRow[];
		weakSpots: WeakSpotCard[];
	};
	notes: {
		total: number;
		itemNotes: number;
		moduleNotes: number;
		tagCounts: Array<{ tag: string; count: number }>;
		recent: RecentNoteRow[];
	};
	recommendedNext: RecommendedItemRow[];
	heatmap53w: {
		weeks: number;
		cells: HeatmapCell[];
		monthLabels: string[];
		totalYearSolves: number;
		totalYearReviews: number;
		totalYearCombined: number;
		activeDaysCombined: number;
	};
	_internal: {
		nowMs: number;
		earliestDateKey: string | null;
		dailyMap: Map<string, DailyTimelineRecord>;
	};
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 24 * 60 * 60 * 1000;

const TOPIC_PALETTE: Record<string, { label: string; color: string }> = {
	javascript: { label: 'JavaScript', color: '#f59e0b' },
	react: { label: 'React', color: '#38bdf8' },
	machine: { label: 'Machine Coding', color: '#a855f7' },
	dsa: { label: 'DSA', color: '#34d399' },
	python: { label: 'Python & FastAPI', color: '#3b82f6' },
	database: { label: 'PostgreSQL & Redis', color: '#ec4899' },
	ai: { label: 'Applied AI & RAG', color: '#14b8a6' },
	systems: { label: 'System Design', color: '#f97316' }
};

const FORMAT_PALETTE: Record<ModuleKind, { label: string; color: string }> = {
	coding: { label: 'Coding', color: '#3b82f6' },
	theory: { label: 'Theory', color: '#a855f7' },
	output: { label: 'Predict Output', color: '#f59e0b' },
	concept: { label: 'Concept Queue', color: '#34d399' },
	study: { label: 'Engineering Study', color: '#ec4899' }
};

const DIFF_PALETTE: Record<string, { label: string; color: string }> = {
	Easy: { label: 'Easy', color: '#34d399' },
	Medium: { label: 'Medium', color: '#f59e0b' },
	Hard: { label: 'Hard', color: '#fb7185' }
};

const PATTERN_COLORS = [
	'#3b82f6',
	'#34d399',
	'#f59e0b',
	'#a855f7',
	'#ec4899',
	'#14b8a6',
	'#f97316',
	'#64748b'
];

const entryByPKey = new Map<string, QuestionSeoEntry>(
	QUESTION_ENTRIES.map((e) => [e.pKey, e])
);

const moduleById = new Map<string, QuestionModule>(modules.map((m) => [m.id, m]));

const nonDsaUniqueEntries = QUESTION_ENTRIES.filter((e) => !e.isDsa);
const dsaUniqueEntries = QUESTION_ENTRIES.filter((e) => e.isDsa);
const conceptEntries = QUESTION_ENTRIES.filter((e) => e.item.kind === 'concept');

export function toLocalDateKey(d = new Date()): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
	const [y, m, d] = dateKey.split('-').map(Number);
	return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(d: Date, delta: number): Date {
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
}

function startOfDay(d: Date): Date {
	return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function formatShortDate(dateKey: string): string {
	const dt = parseLocalDateKey(dateKey);
	return `${MONTHS[dt.getMonth()]} ${dt.getDate()}`;
}

export function formatFullDate(dateKey: string): string {
	const dt = parseLocalDateKey(dateKey);
	return `${DAYS_SHORT[dt.getDay()]}, ${MONTHS[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
}

function pct(done: number, total: number): number {
	return total > 0 ? Math.round((done / total) * 100) : 0;
}

function clampGoals(raw?: Partial<DashboardGoals>): DashboardGoals {
	const dailyExercises = Number.isFinite(Number(raw?.dailyExercises))
		? Math.max(1, Math.min(50, Math.round(Number(raw?.dailyExercises))))
		: DEFAULT_DASHBOARD_GOALS.dailyExercises;
	const dailyReviews = Number.isFinite(Number(raw?.dailyReviews))
		? Math.max(1, Math.min(200, Math.round(Number(raw?.dailyReviews))))
		: DEFAULT_DASHBOARD_GOALS.dailyReviews;
	const targetDate =
		typeof raw?.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.targetDate)
			? raw.targetDate
			: '';
	return { dailyExercises, dailyReviews, targetDate };
}

function heatLevel(count: number, thresholds: [number, number, number] = [1, 2, 4]): number {
	if (count <= 0) return 0;
	if (count <= thresholds[0]) return 1;
	if (count <= thresholds[1]) return 2;
	if (count <= thresholds[2]) return 3;
	return 4;
}

function trackGroupForCategory(cat: string): 'frontend' | 'dsa' | 'backend' | 'ai-systems' {
	if (cat === 'javascript' || cat === 'react' || cat === 'machine') return 'frontend';
	if (cat === 'dsa' || cat === 'blind75' || cat === 'neetcode150') return 'dsa';
	if (cat === 'python' || cat === 'database') return 'backend';
	return 'ai-systems';
}

function canonicalTopicForKey(key: string, cardCategory?: string): string {
	const entry = entryByPKey.get(key);
	if (entry) {
		if (entry.isDsa) return 'dsa';
		return entry.primaryCategory.category;
	}
	if (cardCategory === 'blind75' || cardCategory === 'neetcode150' || cardCategory === 'dsa') {
		return 'dsa';
	}
	if (cardCategory && TOPIC_PALETTE[cardCategory]) return cardCategory;
	return 'javascript';
}

function computeStreakFromSet(days: Set<string>, today: Date): number {
	const todayKey = toLocalDateKey(today);
	const yesterday = addDays(today, -1);
	let cursor: Date | null = days.has(todayKey)
		? today
		: days.has(toLocalDateKey(yesterday))
			? yesterday
			: null;
	let streak = 0;
	while (cursor && days.has(toLocalDateKey(cursor))) {
		streak += 1;
		cursor = addDays(cursor, -1);
	}
	return streak;
}

function computeLongestStreak(days: Set<string>): number {
	if (days.size === 0) return 0;
	const sorted = [...days].sort();
	let best = 0;
	let run = 0;
	let prevMs: number | null = null;
	for (const k of sorted) {
		const ms = parseLocalDateKey(k).getTime();
		if (prevMs !== null && Math.round((ms - prevMs) / DAY_MS) === 1) {
			run += 1;
		} else {
			run = 1;
		}
		if (run > best) best = run;
		prevMs = ms;
	}
	return best;
}

function formatShortInterval(due: Date, now: Date): string {
	const diffMs = Math.max(0, due.getTime() - now.getTime());
	const mins = Math.round(diffMs / 60000);
	if (mins < 60) return `${Math.max(1, mins)}m`;
	const hours = Math.round(mins / 60);
	if (hours < 24) return `${hours}h`;
	const days = Math.round(hours / 24);
	if (days < 30) return `${days}d`;
	const months = Math.round(days / 30);
	return `${months}mo`;
}

export function resolveNotePath(note: NoteRecord): string {
	if (note.key.startsWith('item:')) {
		const pKey = note.key.slice(5);
		const entry = entryByPKey.get(pKey);
		if (entry) return entry.path;
	}
	if (note.key.startsWith('mod:')) {
		const modId = note.key.slice(4);
		const mod = moduleById.get(modId);
		if (mod) return categoryRouteByCategory(mod.category).path;
	}
	return '/';
}

export function resolveNoteTitle(note: NoteRecord): string {
	if (note.title?.trim()) return note.title.trim();
	if (note.key.startsWith('item:')) {
		const entry = entryByPKey.get(note.key.slice(5));
		if (entry) return entry.item.title;
	}
	if (note.key.startsWith('mod:')) {
		const mod = moduleById.get(note.key.slice(4));
		if (mod) return `${mod.name} — Topic Notes`;
	}
	return note.key;
}

function buildTaxonomyRows(
	entries: TaxonomyEntry[],
	checks: Record<string, boolean>,
	cardsByKey: Map<string, SrsCardRecord>,
	focusMsForKey: (pKey: string) => number
): TaxonomyProgressRow[] {
	return entries.map((entry) => {
		let done = 0;
		let easyDone = 0;
		let mediumDone = 0;
		let hardDone = 0;
		let srsEnrolled = 0;
		let focusMs = 0;

		for (const p of entry.problems) {
			const checked = Boolean(checks[p.pKey]);
			if (checked) {
				done += 1;
				if (p.item.difficulty === 'Easy') easyDone += 1;
				else if (p.item.difficulty === 'Medium') mediumDone += 1;
				else hardDone += 1;
			}
			if (cardsByKey.has(p.pKey)) srsEnrolled += 1;
			focusMs += focusMsForKey(p.pKey);
		}

		return {
			slug: entry.slug,
			name: entry.name,
			path: entry.path,
			kind: entry.kind,
			done,
			total: entry.problems.length,
			pct: pct(done, entry.problems.length),
			easyDone,
			easyTotal: entry.easyCount,
			mediumDone,
			mediumTotal: entry.mediumCount,
			hardDone,
			hardTotal: entry.hardCount,
			avgStars: entry.avgStars,
			srsEnrolled,
			focusMs,
			indexable: entry.indexable
		};
	});
}

export function computeDashboardSnapshot(input: DashboardInput): DashboardSnapshot {
	const now = input.now ?? new Date();
	const today = startOfDay(now);
	const todayKey = toLocalDateKey(today);
	const goals = clampGoals(input.goals);

	const checks = input.checks ?? {};
	const activity = input.activity ?? {};
	const cards = input.cards ?? [];
	const revlogs = input.revlogs ?? [];
	const notes = input.notes ?? [];
	const itemFocusMsByKey = input.itemFocusMsByKey ?? {};
	const focusMsForKey = (pKey: string): number => {
		const val = itemFocusMsByKey[pKey];
		return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
	};

	const cardsByKey = new Map<string, SrsCardRecord>(cards.map((c) => [c.key, c]));
	const notesByPKey = new Map<string, NoteRecord>();
	for (const n of notes) {
		if (n.key.startsWith('item:') && n.markdown.trim().length > 0) {
			notesByPKey.set(n.key.slice(5), n);
		}
	}

	// 1. Overall & Essential Readiness (deduplicated across 591 unique questions)
	let overallDone = 0;
	let overallFocusMs = 0;
	let p0Done = 0;
	let p0Total = 0;
	let dsaHighFreqDone = 0;
	let dsaHighFreqTotal = 0;

	const prioMap = new Map<string, { done: number; total: number }>([
		['P0', { done: 0, total: 0 }],
		['P1', { done: 0, total: 0 }],
		['P2', { done: 0, total: 0 }]
	]);
	const diffMap = new Map<string, { done: number; total: number }>([
		['Easy', { done: 0, total: 0 }],
		['Medium', { done: 0, total: 0 }],
		['Hard', { done: 0, total: 0 }]
	]);
	const formatMap = new Map<ModuleKind, { done: number; total: number }>([
		['coding', { done: 0, total: 0 }],
		['theory', { done: 0, total: 0 }],
		['output', { done: 0, total: 0 }],
		['concept', { done: 0, total: 0 }],
		['study', { done: 0, total: 0 }]
	]);

	for (const entry of QUESTION_ENTRIES) {
		const done = Boolean(checks[entry.pKey]);
		if (done) overallDone += 1;
		overallFocusMs += focusMsForKey(entry.pKey);

		if (!entry.isDsa) {
			const pBucket = prioMap.get(entry.item.priority);
			if (pBucket) {
				pBucket.total += 1;
				if (done) pBucket.done += 1;
			}
			if (entry.item.priority === 'P0') {
				p0Total += 1;
				if (done) p0Done += 1;
			}
		} else if ((entry.item.stars ?? 0) >= 4) {
			dsaHighFreqTotal += 1;
			if (done) dsaHighFreqDone += 1;
		}

		const dBucket = diffMap.get(entry.item.difficulty);
		if (dBucket) {
			dBucket.total += 1;
			if (done) dBucket.done += 1;
		}

		const fBucket = formatMap.get(entry.item.kind);
		if (fBucket) {
			fBucket.total += 1;
			if (done) fBucket.done += 1;
		}
	}

	const essentialDone = p0Done + dsaHighFreqDone;
	const essentialTotal = p0Total + dsaHighFreqTotal;

	// 2. Daily Timeline Map merging activity + revlogs
	const dailyMap = new Map<string, DailyTimelineRecord>();
	const ensureDay = (dk: string): DailyTimelineRecord => {
		let rec = dailyMap.get(dk);
		if (!rec) {
			rec = {
				solves: 0,
				reviews: 0,
				passCount: 0,
				totalRated: 0,
				solvedKeys: [],
				checkedSolvedKeys: [],
				reviewedKeys: []
			};
			dailyMap.set(dk, rec);
		}
		return rec;
	};

	const solveDays = new Set<string>();
	const reviewDays = new Set<string>();
	const combinedDays = new Set<string>();
	const datedCheckedKeys = new Set<string>();

	for (const [dateKey, keys] of Object.entries(activity)) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Array.isArray(keys) || keys.length === 0) {
			continue;
		}
		const uniqueKeys = [...new Set(keys.filter((k) => typeof k === 'string' && entryByPKey.has(k)))];
		if (uniqueKeys.length === 0) continue;

		const rec = ensureDay(dateKey);
		rec.solves += uniqueKeys.length;
		rec.solvedKeys.push(...uniqueKeys);
		for (const k of uniqueKeys) {
			if (checks[k] && !datedCheckedKeys.has(k)) {
				datedCheckedKeys.add(k);
				rec.checkedSolvedKeys.push(k);
			}
		}
		solveDays.add(dateKey);
		combinedDays.add(dateKey);
	}

	for (const log of revlogs) {
		if (!Number.isFinite(log.reviewAt)) continue;
		const dk = toLocalDateKey(new Date(log.reviewAt));
		const rec = ensureDay(dk);
		rec.reviews += 1;
		rec.totalRated += 1;
		if (log.rating !== Rating.Again) rec.passCount += 1;
		rec.reviewedKeys.push(log.key);
		reviewDays.add(dk);
		combinedDays.add(dk);
	}

	const undatedSolves = Math.max(0, overallDone - datedCheckedKeys.size);
	const allDateKeys = [...dailyMap.keys()].sort();
	const earliestDateKey = allDateKeys[0] ?? null;

	// 3. Streaks & Weekly Velocity
	const currentCombined = computeStreakFromSet(combinedDays, today);
	const longestCombined = computeLongestStreak(combinedDays);
	const currentSolve = computeStreakFromSet(solveDays, today);
	const currentReview = computeStreakFromSet(reviewDays, today);

	const todayRecord = dailyMap.get(todayKey);
	const solvedToday = todayRecord?.solves ?? 0;
	const reviewedToday = todayRecord?.reviews ?? 0;

	let activeDays30d = 0;
	let activeDays365d = 0;
	let last7Solves = 0;
	let prev7Solves = 0;
	let last7Reviews = 0;
	let prev7Reviews = 0;

	for (let offset = 0; offset < 365; offset++) {
		const dk = toLocalDateKey(addDays(today, -offset));
		const rec = dailyMap.get(dk);
		if (!rec) continue;
		const hasActivity = rec.solves > 0 || rec.reviews > 0;
		if (hasActivity) {
			activeDays365d += 1;
			if (offset < 30) activeDays30d += 1;
		}
		if (offset < 7) {
			last7Solves += rec.solves;
			last7Reviews += rec.reviews;
		} else if (offset < 14) {
			prev7Solves += rec.solves;
			prev7Reviews += rec.reviews;
		}
	}

	const last7Total = last7Solves + last7Reviews;
	const prev7Total = prev7Solves + prev7Reviews;
	const velocityDeltaPct =
		prev7Total > 0
			? Math.round(((last7Total - prev7Total) / prev7Total) * 100)
			: last7Total > 0
				? 100
				: null;

	let daysRemaining: number | null = null;
	let neededPerDay: number | null = null;
	if (goals.targetDate) {
		const targetDt = startOfDay(parseLocalDateKey(goals.targetDate));
		const diffDays = Math.ceil((targetDt.getTime() - today.getTime()) / DAY_MS);
		daysRemaining = Math.max(0, diffDays);
		const rem = QUESTION_ENTRIES.length - overallDone;
		neededPerDay =
			rem <= 0 ? 0 : Math.ceil((rem / Math.max(1, diffDays)) * 10) / 10;
	}

	// 4. Category Breakdown (all 10 concrete categories)
	const byCategory: CategoryProgressRow[] = CATEGORY_ROUTES.filter(
		(r) => r.slug !== '' && r.category !== 'all'
	).map(
		(route) => {
			const items = allQuestions.filter(
				(q) => q.track === route.track && q.category === route.category
			);
			const isDsa = route.group === 'dsa';
			let done = 0;
			let essentialDoneCat = 0;
			let essentialTotalCat = 0;
			let easyDone = 0;
			let easyTotal = 0;
			let mediumDone = 0;
			let mediumTotal = 0;
			let hardDone = 0;
			let hardTotal = 0;
			let srsEnrolled = 0;
			let srsDue = 0;
			let srsMastered = 0;
			let notesCount = 0;
			let focusMs = 0;

			const seenCatKeys = new Set<string>();
			for (const item of items) {
				if (seenCatKeys.has(item.pKey)) continue;
				seenCatKeys.add(item.pKey);
				const checked = Boolean(checks[item.pKey]);
				if (checked) done += 1;
				focusMs += focusMsForKey(item.pKey);

				if (item.difficulty === 'Easy') {
					easyTotal += 1;
					if (checked) easyDone += 1;
				} else if (item.difficulty === 'Medium') {
					mediumTotal += 1;
					if (checked) mediumDone += 1;
				} else {
					hardTotal += 1;
					if (checked) hardDone += 1;
				}

				const isEss = isDsa ? (item.stars ?? 0) >= 4 : item.priority === 'P0';
				if (isEss) {
					essentialTotalCat += 1;
					if (checked) essentialDoneCat += 1;
				}

				const card = cardsByKey.get(item.pKey);
				if (card) {
					srsEnrolled += 1;
					if (isCardDue(card, now)) srsDue += 1;
					if (!card.suspended && (card.card.stability ?? 0) >= 21) srsMastered += 1;
				}
				if (notesByPKey.has(item.pKey)) notesCount += 1;
			}

			return {
				category: route.category,
				navLabel: route.navLabel,
				h1: route.h1,
				path: route.path,
				group: route.group,
				track: route.track,
				done,
				total: seenCatKeys.size,
				pct: pct(done, seenCatKeys.size),
				essentialDone: essentialDoneCat,
				essentialTotal: essentialTotalCat,
				essentialLabel: isDsa ? '4–5★' : 'P0',
				easyDone,
				easyTotal,
				mediumDone,
				mediumTotal,
				hardDone,
				hardTotal,
				srsEnrolled,
				srsDue,
				srsMastered,
				notesCount,
				focusMs
			};
		}
	);

	// 5. Track Rollups (Deduplicated)
	const computeRollup = (
		id: TrackRollup['id'],
		label: string,
		subtitle: string,
		path: string,
		entries: QuestionSeoEntry[]
	): TrackRollup => {
		let done = 0;
		let essDone = 0;
		let essTotal = 0;
		let srsEnrolled = 0;
		let srsMastered = 0;
		let notesCount = 0;
		let focusMs = 0;

		for (const e of entries) {
			const checked = Boolean(checks[e.pKey]);
			if (checked) done += 1;
			focusMs += focusMsForKey(e.pKey);
			const isEss = e.isDsa ? (e.item.stars ?? 0) >= 4 : e.item.priority === 'P0';
			if (isEss) {
				essTotal += 1;
				if (checked) essDone += 1;
			}
			const card = cardsByKey.get(e.pKey);
			if (card) {
				srsEnrolled += 1;
				if (!card.suspended && (card.card.stability ?? 0) >= 21) srsMastered += 1;
			}
			if (notesByPKey.has(e.pKey)) notesCount += 1;
		}

		return {
			id,
			label,
			subtitle,
			path,
			done,
			total: entries.length,
			pct: pct(done, entries.length),
			essentialDone: essDone,
			essentialTotal: essTotal,
			srsEnrolled,
			srsMastered,
			notesCount,
			focusMs
		};
	};

	const frontendEntries = nonDsaUniqueEntries.filter(
		(e) => trackGroupForCategory(e.primaryCategory.category) === 'frontend'
	);
	const backendEntries = nonDsaUniqueEntries.filter(
		(e) => trackGroupForCategory(e.primaryCategory.category) === 'backend'
	);
	const aiSystemsEntries = nonDsaUniqueEntries.filter(
		(e) => trackGroupForCategory(e.primaryCategory.category) === 'ai-systems'
	);

	const tracks: TrackRollup[] = [
		computeRollup(
			'dsa',
			'DSA (Unique)',
			'Blind 75, NeetCode 150 & FG 300',
			'/',
			dsaUniqueEntries
		),
		computeRollup('frontend', 'Frontend', 'JS, React & Machine Coding', '/frontend', frontendEntries),
		computeRollup('backend', 'Backend (80/20)', 'Python, FastAPI, Postgres & Redis', '/python', backendEntries),
		computeRollup('ai-systems', 'AI & System Design', 'Applied AI, RAG & Architecture', '/applied-ai', aiSystemsEntries)
	];

	// 6. Unique DSA Difficulty & Stars Breakdown
	let dsaDone = 0;
	let dsaEasyDone = 0;
	let dsaEasyTotal = 0;
	let dsaMedDone = 0;
	let dsaMedTotal = 0;
	let dsaHardDone = 0;
	let dsaHardTotal = 0;
	const starCounts = new Map<number, { done: number; total: number }>([
		[5, { done: 0, total: 0 }],
		[4, { done: 0, total: 0 }],
		[3, { done: 0, total: 0 }],
		[2, { done: 0, total: 0 }],
		[1, { done: 0, total: 0 }]
	]);

	for (const e of dsaUniqueEntries) {
		const checked = Boolean(checks[e.pKey]);
		if (checked) dsaDone += 1;
		if (e.item.difficulty === 'Easy') {
			dsaEasyTotal += 1;
			if (checked) dsaEasyDone += 1;
		} else if (e.item.difficulty === 'Medium') {
			dsaMedTotal += 1;
			if (checked) dsaMedDone += 1;
		} else {
			dsaHardTotal += 1;
			if (checked) dsaHardDone += 1;
		}
		const stars = Math.max(1, Math.min(5, e.item.stars ?? 1));
		const sb = starCounts.get(stars)!;
		sb.total += 1;
		if (checked) sb.done += 1;
	}

	const uniqueDsa = {
		done: dsaDone,
		total: dsaUniqueEntries.length,
		pct: pct(dsaDone, dsaUniqueEntries.length),
		easyDone: dsaEasyDone,
		easyTotal: dsaEasyTotal,
		mediumDone: dsaMedDone,
		mediumTotal: dsaMedTotal,
		hardDone: dsaHardDone,
		hardTotal: dsaHardTotal,
		stars: [5, 4, 3, 2, 1].map((s) => {
			const row = starCounts.get(s)!;
			return {
				stars: s,
				label: `${'★'.repeat(s)}${'☆'.repeat(5 - s)}`,
				done: row.done,
				total: row.total,
				pct: pct(row.done, row.total)
			};
		})
	};

	const byPriority: BreakdownMetric[] = ['P0', 'P1', 'P2'].map((p) => {
		const row = prioMap.get(p)!;
		const label =
			p === 'P0' ? 'P0 · Essential' : p === 'P1' ? 'P1 · Important' : 'P2 · Advanced';
		return { id: p, label, done: row.done, total: row.total, pct: pct(row.done, row.total) };
	});

	const byDifficulty: BreakdownMetric[] = ['Easy', 'Medium', 'Hard'].map((d) => {
		const row = diffMap.get(d)!;
		return { id: d, label: d, done: row.done, total: row.total, pct: pct(row.done, row.total) };
	});

	const byFormat: BreakdownMetric[] = (['coding', 'theory', 'output', 'concept', 'study'] as ModuleKind[]).map(
		(k) => {
			const row = formatMap.get(k)!;
			return {
				id: k,
				label: formatKindLabel(k),
				done: row.done,
				total: row.total,
				pct: pct(row.done, row.total)
			};
		}
	);

	// 7. Concept Queue Progress
	const conceptDrafted = conceptEntries.filter((e) =>
		input.conceptProgress?.draftedIds.has(e.item.id)
	).length;
	const conceptSubmitted = conceptEntries.filter((e) =>
		input.conceptProgress?.submittedIds.has(e.item.id)
	).length;
	const conceptReviewed = conceptEntries.filter((e) => Boolean(checks[e.pKey])).length;

	// 8. DSA Patterns & Data Structures
	const patterns = buildTaxonomyRows(PATTERN_ENTRIES, checks, cardsByKey, focusMsForKey);
	const dataStructures = buildTaxonomyRows(
		DATA_STRUCTURE_ENTRIES,
		checks,
		cardsByKey,
		focusMsForKey
	);

	// 9. FSRS Memory, Stability Histogram, 30-day Forecast, Weak Spots & Packs
	let dueNow = 0;
	let suspended = 0;
	let newCount = 0;
	let learningCount = 0;
	let reviewCount = 0;
	let masteredCount = 0;
	let leechCount = 0;
	let earliestFutureDue: Date | null = null;
	let retSum = 0;
	let retCount = 0;

	const stabCounts = {
		new: 0,
		lt1: 0,
		d1_6: 0,
		d7_20: 0,
		d21_59: 0,
		d60p: 0
	};

	const futureForecast = new Map<string, { learningDue: number; reviewDue: number }>();
	let dueLearningNow = 0;
	let dueReviewNow = 0;

	const weakSpotCandidates: WeakSpotCard[] = [];

	for (const c of cards) {
		if (c.suspended) {
			suspended += 1;
			continue;
		}
		const dueDate = new Date(c.card.due);
		const isLearning =
			c.card.state === State.New ||
			c.card.state === State.Learning ||
			c.card.state === State.Relearning;

		if (dueDate.getTime() <= now.getTime()) {
			dueNow += 1;
			if (isLearning) dueLearningNow += 1;
			else dueReviewNow += 1;
		} else {
			if (!earliestFutureDue || dueDate.getTime() < earliestFutureDue.getTime()) {
				earliestFutureDue = dueDate;
			}
			const dk = toLocalDateKey(dueDate);
			const fEntry = futureForecast.get(dk) ?? { learningDue: 0, reviewDue: 0 };
			if (isLearning) fEntry.learningDue += 1;
			else fEntry.reviewDue += 1;
			futureForecast.set(dk, fEntry);
		}

		const stab = c.card.stability ?? 0;
		if (c.card.state === State.New) {
			newCount += 1;
			stabCounts.new += 1;
		} else {
			const ret = getCardRetrievability(c, now);
			retSum += ret;
			retCount += 1;

			if (c.card.state === State.Learning || c.card.state === State.Relearning) {
				learningCount += 1;
			} else if (stab >= 21) {
				masteredCount += 1;
			} else {
				reviewCount += 1;
			}

			if (stab < 1) stabCounts.lt1 += 1;
			else if (stab < 7) stabCounts.d1_6 += 1;
			else if (stab < 21) stabCounts.d7_20 += 1;
			else if (stab < 60) stabCounts.d21_59 += 1;
			else stabCounts.d60p += 1;

			const retPct = Math.round(ret * 100);
			const leech = isCardLeech(c);
			if (leech) leechCount += 1;

			if (leech || (c.card.lapses ?? 0) >= 2 || retPct < 82) {
				const entry = entryByPKey.get(c.key);
				const catKey = canonicalTopicForKey(c.key, c.category);
				weakSpotCandidates.push({
					key: c.key,
					title: c.title,
					category: catKey,
					categoryLabel: TOPIC_PALETTE[catKey]?.label ?? c.category,
					lapses: c.card.lapses ?? 0,
					reps: c.card.reps ?? 0,
					retrievabilityPct: retPct,
					isLeech: leech,
					isDue: dueDate.getTime() <= now.getTime(),
					path: entry?.path ?? null
				});
			}
		}
	}

	const weakSpots = weakSpotCandidates
		.sort(
			(a, b) =>
				Number(b.isLeech) - Number(a.isLeech) ||
				b.lapses - a.lapses ||
				a.retrievabilityPct - b.retrievabilityPct ||
				Number(b.isDue) - Number(a.isDue)
		)
		.slice(0, 16);

	const thirtyDaysAgoMs = now.getTime() - 30 * DAY_MS;
	let ret30Total = 0;
	let ret30Pass = 0;
	const ratingCounts = { again: 0, hard: 0, good: 0, easy: 0 };

	for (const log of revlogs) {
		if (log.reviewAt >= thirtyDaysAgoMs) {
			ret30Total += 1;
			if (log.rating !== Rating.Again) ret30Pass += 1;
			if (log.rating === Rating.Again) ratingCounts.again += 1;
			else if (log.rating === Rating.Hard) ratingCounts.hard += 1;
			else if (log.rating === Rating.Good) ratingCounts.good += 1;
			else if (log.rating === Rating.Easy) ratingCounts.easy += 1;
		}
	}

	const forecast30d: ForecastDayDetail[] = [];
	for (let offset = 0; offset < 30; offset++) {
		const dt = addDays(today, offset);
		const dk = toLocalDateKey(dt);
		const label =
			offset === 0 ? 'Today' : offset === 1 ? 'Tmrw' : offset < 7 ? DAYS_SHORT[dt.getDay()] : formatShortDate(dk);
		const shortLabel = offset === 0 ? 'Today' : `${dt.getDate()}`;
		if (offset === 0) {
			forecast30d.push({
				dateKey: dk,
				label,
				shortLabel,
				total: dueNow,
				learningDue: dueLearningNow,
				reviewDue: dueReviewNow
			});
		} else {
			const f = futureForecast.get(dk) ?? { learningDue: 0, reviewDue: 0 };
			forecast30d.push({
				dateKey: dk,
				label,
				shortLabel,
				total: f.learningDue + f.reviewDue,
				learningDue: f.learningDue,
				reviewDue: f.reviewDue
			});
		}
	}

	const totalCards = cards.length;
	const stateDistribution: DistributionSlice[] = [
		{
			id: 'mastered',
			label: 'Mastered (21d+)',
			count: masteredCount,
			pct: pct(masteredCount, totalCards),
			color: '#34d399'
		},
		{
			id: 'review',
			label: 'Review',
			count: reviewCount,
			pct: pct(reviewCount, totalCards),
			color: '#3b82f6'
		},
		{
			id: 'learning',
			label: 'Learning',
			count: learningCount,
			pct: pct(learningCount, totalCards),
			color: '#f59e0b'
		},
		{
			id: 'new',
			label: 'New',
			count: newCount,
			pct: pct(newCount, totalCards),
			color: '#a855f7'
		},
		{
			id: 'suspended',
			label: 'Paused',
			count: suspended,
			pct: pct(suspended, totalCards),
			color: '#64748b'
		}
	];

	const ratingDistribution30d: DistributionSlice[] = [
		{
			id: 'again',
			label: 'Again',
			count: ratingCounts.again,
			pct: pct(ratingCounts.again, ret30Total),
			color: '#fb7185'
		},
		{
			id: 'hard',
			label: 'Hard',
			count: ratingCounts.hard,
			pct: pct(ratingCounts.hard, ret30Total),
			color: '#f59e0b'
		},
		{
			id: 'good',
			label: 'Good',
			count: ratingCounts.good,
			pct: pct(ratingCounts.good, ret30Total),
			color: '#3b82f6'
		},
		{
			id: 'easy',
			label: 'Easy',
			count: ratingCounts.easy,
			pct: pct(ratingCounts.easy, ret30Total),
			color: '#34d399'
		}
	];

	const activeNonSuspended = Math.max(0, totalCards - suspended);
	const stabilityBuckets: StabilityBucket[] = [
		{ id: 'new', label: 'New', count: stabCounts.new, pct: pct(stabCounts.new, activeNonSuspended) },
		{ id: 'lt1', label: '< 1d', count: stabCounts.lt1, pct: pct(stabCounts.lt1, activeNonSuspended) },
		{ id: 'd1_6', label: '1–6d', count: stabCounts.d1_6, pct: pct(stabCounts.d1_6, activeNonSuspended) },
		{ id: 'd7_20', label: '7–20d', count: stabCounts.d7_20, pct: pct(stabCounts.d7_20, activeNonSuspended) },
		{ id: 'd21_59', label: '21–59d', count: stabCounts.d21_59, pct: pct(stabCounts.d21_59, activeNonSuspended) },
		{ id: 'd60p', label: '60d+', count: stabCounts.d60p, pct: pct(stabCounts.d60p, activeNonSuspended) }
	];

	const packCoverage: PackCoverageRow[] = CURATED_PACKS.map((pack) => {
		let enrolled = 0;
		let due = 0;
		let mastered = 0;
		for (const cand of pack.candidates) {
			const c = cardsByKey.get(cand.key);
			if (!c) continue;
			enrolled += 1;
			if (isCardDue(c, now)) due += 1;
			if (!c.suspended && (c.card.stability ?? 0) >= 21) mastered += 1;
		}
		return {
			id: pack.id,
			title: pack.title,
			subtitle: pack.subtitle,
			total: pack.candidates.length,
			enrolled,
			due,
			mastered,
			pct: pct(enrolled, pack.candidates.length)
		};
	});

	const nextDueText =
		dueNow > 0
			? 'Due now'
			: earliestFutureDue
				? `in ${formatShortInterval(earliestFutureDue, now)}`
				: totalCards === 0
					? 'Deck empty'
					: 'None scheduled';

	// 10. Notes Summary
	const activeNotes = notes.filter(
		(n) => n.markdown.trim().length > 0 || (n.tags?.length ?? 0) > 0
	);
	let itemNotes = 0;
	let moduleNotes = 0;
	const tagCountsMap = new Map<string, number>();
	for (const n of activeNotes) {
		if (n.scope === 'module') moduleNotes += 1;
		else itemNotes += 1;
		for (const t of n.tags ?? []) {
			const clean = t.trim().toLowerCase();
			if (clean) tagCountsMap.set(clean, (tagCountsMap.get(clean) ?? 0) + 1);
		}
	}
	const recentNotes: RecentNoteRow[] = [...activeNotes]
		.sort((a, b) => b.updatedAt - a.updatedAt)
		.slice(0, 24)
		.map((n) => ({
			key: n.key,
			title: resolveNoteTitle(n),
			snippet: n.markdown.replace(/\s+/g, ' ').trim().slice(0, 140),
			tags: n.tags ?? [],
			scope: n.scope,
			updatedAt: n.updatedAt,
			path: resolveNotePath(n)
		}));

	// 11. Recommended Next Up (unfinished P0 non-DSA + 4-5★ DSA)
	const recommendedCandidates: RecommendedItemRow[] = [];
	for (const entry of QUESTION_ENTRIES) {
		if (checks[entry.pKey]) continue;
		const isEss = entry.isDsa
			? (entry.item.stars ?? 0) >= 4
			: entry.item.priority === 'P0';
		if (!isEss) continue;
		const cat = entry.primaryCategory.category;
		recommendedCandidates.push({
			pKey: entry.pKey,
			title: entry.item.title,
			category: cat,
			categoryLabel: entry.primaryCategory.navLabel,
			trackGroup: trackGroupForCategory(cat),
			priority: entry.item.priority,
			difficulty: entry.item.difficulty,
			stars: entry.item.stars ?? 0,
			path: entry.path,
			inSrs: cardsByKey.has(entry.pKey),
			hasNote: notesByPKey.has(entry.pKey),
			item: entry.item
		});
	}
	recommendedCandidates.sort((a, b) => {
		const aP0 = a.priority === 'P0' ? 0 : 1;
		const bP0 = b.priority === 'P0' ? 0 : 1;
		if (aP0 !== bP0) return aP0 - bP0;
		if (b.stars !== a.stars) return b.stars - a.stars;
		return (b.item.score ?? 0) - (a.item.score ?? 0);
	});

	// 12. 53-Week Combined Heatmap
	const WEEKS = 53;
	const todayDow = today.getDay();
	const hmStart = addDays(today, -((WEEKS - 1) * 7 + todayDow));
	const cells: HeatmapCell[] = [];
	const monthLabels = new Array<string>(WEEKS).fill('');
	let totalYearSolves = 0;
	let totalYearReviews = 0;
	let totalYearCombined = 0;
	let activeDaysCombined = 0;

	for (let col = 0; col < WEEKS; col++) {
		let colMonth = '';
		for (let row = 0; row < 7; row++) {
			const dt = addDays(hmStart, col * 7 + row);
			if (dt > today) {
				cells.push({ empty: true });
				continue;
			}
			if (dt.getDate() === 1) colMonth = MONTHS[dt.getMonth()];
			else if (col === 0 && row === 0 && dt.getDate() <= 7) colMonth = MONTHS[dt.getMonth()];

			const dk = toLocalDateKey(dt);
			const rec = dailyMap.get(dk);
			const solves = rec?.solves ?? 0;
			const reviews = rec?.reviews ?? 0;
			const combined = solves + reviews;
			if (solves > 0) totalYearSolves += solves;
			if (reviews > 0) totalYearReviews += reviews;
			if (combined > 0) {
				totalYearCombined += combined;
				activeDaysCombined += 1;
			}
			cells.push({
				empty: false,
				date: dk,
				solves,
				reviews,
				combined,
				solveLevel: heatLevel(solves, [1, 2, 4]),
				reviewLevel: heatLevel(reviews, [2, 6, 12]),
				combinedLevel: heatLevel(combined, [2, 6, 12]),
				solvedKeys: rec?.solvedKeys ?? []
			});
		}
		monthLabels[col] = colMonth;
	}

	return {
		generatedAt: now.getTime(),
		goals,
		overall: {
			done: overallDone,
			total: QUESTION_ENTRIES.length,
			pct: pct(overallDone, QUESTION_ENTRIES.length),
			remaining: Math.max(0, QUESTION_ENTRIES.length - overallDone),
			undatedSolves,
			focusMs: overallFocusMs
		},
		essential: {
			done: essentialDone,
			total: essentialTotal,
			pct: pct(essentialDone, essentialTotal),
			remaining: Math.max(0, essentialTotal - essentialDone),
			p0Done,
			p0Total,
			dsaHighFreqDone,
			dsaHighFreqTotal
		},
		today: {
			dateKey: todayKey,
			solvedToday,
			reviewedToday,
			exercisesGoal: goals.dailyExercises,
			reviewsGoal: goals.dailyReviews,
			exercisesPct: Math.min(100, pct(solvedToday, goals.dailyExercises)),
			reviewsPct: Math.min(100, pct(reviewedToday, goals.dailyReviews)),
			daysRemaining,
			neededPerDay
		},
		streaks: {
			currentCombined,
			longestCombined,
			currentSolve,
			currentReview,
			activeDays30d,
			activeDays365d,
			last7Solves,
			prev7Solves,
			last7Reviews,
			prev7Reviews,
			velocityDeltaPct
		},
		tracks,
		byCategory,
		uniqueDsa,
		byPriority,
		byDifficulty,
		byFormat,
		conceptQueue: {
			total: conceptEntries.length,
			drafted: conceptDrafted,
			submitted: conceptSubmitted,
			reviewed: conceptReviewed
		},
		patterns,
		dataStructures,
		srs: {
			total: totalCards,
			dueNow,
			suspended,
			newCount,
			learningCount,
			reviewCount,
			masteredCount,
			leechCount,
			reviewedToday,
			streakDays: currentReview,
			retention30dPct: ret30Total > 0 ? Math.round((ret30Pass / ret30Total) * 100) : 100,
			nextDueText,
			avgRetrievabilityPct: retCount > 0 ? Math.round((retSum / retCount) * 100) : 100,
			coveragePct: pct(
				cards.filter((c) => entryByPKey.has(c.key)).length,
				QUESTION_ENTRIES.length
			),
			stateDistribution,
			ratingDistribution30d,
			stabilityBuckets,
			forecast30d,
			packCoverage,
			weakSpots
		},
		notes: {
			total: activeNotes.length,
			itemNotes,
			moduleNotes,
			tagCounts: [...tagCountsMap.entries()]
				.map(([tag, count]) => ({ tag, count }))
				.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
			recent: recentNotes
		},
		recommendedNext: recommendedCandidates.slice(0, 48),
		heatmap53w: {
			weeks: WEEKS,
			cells,
			monthLabels,
			totalYearSolves,
			totalYearReviews,
			totalYearCombined,
			activeDaysCombined
		},
		_internal: {
			nowMs: now.getTime(),
			earliestDateKey,
			dailyMap
		}
	};
}

export function getTimelineRange(
	window: TimelineWindow,
	now: Date,
	earliestDateKey?: string | null
): {
	start: Date;
	end: Date;
	startKey: string;
	endKey: string;
	windowLabel: string;
	rangeNote: string;
	bucketKind: 'day' | 'week' | 'month';
} {
	const today = startOfDay(now);
	const endKey = toLocalDateKey(today);
	let start: Date;
	let windowLabel: string;
	let bucketKind: 'day' | 'week' | 'month' = 'day';

	switch (window) {
		case 'this-week': {
			// Monday-to-today calendar week
			const monOffset = (today.getDay() + 6) % 7;
			start = addDays(today, -monOffset);
			windowLabel = 'This Week';
			break;
		}
		case '7d':
			start = addDays(today, -6);
			windowLabel = 'Past 7 Days';
			break;
		case '14d':
			start = addDays(today, -13);
			windowLabel = '14 Days';
			break;
		case 'this-month':
			start = new Date(today.getFullYear(), today.getMonth(), 1);
			windowLabel = 'This Month';
			break;
		case '30d':
			start = addDays(today, -29);
			windowLabel = '30 Days';
			break;
		case '90d':
			start = addDays(today, -89);
			windowLabel = '90 Days';
			bucketKind = 'week';
			break;
		case '1y':
			start = addDays(today, -364);
			windowLabel = '1 Year';
			bucketKind = 'week';
			break;
		case 'all': {
			if (earliestDateKey && earliestDateKey <= endKey) {
				start = parseLocalDateKey(earliestDateKey);
			} else {
				start = addDays(today, -29);
			}
			const spanDays = Math.round((today.getTime() - start.getTime()) / DAY_MS) + 1;
			bucketKind = spanDays <= 35 ? 'day' : spanDays <= 420 ? 'week' : 'month';
			windowLabel = 'All Time';
			break;
		}
	}

	const startKey = toLocalDateKey(start);
	const rangeNote =
		startKey === endKey
			? formatFullDate(endKey)
			: `${formatShortDate(startKey)} – ${formatShortDate(endKey)}`;

	return { start, end: today, startKey, endKey, windowLabel, rangeNote, bucketKind };
}

export function getTimelineSeries(
	snapshot: DashboardSnapshot,
	window: TimelineWindow
): TimelineSeriesResult {
	const now = new Date(snapshot._internal.nowMs);
	const { start, end, startKey, endKey, windowLabel, rangeNote, bucketKind } = getTimelineRange(
		window,
		now,
		snapshot._internal.earliestDateKey
	);

	// Baseline cumulative solves strictly before `startKey`
	let runningCumulative = snapshot.overall.undatedSolves;
	for (const [dk, rec] of snapshot._internal.dailyMap.entries()) {
		if (dk < startKey) {
			runningCumulative += rec.checkedSolvedKeys.length;
		}
	}

	// Optional target pace projection line if user set a future targetDate
	const windowStartBaseline = runningCumulative;
	let targetDtMs: number | null = null;
	if (snapshot.goals.targetDate) {
		targetDtMs = startOfDay(parseLocalDateKey(snapshot.goals.targetDate)).getTime();
	}
	const todayMs = end.getTime();
	const startMs = start.getTime();
	const goalTotal = snapshot.overall.total;
	const computeTargetAt = (dtMs: number): number | null => {
		if (!targetDtMs || targetDtMs <= startMs || todayMs >= targetDtMs) return null;
		const totalSpan = Math.max(DAY_MS, targetDtMs - startMs);
		const progressRatio = Math.max(0, Math.min(1, (dtMs - startMs) / totalSpan));
		return Math.round(windowStartBaseline + (goalTotal - windowStartBaseline) * progressRatio);
	};

	const points: TimelineBucketPoint[] = [];

	if (bucketKind === 'day') {
		let cursor = new Date(start.getTime());
		while (cursor.getTime() <= todayMs) {
			const dk = toLocalDateKey(cursor);
			const rec = snapshot._internal.dailyMap.get(dk);
			const solves = rec?.solves ?? 0;
			const reviews = rec?.reviews ?? 0;
			const passCount = rec?.passCount ?? 0;
			const totalRated = rec?.totalRated ?? 0;
			runningCumulative += rec?.checkedSolvedKeys.length ?? 0;

			points.push({
				key: dk,
				label:
					window === 'this-week' || window === '7d'
						? `${DAYS_SHORT[cursor.getDay()]} ${cursor.getDate()}`
						: `${MONTHS[cursor.getMonth()]} ${cursor.getDate()}`,
				tooltipLabel: formatFullDate(dk),
				solves,
				reviews,
				combined: solves + reviews,
				cumulativeSolved: runningCumulative,
				targetPaceSolved: computeTargetAt(cursor.getTime()),
				passCount,
				totalRated,
				passRatePct: totalRated > 0 ? Math.round((passCount / totalRated) * 100) : null
			});
			cursor = addDays(cursor, 1);
		}
	} else if (bucketKind === 'week') {
		let cursor = new Date(start.getTime());
		while (cursor.getTime() <= todayMs) {
			const bucketEndDt = addDays(cursor, 6);
			const clampedEnd = bucketEndDt.getTime() > todayMs ? end : bucketEndDt;
			let solves = 0;
			let reviews = 0;
			let passCount = 0;
			let totalRated = 0;

			let inner = new Date(cursor.getTime());
			while (inner.getTime() <= clampedEnd.getTime()) {
				const dk = toLocalDateKey(inner);
				const rec = snapshot._internal.dailyMap.get(dk);
				if (rec) {
					solves += rec.solves;
					reviews += rec.reviews;
					passCount += rec.passCount;
					totalRated += rec.totalRated;
					runningCumulative += rec.checkedSolvedKeys.length;
				}
				inner = addDays(inner, 1);
			}

			const sKey = toLocalDateKey(cursor);
			const eKey = toLocalDateKey(clampedEnd);
			points.push({
				key: sKey,
				label: formatShortDate(sKey),
				tooltipLabel: sKey === eKey ? formatShortDate(sKey) : `${formatShortDate(sKey)} – ${formatShortDate(eKey)}`,
				solves,
				reviews,
				combined: solves + reviews,
				cumulativeSolved: runningCumulative,
				targetPaceSolved: computeTargetAt(clampedEnd.getTime()),
				passCount,
				totalRated,
				passRatePct: totalRated > 0 ? Math.round((passCount / totalRated) * 100) : null
			});
			cursor = addDays(cursor, 7);
		}
	} else {
		// Month buckets for multi-year All Time spans
		let year = start.getFullYear();
		let month = start.getMonth();
		const endYear = end.getFullYear();
		const endMonth = end.getMonth();
		while (year < endYear || (year === endYear && month <= endMonth)) {
			const mStart = new Date(year, month, 1);
			const mEnd = new Date(year, month + 1, 0);
			const clampedStart = mStart.getTime() < startMs ? start : mStart;
			const clampedEnd = mEnd.getTime() > todayMs ? end : mEnd;
			let solves = 0;
			let reviews = 0;
			let passCount = 0;
			let totalRated = 0;

			let inner = new Date(clampedStart.getTime());
			while (inner.getTime() <= clampedEnd.getTime()) {
				const dk = toLocalDateKey(inner);
				const rec = snapshot._internal.dailyMap.get(dk);
				if (rec) {
					solves += rec.solves;
					reviews += rec.reviews;
					passCount += rec.passCount;
					totalRated += rec.totalRated;
					runningCumulative += rec.checkedSolvedKeys.length;
				}
				inner = addDays(inner, 1);
			}

			const mKey = `${year}-${String(month + 1).padStart(2, '0')}`;
			points.push({
				key: mKey,
				label: `${MONTHS[month]} '${String(year).slice(2)}`,
				tooltipLabel: `${MONTHS[month]} ${year}`,
				solves,
				reviews,
				combined: solves + reviews,
				cumulativeSolved: runningCumulative,
				targetPaceSolved: computeTargetAt(clampedEnd.getTime()),
				passCount,
				totalRated,
				passRatePct: totalRated > 0 ? Math.round((passCount / totalRated) * 100) : null
			});

			month += 1;
			if (month > 11) {
				month = 0;
				year += 1;
			}
		}
	}

	let totalSolves = 0;
	let totalReviews = 0;
	let totalPass = 0;
	let totalRatedAll = 0;
	for (const pt of points) {
		totalSolves += pt.solves;
		totalReviews += pt.reviews;
		totalPass += pt.passCount;
		totalRatedAll += pt.totalRated;
	}

	return {
		window,
		windowLabel,
		rangeNote,
		bucketKind,
		points,
		totalSolves,
		totalReviews,
		totalCombined: totalSolves + totalReviews,
		avgPassRatePct: totalRatedAll > 0 ? Math.round((totalPass / totalRatedAll) * 100) : null
	};
}

export function getWindowDonutData(
	snapshot: DashboardSnapshot,
	window: TimelineWindow,
	metric: TimelineMetric,
	dimension: DonutDimension
): WindowDonutResult {
	const now = new Date(snapshot._internal.nowMs);
	const { startKey, endKey, windowLabel } = getTimelineRange(
		window,
		now,
		snapshot._internal.earliestDateKey
	);

	const agg = new Map<
		string,
		{ label: string; color: string; solves: number; reviews: number; count: number }
	>();

	const bump = (id: string, label: string, color: string, kind: 'solve' | 'review') => {
		const row = agg.get(id) ?? { label, color, solves: 0, reviews: 0, count: 0 };
		if (kind === 'solve') row.solves += 1;
		else row.reviews += 1;
		row.count += 1;
		agg.set(id, row);
	};

	const recordKeyForDimension = (key: string, kind: 'solve' | 'review') => {
		const entry = entryByPKey.get(key);
		if (dimension === 'topic') {
			const cat = canonicalTopicForKey(key);
			const meta = TOPIC_PALETTE[cat] ?? { label: cat, color: '#64748b' };
			bump(cat, meta.label, meta.color, kind);
			return;
		}
		if (dimension === 'format') {
			const k: ModuleKind = entry?.item.kind ?? 'coding';
			const meta = FORMAT_PALETTE[k];
			bump(k, meta.label, meta.color, kind);
			return;
		}
		if (dimension === 'difficulty') {
			const diff = entry?.item.difficulty ?? 'Medium';
			const meta = DIFF_PALETTE[diff] ?? { label: diff, color: '#64748b' };
			bump(diff, meta.label, meta.color, kind);
			return;
		}
		// pattern dimension (DSA techniques, or non-DSA category fallback)
		if (entry?.isDsa && entry.tech.length > 0) {
			const pat = entry.tech[0];
			bump(pat, pat, '#3b82f6', kind);
		} else if (entry) {
			const cat = canonicalTopicForKey(key);
			const label = `${TOPIC_PALETTE[cat]?.label ?? cat} (Core)`;
			bump(`core:${cat}`, label, TOPIC_PALETTE[cat]?.color ?? '#64748b', kind);
		} else {
			bump('other', 'General', '#64748b', kind);
		}
	};

	for (const [dk, rec] of snapshot._internal.dailyMap.entries()) {
		if (dk < startKey || dk > endKey) continue;
		if (metric === 'combined' || metric === 'solves') {
			for (const k of rec.solvedKeys) {
				recordKeyForDimension(k, 'solve');
			}
		}
		if (metric === 'combined' || metric === 'reviews') {
			for (const k of rec.reviewedKeys) {
				recordKeyForDimension(k, 'review');
			}
		}
	}

	const sorted = [...agg.entries()]
		.map(([id, v]) => ({ id, ...v }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

	let finalRows = sorted;
	if (dimension === 'pattern' && sorted.length > 7) {
		const top = sorted.slice(0, 7);
		const rest = sorted.slice(7);
		const restSolves = rest.reduce((s, r) => s + r.solves, 0);
		const restReviews = rest.reduce((s, r) => s + r.reviews, 0);
		finalRows = [
			...top,
			{
				id: 'other-patterns',
				label: 'Other Patterns',
				color: '#64748b',
				solves: restSolves,
				reviews: restReviews,
				count: restSolves + restReviews
			}
		];
	}

	const total = finalRows.reduce((s, r) => s + r.count, 0);
	const slices: DistributionSlice[] = finalRows.map((r, idx) => ({
		id: r.id,
		label: r.label,
		count: r.count,
		pct: pct(r.count, total),
		color:
			dimension === 'pattern'
				? PATTERN_COLORS[idx % PATTERN_COLORS.length]
				: r.color,
		solves: r.solves,
		reviews: r.reviews
	}));

	const totalLabel =
		metric === 'solves'
			? total === 1
				? '1 solved'
				: `${total} solved`
			: metric === 'reviews'
				? total === 1
					? '1 review'
					: `${total} reviews`
				: total === 1
					? '1 event'
					: `${total} events`;

	return {
		window,
		windowLabel,
		metric,
		dimension,
		total,
		totalLabel,
		slices
	};
}
