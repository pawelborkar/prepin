import { describe, expect, it } from 'vitest';
import {
	computeConsistencyInsight,
	computeCoreReadinessInsight,
	computePaceForecastInsight,
	computeTodayTargetInsight,
	getExercisePlatformUrl,
	type KpiExerciseItem
} from '$lib/analytics/kpiInsights';

describe('KPI Insights & Motivational Metrics', () => {
	it('computes Today Target micro-win, goal-hit, bonus, and cold start states', () => {
		const cold = computeTodayTargetInsight({ solvedToday: 0, dailyTarget: 2, totalSolved: 0 });
		expect(cold.displayCount).toBe(0);
		expect(cold.goalHit).toBe(false);
		expect(cold.subtext).toBe('Solve 1 to kick off Day 1');

		const active = computeTodayTargetInsight({ solvedToday: 1, dailyTarget: 2, totalSolved: 8 });
		expect(active.displayCount).toBe(1);
		expect(active.remaining).toBe(1);
		expect(active.unitLabel).toBe('solved');
		expect(active.subtext).toBe('1 more to lock in today');

		const hit = computeTodayTargetInsight({ solvedToday: 2, dailyTarget: 2, totalSolved: 10 });
		expect(hit.goalHit).toBe(true);
		expect(hit.bonus).toBe(0);
		expect(hit.unitLabel).toBe('goal hit');
		expect(hit.subtext).toBe('Daily streak secured for today');

		const bonus = computeTodayTargetInsight({ solvedToday: 4, dailyTarget: 2, totalSolved: 12 });
		expect(bonus.displayCount).toBe(2);
		expect(bonus.bonus).toBe(2);
		expect(bonus.subtext).toBe('Momentum unlocked · 4 done today');
	});

	it('protects habit consistency without red 0-day streak shaming on cold start and broken streaks', () => {
		// Wed Dec 16, 2026
		const now = new Date(2026, 11, 16, 12, 0, 0);

		const cold = computeConsistencyInsight({
			activity: {},
			totalSolved: 0,
			weeklyGoalDays: 5,
			todayGoalHit: false,
			now
		});
		expect(cold.mode).toBe('cold_start');
		expect(cold.heroPrimary).toBe('Day 1');
		expect(cold.heroUnit).toBe('ready to start');
		expect(cold.weekDays).toEqual([
			'missed',
			'missed',
			'today_pending',
			'future',
			'future',
			'future',
			'future'
		]);

		// Prior activity on Mon Dec 14 only -> Tue Dec 15 missed -> streak paused today (Dec 16)
		const paused = computeConsistencyInsight({
			activity: { '2026-12-14': ['lc:two-sum'] },
			totalSolved: 1,
			weeklyGoalDays: 5,
			todayGoalHit: false,
			now
		});
		expect(paused.mode).toBe('paused');
		expect(paused.heroPrimary).toBe('1 / 5');
		expect(paused.heroUnit).toBe('days this week');
		expect(paused.subtext).toBe('Streak paused · Start a new run today');
		expect(paused.rightBadge).toBe('No pressure');

		// Active 3-day streak (Dec 14, 15, 16)
		const active = computeConsistencyInsight({
			activity: {
				'2026-12-14': ['lc:two-sum'],
				'2026-12-15': ['lc:valid-anagram'],
				'2026-12-16': ['lc:contains-duplicate']
			},
			totalSolved: 3,
			weeklyGoalDays: 5,
			todayGoalHit: true,
			now
		});
		expect(active.mode).toBe('active');
		expect(active.streakDays).toBe(3);
		expect(active.heroPrimary).toBe('3-day');
		expect(active.rightBadge).toBe('+3 vs last wk');
	});

	it('computes Core Readiness percentages and stacked difficulty bars', () => {
		const items: KpiExerciseItem[] = [
			{ id: '1', slug: 'two-sum', title: 'Two Sum', difficulty: 'Easy', priority: 'P0', stars: 5 },
			{ id: '2', slug: '3sum', title: '3Sum', difficulty: 'Medium', priority: 'P0', stars: 4 },
			{ id: '3', slug: 'trap', title: 'Trap', difficulty: 'Hard', priority: 'P0', stars: 4 },
			{ id: '4', slug: 'niche', title: 'Niche', difficulty: 'Medium', priority: 'P2', stars: 2 }
		];
		const checked = new Set(['1', '4']);
		const core = computeCoreReadinessInsight({
			items,
			isChecked: (i) => checked.has(i.id),
			isDsa: true,
			scope: 'core'
		});
		expect(core.essentialsTotal).toBe(3);
		expect(core.essentialsSolved).toBe(1);
		expect(core.totalSolved).toBe(2);
		expect(core.pct).toBe(33);
		expect(core.easySolved).toBe(1);
		expect(core.medSolved).toBe(1);
		expect(core.hardSolved).toBe(0);

		const all = computeCoreReadinessInsight({
			items,
			isChecked: (i) => checked.has(i.id),
			isDsa: true,
			scope: 'all'
		});
		expect(all.pct).toBe(50);
	});

	it('anchors cold-start forecast to dailyTarget and computes interview countdown pace', () => {
		const now = new Date(2026, 11, 16, 12, 0, 0);

		const cold = computePaceForecastInsight({
			activity: {},
			dailyTarget: 2,
			essentialsSolved: 0,
			essentialsTotal: 80,
			interviewDate: '',
			now
		});
		expect(cold.isColdStart).toBe(true);
		expect(cold.effectivePace).toBe(2);
		expect(cold.daysToFinishEssentials).toBe(40);
		expect(cold.badgeText).toBe('At 2/d goal');
		expect(cold.subtext).toBe('~40 days at your 2/day goal');

		const countdownBehind = computePaceForecastInsight({
			activity: {
				'2026-12-12': ['a'],
				'2026-12-13': ['b'],
				'2026-12-14': ['c'],
				'2026-12-15': ['d']
			},
			dailyTarget: 2,
			essentialsSolved: 20,
			essentialsTotal: 80,
			interviewDate: '2026-12-31',
			now
		});
		expect(countdownBehind.hasInterviewDate).toBe(true);
		expect(countdownBehind.daysLeft).toBe(15);
		expect(countdownBehind.neededPace).toBe(4);
		expect(countdownBehind.onTrack).toBe(false);
		expect(countdownBehind.recommendedDailyGoal).toBe(4);
	});

	it('builds dynamic LeetCode and NeetCode URLs cleanly', () => {
		expect(
			getExercisePlatformUrl({ slug: 'valid-anagram' }, 'leetcode')
		).toBe('https://leetcode.com/problems/valid-anagram/');
		expect(
			getExercisePlatformUrl({ slug: 'valid-anagram' }, 'neetcode')
		).toBe('https://neetcode.io/problems/is-anagram');
		expect(
			getExercisePlatformUrl({ slug: 'spiral-matrix' }, 'neetcode')
		).toBe('https://neetcode.io/problems/spiral-matrix');
	});
});
