import { describe, expect, it } from 'vitest';
import {
	computeDashboardSnapshot,
	getTimelineRange,
	getTimelineSeries,
	getWindowDonutData,
	toLocalDateKey
} from '$lib/analytics/dashboard';
import { applyCardReview, createNewSrsCard, Rating } from '$lib/srs/fsrs';
import type { NoteRecord, SrsCardRecord, SrsRevlogRecord } from '$lib/db/dexie';

// Fixed reference local date: Saturday, Dec 5, 2026 12:00:00 local time
const REF_NOW = new Date(2026, 11, 5, 12, 0, 0);

function daysAgo(n: number): Date {
	return new Date(REF_NOW.getFullYear(), REF_NOW.getMonth(), REF_NOW.getDate() - n, 10, 0, 0);
}

describe('Dashboard Analytics Engine', () => {
	it('handles completely empty stores safely without NaN', () => {
		const snap = computeDashboardSnapshot({
			checks: {},
			activity: {},
			cards: [],
			revlogs: [],
			notes: [],
			now: REF_NOW
		});

		expect(snap.overall.total).toBe(591);
		expect(snap.overall.done).toBe(0);
		expect(snap.overall.pct).toBe(0);
		expect(snap.essential.done).toBe(0);
		expect(snap.essential.total).toBeGreaterThan(0);
		expect(snap.streaks.currentCombined).toBe(0);
		expect(snap.streaks.longestCombined).toBe(0);
		expect(snap.srs.retention30dPct).toBe(100);
		expect(snap.srs.avgRetrievabilityPct).toBe(100);
		expect(snap.srs.forecast30d).toHaveLength(30);
		expect(snap.heatmap53w.cells.length).toBeGreaterThan(360);

		const donut = getWindowDonutData(snap, '30d', 'combined', 'topic');
		expect(donut.total).toBe(0);
		expect(donut.slices).toEqual([]);
	});

	it('deduplicates overlapping DSA lists across Blind 75, NeetCode 150, and FG 300', () => {
		// Two Sum is in Blind 75, NeetCode 150, and MeetAPro FG 300 under lc:two-sum
		const todayKey = toLocalDateKey(REF_NOW);
		const snap = computeDashboardSnapshot({
			checks: { 'lc:two-sum': true },
			activity: { [todayKey]: ['lc:two-sum'] },
			cards: [],
			revlogs: [],
			notes: [],
			now: REF_NOW
		});

		expect(snap.overall.done).toBe(1);
		expect(snap.uniqueDsa.done).toBe(1);

		const b75 = snap.byCategory.find((c) => c.category === 'blind75')!;
		const nc150 = snap.byCategory.find((c) => c.category === 'neetcode150')!;
		const fg300 = snap.byCategory.find((c) => c.category === 'dsa')!;
		expect(b75.done).toBe(1);
		expect(nc150.done).toBe(1);
		expect(fg300.done).toBe(1);

		// Topic donut counts Two Sum once under DSA (not 3 times)
		const topicDonut = getWindowDonutData(snap, 'this-week', 'solves', 'topic');
		expect(topicDonut.total).toBe(1);
		expect(topicDonut.slices).toHaveLength(1);
		expect(topicDonut.slices[0].id).toBe('dsa');
		expect(topicDonut.slices[0].pct).toBe(100);
	});

	it('computes calendar-aware This Week, Past 7 Days, and This Month timeline ranges accurately', () => {
		// REF_NOW is Saturday Dec 5, 2026:
		// - This Week: Mon Nov 30 .. Sat Dec 5 (6 days)
		// - Past 7 Days: Sun Nov 29 .. Sat Dec 5 (7 days)
		// - This Month: Tue Dec 1 .. Sat Dec 5 (5 days)
		const thisWeek = getTimelineRange('this-week', REF_NOW);
		expect(thisWeek.startKey).toBe('2026-11-30');
		expect(thisWeek.endKey).toBe('2026-12-05');
		expect(thisWeek.bucketKind).toBe('day');

		const past7 = getTimelineRange('7d', REF_NOW);
		expect(past7.startKey).toBe('2026-11-29');
		expect(past7.endKey).toBe('2026-12-05');

		const thisMonth = getTimelineRange('this-month', REF_NOW);
		expect(thisMonth.startKey).toBe('2026-12-01');
		expect(thisMonth.endKey).toBe('2026-12-05');

		const snap = computeDashboardSnapshot({
			checks: {
				'lc:two-sum': true,
				'lp-gil': true,
				'js-debounce': true
			},
			activity: {
				'2026-11-29': ['js-debounce'], // in 7d, NOT in this-week or this-month
				'2026-11-30': ['lc:two-sum'],  // in this-week and 7d, NOT in this-month
				'2026-12-03': ['lp-gil']       // in all three
			},
			cards: [],
			revlogs: [],
			notes: [],
			now: REF_NOW
		});

		const seriesWeek = getTimelineSeries(snap, 'this-week');
		expect(seriesWeek.points).toHaveLength(6);
		expect(seriesWeek.totalSolves).toBe(2);
		expect(seriesWeek.points.at(-1)?.cumulativeSolved).toBe(3);

		const series7d = getTimelineSeries(snap, '7d');
		expect(series7d.points).toHaveLength(7);
		expect(series7d.totalSolves).toBe(3);

		const seriesMonth = getTimelineSeries(snap, 'this-month');
		expect(seriesMonth.points).toHaveLength(5);
		expect(seriesMonth.totalSolves).toBe(1);
		// Baseline before Dec 1 includes Nov 29 + Nov 30 (2 items)
		expect(seriesMonth.points[0].cumulativeSolved).toBe(2);
		expect(seriesMonth.points.at(-1)?.cumulativeSolved).toBe(3);

		const donutMonth = getWindowDonutData(snap, 'this-month', 'solves', 'topic');
		expect(donutMonth.total).toBe(1);
		expect(donutMonth.slices[0].id).toBe('python');
	});

	it('anchors undated legacy checks so cumulative timeline still lands on overall.done', () => {
		const snap = computeDashboardSnapshot({
			checks: {
				'lc:two-sum': true,
				'lp-gil': true,
				'js-debounce': true
			},
			activity: {
				'2026-12-05': ['lp-gil']
			},
			cards: [],
			revlogs: [],
			notes: [],
			now: REF_NOW
		});

		expect(snap.overall.undatedSolves).toBe(2);
		const series = getTimelineSeries(snap, '7d');
		expect(series.points[0].cumulativeSolved).toBe(2);
		expect(series.points.at(-1)?.cumulativeSolved).toBe(3);
	});

	it('computes combined streaks, FSRS weak spots, stability buckets, and notes breakdown', () => {
		// Streak across Dec 2 (solve), Dec 3 (review), Dec 4 (solve), Dec 5 (review) => 4d combined streak
		const d10 = daysAgo(10);
		const d3 = daysAgo(2); // Dec 3
		const d0 = REF_NOW;

		let cardWeak = createNewSrsCard(
			{
				key: 'lp-gil',
				page: 'interview-questions',
				category: 'python',
				title: 'GIL, threads, multiprocessing and asyncio',
				front: 'Compare concurrency models',
				back: 'GIL serializes bytecode'
			},
			d10
		);
		const r1 = applyCardReview(cardWeak, Rating.Good, d10);
		cardWeak = r1.updatedCard;
		const r2 = applyCardReview(cardWeak, Rating.Again, d3);
		cardWeak = r2.updatedCard;
		cardWeak.card.lapses = 3; // leech

		let cardStrong = createNewSrsCard(
			{
				key: 'lc:two-sum',
				page: 'interview-questions',
				category: 'blind75',
				title: 'Two Sum',
				front: 'Find pair',
				back: 'Hash map'
			},
			d10
		);
		const r3 = applyCardReview(cardStrong, Rating.Easy, d0);
		cardStrong = r3.updatedCard;
		cardStrong.card.stability = 30;

		const cards: SrsCardRecord[] = [cardWeak, cardStrong];
		const revlogs: SrsRevlogRecord[] = [
			{ ...r1.revlog, id: 1 },
			{ ...r2.revlog, id: 2 },
			{ ...r3.revlog, id: 3 }
		];

		const notes: NoteRecord[] = [
			{
				key: 'item:lp-gil',
				scope: 'item',
				page: 'interview-questions',
				title: 'GIL notes',
				markdown: 'Remember C extensions can release the GIL.',
				tags: ['tricky', 'asked'],
				createdAt: d3.getTime(),
				updatedAt: d0.getTime()
			},
			{
				key: 'mod:js-async',
				scope: 'module',
				page: 'interview-questions',
				title: 'JS Async Cheat Sheet',
				markdown: 'Microtasks drain before rAF and macrotasks.',
				tags: ['revisit'],
				createdAt: d10.getTime(),
				updatedAt: d3.getTime()
			}
		];

		const snap = computeDashboardSnapshot({
			checks: { 'lc:two-sum': true },
			activity: {
				'2026-12-02': ['lc:two-sum'],
				'2026-12-04': ['js-debounce']
			},
			cards,
			revlogs,
			notes,
			goals: { dailyExercises: 4, dailyReviews: 5, targetDate: '2026-12-20' },
			now: REF_NOW
		});

		expect(snap.streaks.currentCombined).toBe(4);
		expect(snap.streaks.longestCombined).toBe(4);
		expect(snap.today.reviewedToday).toBe(1);
		expect(snap.today.daysRemaining).toBe(15);

		expect(snap.srs.leechCount).toBe(1);
		expect(snap.srs.masteredCount).toBe(1);
		expect(snap.srs.weakSpots[0].key).toBe('lp-gil');
		expect(snap.srs.weakSpots[0].isLeech).toBe(true);
		expect(snap.srs.retention30dPct).toBe(67); // 2 non-Again out of 3

		expect(snap.notes.total).toBe(2);
		expect(snap.notes.itemNotes).toBe(1);
		expect(snap.notes.moduleNotes).toBe(1);
		expect(snap.notes.tagCounts[0].count).toBe(1);

		// Combined donut in 7d includes both activity solves and revlogs
		const combinedDonut = getWindowDonutData(snap, '7d', 'combined', 'topic');
		expect(combinedDonut.total).toBe(4); // 2 solves + 2 reviews inside 7d
		expect(snap.recommendedNext.length).toBeGreaterThan(0);
		expect(snap.recommendedNext.some((r) => r.pKey === 'lc:two-sum')).toBe(false);
	});

	it('aggregates 90d/1y/all weekly buckets, target pace line, and format/difficulty/pattern donuts', () => {
		const snap = computeDashboardSnapshot({
			checks: {
				'lc:two-sum': true,
				'lp-gil': true
			},
			activity: {
				'2026-09-15': ['lc:two-sum'],
				'2026-12-05': ['lp-gil']
			},
			cards: [],
			revlogs: [],
			notes: [],
			goals: { dailyExercises: 3, dailyReviews: 10, targetDate: '2026-12-30' },
			now: REF_NOW
		});

		const series90 = getTimelineSeries(snap, '90d');
		expect(series90.bucketKind).toBe('week');
		expect(series90.points.length).toBeGreaterThanOrEqual(12);
		expect(series90.totalSolves).toBe(2);
		expect(series90.points.at(-1)?.cumulativeSolved).toBe(2);
		expect(series90.points.at(-1)?.targetPaceSolved).not.toBeNull();

		const seriesAll = getTimelineSeries(snap, 'all');
		expect(seriesAll.totalSolves).toBe(2);
		expect(seriesAll.points.at(-1)?.cumulativeSolved).toBe(2);

		const formatDonut = getWindowDonutData(snap, 'all', 'solves', 'format');
		expect(formatDonut.total).toBe(2);
		expect(formatDonut.slices.reduce((s, x) => s + x.count, 0)).toBe(2);

		const diffDonut = getWindowDonutData(snap, 'all', 'solves', 'difficulty');
		expect(diffDonut.total).toBe(2);

		const patDonut = getWindowDonutData(snap, 'all', 'solves', 'pattern');
		expect(patDonut.total).toBe(2);
	});

	it('rolls up item study time across overall, tracks, categories, and taxonomy with DSA deduplication', () => {
		const snap = computeDashboardSnapshot({
			checks: {},
			activity: {},
			cards: [],
			revlogs: [],
			notes: [],
			itemFocusMsByKey: {
				'lc:two-sum': 600_000, // 10m across Blind 75, NeetCode 150, FG 300
				'js-debounce': 300_000, // 5m in Frontend / JavaScript
				'lp-gil': 180_000 // 3m in Backend / Python
			},
			now: REF_NOW
		});

		expect(snap.overall.focusMs).toBe(1_080_000);
		expect(snap.tracks.find((t) => t.id === 'dsa')?.focusMs).toBe(600_000);
		expect(snap.tracks.find((t) => t.id === 'frontend')?.focusMs).toBe(300_000);
		expect(snap.tracks.find((t) => t.id === 'backend')?.focusMs).toBe(180_000);
		expect(snap.tracks.find((t) => t.id === 'ai-systems')?.focusMs).toBe(0);

		expect(snap.byCategory.find((c) => c.category === 'blind75')?.focusMs).toBe(600_000);
		expect(snap.byCategory.find((c) => c.category === 'neetcode150')?.focusMs).toBe(600_000);
		expect(snap.byCategory.find((c) => c.category === 'dsa')?.focusMs).toBe(600_000);
		expect(snap.byCategory.find((c) => c.category === 'javascript')?.focusMs).toBe(300_000);
		expect(snap.byCategory.find((c) => c.category === 'python')?.focusMs).toBe(180_000);
	});
});
