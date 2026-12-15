import type { LinkPlatform } from '$lib/stores/appearance.svelte';

export type WeekDayState = 'done' | 'today_done' | 'today_pending' | 'missed' | 'future';

export interface KpiExerciseItem {
	id: string;
	slug?: string;
	title: string;
	difficulty: 'Easy' | 'Medium' | 'Hard';
	priority: 'P0' | 'P1' | 'P2';
	stars?: number;
	ref?: string;
}

export interface TodayTargetInsight {
	solvedToday: number;
	dailyTarget: number;
	displayCount: number;
	goalHit: boolean;
	bonus: number;
	remaining: number;
	unitLabel: 'solved' | 'goal hit';
	subtext: string;
}

export interface ConsistencyInsight {
	mode: 'cold_start' | 'paused' | 'active';
	streakDays: number;
	bestStreak: number;
	activeThisWeek: number;
	weeklyGoalDays: number;
	weeklyDelta: number;
	weekDays: WeekDayState[];
	heroPrimary: string;
	heroUnit: string;
	subtext: string;
	rightBadge: string;
	rightTone: 'emerald' | 'amber' | 'blue' | 'slate';
	flameActive: boolean;
}

export interface CoreReadinessInsight {
	essentialsSolved: number;
	essentialsTotal: number;
	totalSolved: number;
	totalExercises: number;
	pct: number;
	easySolved: number;
	easyTotal: number;
	medSolved: number;
	medTotal: number;
	hardSolved: number;
	hardTotal: number;
	easyBarPct: number;
	medBarPct: number;
	hardBarPct: number;
}

export interface PaceForecastInsight {
	activeDaysLogged: number;
	isColdStart: boolean;
	effectivePace: number;
	essentialsRemaining: number;
	daysToFinishEssentials: number;
	projectedDateShort: string;
	hasInterviewDate: boolean;
	daysLeft: number | null;
	targetDateShort: string | null;
	neededPace: number | null;
	onTrack: boolean;
	recommendedDailyGoal: number;
	fasterPace: number;
	daysSaved: number;
	fillPct: number;
	badgeText: string;
	subtext: string;
}

export const NEETCODE_SLUG_MAP: Record<string, string> = {
	'two-sum': 'two-integer-sum',
	'valid-anagram': 'is-anagram',
	'contains-duplicate': 'duplicate-integer',
	'group-anagrams': 'anagram-groups',
	'top-k-frequent-elements': 'top-k-elements-in-list',
	'product-of-array-except-self': 'products-of-array-discluding-self',
	'longest-consecutive-sequence': 'longest-consecutive-sequence',
	'valid-palindrome': 'is-palindrome',
	'two-sum-ii-input-array-is-sorted': 'two-integer-sum-ii',
	'3sum': 'three-integer-sum',
	'container-with-most-water': 'max-water-container',
	'best-time-to-buy-and-sell-stock': 'buy-and-sell-crypto',
	'longest-substring-without-repeating-characters': 'longest-substring-without-duplicates',
	'longest-repeating-character-replacement': 'longest-repeating-substring-with-replacement',
	'minimum-window-substring': 'minimum-window-with-characters',
	'valid-parentheses': 'validate-parentheses',
	'min-stack': 'minimum-stack',
	'evaluate-reverse-polish-notation': 'evaluate-reverse-polish-notation',
	'daily-temperatures': 'daily-temperatures',
	'largest-rectangle-in-histogram': 'largest-rectangle-in-histogram',
	'binary-search': 'binary-search',
	'search-in-rotated-sorted-array': 'find-target-in-rotated-sorted-array',
	'find-minimum-in-rotated-sorted-array': 'find-minimum-in-rotated-sorted-array',
	'reverse-linked-list': 'reverse-a-linked-list',
	'merge-two-sorted-lists': 'merge-two-sorted-linked-lists',
	'linked-list-cycle': 'linked-list-cycle-detection',
	'reorder-list': 'reorder-linked-list',
	'remove-nth-node-from-end-of-list': 'remove-node-from-end-of-linked-list',
	'invert-binary-tree': 'invert-a-binary-tree',
	'maximum-depth-of-binary-tree': 'depth-of-binary-tree',
	'same-tree': 'same-binary-tree',
	'subtree-of-another-tree': 'subtree-of-a-binary-tree',
	'lowest-common-ancestor-of-a-binary-search-tree': 'lowest-common-ancestor-in-binary-search-tree',
	'binary-tree-level-order-traversal': 'level-order-traversal-of-binary-tree',
	'validate-binary-search-tree': 'valid-binary-search-tree',
	'kth-smallest-element-in-a-bst': 'kth-smallest-integer-in-bst',
	'construct-binary-tree-from-preorder-and-inorder-traversal': 'binary-tree-from-preorder-and-inorder-traversal',
	'binary-tree-maximum-path-sum': 'binary-tree-max-path-sum',
	'serialize-and-deserialize-binary-tree': 'serialize-and-deserialize-binary-tree',
	'implement-trie-prefix-tree': 'implement-prefix-tree',
	'design-add-and-search-words-data-structure': 'design-word-search-data-structure',
	'word-search-ii': 'search-for-word-ii',
	'find-median-from-data-stream': 'find-median-in-a-data-stream',
	'combination-sum': 'combination-target-sum',
	'word-search': 'search-for-word',
	'number-of-islands': 'count-number-of-islands',
	'clone-graph': 'clone-graph',
	'pacific-atlantic-water-flow': 'pacific-atlantic-water-flow',
	'course-schedule': 'course-schedule',
	'number-of-connected-components-in-an-undirected-graph': 'count-connected-components',
	'graph-valid-tree': 'valid-tree',
	'alien-dictionary': 'foreign-dictionary',
	'climbing-stairs': 'climbing-stairs',
	'house-robber': 'house-robber',
	'house-robber-ii': 'house-robber-ii',
	'longest-palindromic-substring': 'longest-palindromic-substring',
	'palindromic-substrings': 'palindromic-substrings',
	'decode-ways': 'decode-ways',
	'coin-change': 'coin-change',
	'maximum-product-subarray': 'maximum-product-subarray',
	'word-break': 'word-break',
	'longest-increasing-subsequence': 'longest-increasing-subsequence',
	'unique-paths': 'unique-paths',
	'longest-common-subsequence': 'longest-common-subsequence',
	'maximum-subarray': 'maximum-subarray',
	'jump-game': 'jump-game',
	'insert-interval': 'insert-new-interval',
	'merge-intervals': 'merge-intervals',
	'non-overlapping-intervals': 'non-overlapping-intervals',
	'meeting-rooms': 'meeting-schedule',
	'meeting-rooms-ii': 'meeting-schedule-ii',
	'rotate-image': 'rotate-matrix',
	'spiral-matrix': 'spiral-matrix',
	'set-matrix-zeroes': 'set-zeroes-in-matrix',
	'number-of-1-bits': 'number-of-one-bits',
	'counting-bits': 'counting-bits',
	'reverse-bits': 'reverse-bits',
	'missing-number': 'missing-number',
	'sum-of-two-integers': 'sum-of-two-integers'
};

export function getExercisePlatformUrl(
	item: { slug?: string; ref?: string },
	platform: LinkPlatform
): string | null {
	if (item.slug) {
		if (platform === 'neetcode') {
			const ncSlug = NEETCODE_SLUG_MAP[item.slug] ?? item.slug;
			return `https://neetcode.io/problems/${encodeURIComponent(ncSlug)}`;
		}
		return `https://leetcode.com/problems/${encodeURIComponent(item.slug)}/`;
	}
	return item.ref ?? null;
}

function toDateKey(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

function parseDateKey(key: string): Date {
	const [y, m, d] = key.split('-').map(Number);
	return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(base: Date, delta: number): Date {
	return new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
}

export function formatShortMonthDay(d: Date): string {
	return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function isEssentialItem(item: Pick<KpiExerciseItem, 'stars' | 'priority' | 'slug'>, isDsa: boolean): boolean {
	if (isDsa) return (item.stars ?? 0) >= 4;
	return item.priority === 'P0' || (item.stars ?? 0) >= 4;
}

export function computeTodayTargetInsight(params: {
	solvedToday: number;
	dailyTarget: number;
	totalSolved: number;
}): TodayTargetInsight {
	const dailyTarget = Math.max(1, Math.round(params.dailyTarget || 1));
	const solvedToday = Math.max(0, Math.round(params.solvedToday || 0));
	const goalHit = solvedToday >= dailyTarget;
	const bonus = Math.max(0, solvedToday - dailyTarget);
	const remaining = Math.max(0, dailyTarget - solvedToday);

	let subtext: string;
	if (goalHit) {
		subtext =
			bonus > 0
				? `Momentum unlocked · ${solvedToday} done today`
				: 'Daily streak secured for today';
	} else if (solvedToday === 0 && params.totalSolved === 0) {
		subtext = 'Solve 1 to kick off Day 1';
	} else {
		subtext = `${remaining} more to lock in today`;
	}

	return {
		solvedToday,
		dailyTarget,
		displayCount: Math.min(solvedToday, dailyTarget),
		goalHit,
		bonus,
		remaining,
		unitLabel: goalHit ? 'goal hit' : 'solved',
		subtext
	};
}

export function computeConsistencyInsight(params: {
	activity: Record<string, string[]>;
	totalSolved: number;
	weeklyGoalDays?: number;
	todayGoalHit: boolean;
	now?: Date;
}): ConsistencyInsight {
	const now = params.now ?? new Date();
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const todayKey = toDateKey(today);
	const weeklyGoalDays = Math.max(1, Math.min(7, params.weeklyGoalDays ?? 5));

	const activeDates = new Set<string>();
	for (const [dk, keys] of Object.entries(params.activity ?? {})) {
		if (/^\d{4}-\d{2}-\d{2}$/.test(dk) && Array.isArray(keys) && keys.length > 0) {
			activeDates.add(dk);
		}
	}

	// Current streak (includes today if active; preserves yesterday's streak while today is pending)
	const yesterday = addDays(today, -1);
	let cursor: Date | null = activeDates.has(todayKey)
		? today
		: activeDates.has(toDateKey(yesterday))
			? yesterday
			: null;
	let streakDays = 0;
	while (cursor && activeDates.has(toDateKey(cursor))) {
		streakDays += 1;
		cursor = addDays(cursor, -1);
	}

	// Longest streak across history
	let bestStreak = 0;
	if (activeDates.size > 0) {
		const sorted = [...activeDates].sort();
		let run = 0;
		let prevMs: number | null = null;
		for (const k of sorted) {
			const ms = parseDateKey(k).getTime();
			if (prevMs !== null && Math.round((ms - prevMs) / 86_400_000) === 1) {
				run += 1;
			} else {
				run = 1;
			}
			if (run > bestStreak) bestStreak = run;
			prevMs = ms;
		}
	}
	bestStreak = Math.max(bestStreak, streakDays);

	// Monday-Sunday strip for the current week
	const jsDay = today.getDay(); // 0=Sun..6=Sat
	const monOffset = jsDay === 0 ? -6 : 1 - jsDay;
	const monday = addDays(today, monOffset);
	const prevMonday = addDays(monday, -7);

	const weekDays: WeekDayState[] = [];
	let activeThisWeek = 0;
	let activeLastWeek = 0;

	for (let i = 0; i < 7; i++) {
		const d = addDays(monday, i);
		const dk = toDateKey(d);
		const prevDk = toDateKey(addDays(prevMonday, i));
		if (activeDates.has(prevDk)) activeLastWeek += 1;

		if (dk === todayKey) {
			if (activeDates.has(dk)) {
				weekDays.push('today_done');
				activeThisWeek += 1;
			} else {
				weekDays.push('today_pending');
			}
		} else if (d < today) {
			if (activeDates.has(dk)) {
				weekDays.push('done');
				activeThisWeek += 1;
			} else {
				weekDays.push('missed');
			}
		} else {
			weekDays.push('future');
		}
	}

	const weeklyDelta = activeThisWeek - activeLastWeek;

	// Cold start: zero history and zero solves
	if (activeDates.size === 0 && params.totalSolved === 0) {
		return {
			mode: 'cold_start',
			streakDays: 0,
			bestStreak: 0,
			activeThisWeek: 0,
			weeklyGoalDays,
			weeklyDelta: 0,
			weekDays,
			heroPrimary: 'Day 1',
			heroUnit: 'ready to start',
			subtext: `0/${weeklyGoalDays} days this week`,
			rightBadge: `Target: ${weeklyGoalDays}d/wk`,
			rightTone: 'slate',
			flameActive: false
		};
	}

	// Broken / paused streak: pivot cleanly to weekly consistency, NEVER show red 0-day streak
	if (streakDays === 0) {
		return {
			mode: 'paused',
			streakDays: 0,
			bestStreak,
			activeThisWeek,
			weeklyGoalDays,
			weeklyDelta,
			weekDays,
			heroPrimary: `${activeThisWeek} / ${weeklyGoalDays}`,
			heroUnit: 'days this week',
			subtext: 'Streak paused · Start a new run today',
			rightBadge: 'No pressure',
			rightTone: 'blue',
			flameActive: false
		};
	}

	let rightBadge = 'Steady pace';
	let rightTone: ConsistencyInsight['rightTone'] = 'slate';
	if (weeklyDelta > 0) {
		rightBadge = `+${weeklyDelta} vs last wk`;
		rightTone = 'emerald';
	} else if (params.todayGoalHit) {
		rightBadge = 'On fire';
		rightTone = 'amber';
	}

	return {
		mode: 'active',
		streakDays,
		bestStreak,
		activeThisWeek,
		weeklyGoalDays,
		weeklyDelta,
		weekDays,
		heroPrimary: `${streakDays}-day`,
		heroUnit: 'streak',
		subtext: `${activeThisWeek}/${weeklyGoalDays} days this week`,
		rightBadge,
		rightTone,
		flameActive: true
	};
}

export function computeCoreReadinessInsight(params: {
	items: KpiExerciseItem[];
	isChecked: (item: KpiExerciseItem) => boolean;
	isDsa: boolean;
	scope: 'core' | 'all';
}): CoreReadinessInsight {
	let essentialsTotal = 0;
	let essentialsSolved = 0;
	let totalSolved = 0;
	let easyTotal = 0;
	let easySolved = 0;
	let medTotal = 0;
	let medSolved = 0;
	let hardTotal = 0;
	let hardSolved = 0;

	for (const item of params.items) {
		const done = params.isChecked(item);
		if (done) totalSolved += 1;

		if (isEssentialItem(item, params.isDsa)) {
			essentialsTotal += 1;
			if (done) essentialsSolved += 1;
		}

		if (item.difficulty === 'Easy') {
			easyTotal += 1;
			if (done) easySolved += 1;
		} else if (item.difficulty === 'Medium') {
			medTotal += 1;
			if (done) medSolved += 1;
		} else {
			hardTotal += 1;
			if (done) hardSolved += 1;
		}
	}

	const totalExercises = params.items.length;
	const isCore = params.scope === 'core';
	const denom = isCore ? Math.max(1, essentialsTotal) : Math.max(1, totalExercises);
	const numer = isCore ? essentialsSolved : totalSolved;
	const pct = Math.round((numer / denom) * 100);

	// When scoped to core, also keep stacked bar proportional to solved counts against denom
	const easyBarPct = Math.min(100, (easySolved / denom) * 100);
	const medBarPct = Math.min(100 - easyBarPct, (medSolved / denom) * 100);
	const hardBarPct = Math.min(100 - easyBarPct - medBarPct, (hardSolved / denom) * 100);

	return {
		essentialsSolved,
		essentialsTotal,
		totalSolved,
		totalExercises,
		pct,
		easySolved,
		easyTotal,
		medSolved,
		medTotal,
		hardSolved,
		hardTotal,
		easyBarPct,
		medBarPct,
		hardBarPct
	};
}

export function computePaceForecastInsight(params: {
	activity: Record<string, string[]>;
	dailyTarget: number;
	essentialsSolved: number;
	essentialsTotal: number;
	interviewDate: string;
	now?: Date;
}): PaceForecastInsight {
	const now = params.now ?? new Date();
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const dailyTarget = Math.max(1, Math.round(params.dailyTarget || 2));
	const essentialsRemaining = Math.max(0, params.essentialsTotal - params.essentialsSolved);

	// Compute active days and trailing 14-day / overall active pace
	let activeDaysLogged = 0;
	let recentSolves = 0;
	let totalLoggedSolves = 0;
	const cutoff = addDays(today, -13);
	const cutoffKey = toDateKey(cutoff);

	for (const [dk, keys] of Object.entries(params.activity ?? {})) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !Array.isArray(keys) || keys.length === 0) continue;
		activeDaysLogged += 1;
		totalLoggedSolves += keys.length;
		if (dk >= cutoffKey) {
			recentSolves += keys.length;
		}
	}

	const rawPace =
		activeDaysLogged >= 3
			? +(Math.max(0.5, (recentSolves > 0 ? recentSolves : totalLoggedSolves) / Math.max(3, Math.min(14, activeDaysLogged)))).toFixed(1)
			: 0;

	const isColdStart = activeDaysLogged < 3 || rawPace <= 0;
	const effectivePace = isColdStart ? dailyTarget : rawPace;
	const daysToFinishEssentials =
		essentialsRemaining === 0 ? 0 : Math.max(1, Math.ceil(essentialsRemaining / effectivePace));
	const projectedDate = addDays(today, daysToFinishEssentials);
	const projectedDateShort = essentialsRemaining === 0 ? 'Complete!' : formatShortMonthDay(projectedDate);

	const fasterPace = +(effectivePace + 0.5).toFixed(1);
	const fasterDays = essentialsRemaining === 0 ? 0 : Math.ceil(essentialsRemaining / fasterPace);
	const daysSaved = Math.max(1, daysToFinishEssentials - fasterDays);

	const hasInterviewDate = Boolean(params.interviewDate && /^\d{4}-\d{2}-\d{2}$/.test(params.interviewDate));
	if (hasInterviewDate) {
		const targetDate = parseDateKey(params.interviewDate);
		const diffDays = Math.ceil((targetDate.getTime() - today.getTime()) / 86_400_000);
		const daysLeft = Math.max(1, diffDays);
		const neededPace = +(essentialsRemaining / daysLeft).toFixed(1);
		const onTrack = essentialsRemaining === 0 || effectivePace >= neededPace;
		const recommendedDailyGoal = Math.min(5, Math.max(1, Math.ceil(neededPace)));
		const fillPct =
			essentialsRemaining === 0
				? 100
				: Math.min(100, Math.max(10, Math.round((effectivePace / Math.max(0.1, neededPace)) * 100)));

		return {
			activeDaysLogged,
			isColdStart,
			effectivePace,
			essentialsRemaining,
			daysToFinishEssentials,
			projectedDateShort,
			hasInterviewDate: true,
			daysLeft,
			targetDateShort: formatShortMonthDay(targetDate),
			neededPace,
			onTrack,
			recommendedDailyGoal,
			fasterPace,
			daysSaved,
			fillPct,
			badgeText: onTrack ? 'On track' : `Need ${neededPace}/d`,
			subtext:
				essentialsRemaining === 0
					? 'All essentials completed ahead of target'
					: onTrack
						? `Pace (${effectivePace}/d) beats ${neededPace}/d needed`
						: `Raise goal to ${recommendedDailyGoal}/day to finish on time`
		};
	}

	const fillPct =
		params.essentialsTotal > 0
			? Math.min(100, Math.max(14, Math.round((params.essentialsSolved / params.essentialsTotal) * 100) + 18))
			: 100;

	const badgeText = isColdStart ? `At ${dailyTarget}/d goal` : `${effectivePace}/day`;
	const subtext =
		essentialsRemaining === 0
			? 'All core essentials complete'
			: isColdStart
				? `~${daysToFinishEssentials} days at your ${dailyTarget}/day goal`
				: `Do ${fasterPace}/day to finish ${daysSaved}d sooner`;

	return {
		activeDaysLogged,
		isColdStart,
		effectivePace,
		essentialsRemaining,
		daysToFinishEssentials,
		projectedDateShort,
		hasInterviewDate: false,
		daysLeft: null,
		targetDateShort: null,
		neededPace: null,
		onTrack: true,
		recommendedDailyGoal: dailyTarget,
		fasterPace,
		daysSaved,
		fillPct,
		badgeText,
		subtext
	};
}
