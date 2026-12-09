import { describe, expect, it } from 'vitest';
import type { FocusSessionRecord, NoteRecord, SrsRevlogRecord } from '$lib/db/dexie';
import { createCalibrationSample, summarizeCalibration } from '$lib/gamification/calibration';
import { createDefaultContract, reconcileHabitLedger } from '$lib/gamification/commitment';
import {
	COMPANION_ORDER,
	COMPANIONS,
	resolveSpecialistForRoute,
	TROPHY_CATALOG
} from '$lib/gamification/viceCatalog';
import {
	computeBondStatus,
	computeViceSnapshot,
	createDefaultViceState,
	HEIST_PAYOUT_CASH,
	HEIST_PAYOUT_RP
} from '$lib/gamification/viceEngine';
import { Rating, State } from '$lib/srs/fsrs';
import { mergeLocalStorageKey } from '$lib/sync/backup';

function makeRevlog(dateKey: string, offsetMs: number, rating: Rating = Rating.Good, key = 'q1'): SrsRevlogRecord {
	const reviewAt = new Date(`${dateKey}T11:00:00`).getTime() + offsetMs;
	return {
		key,
		rating,
		state: State.Review,
		due: new Date(reviewAt + 86_400_000).toISOString(),
		stability: 4,
		difficulty: 5,
		scheduled_days: 1,
		reviewAt
	};
}

function makeFocusSession(dateKey: string, minutes: number, sessionId = 'fs-1'): FocusSessionRecord {
	const completedAt = new Date(`${dateKey}T14:00:00`).getTime();
	return {
		sessionId,
		source: 'prepin-local',
		mode: 'focus',
		durationMs: minutes * 60_000,
		startedAt: completedAt - minutes * 60_000,
		completedAt,
		completed: true,
		distractions: 0,
		qualityScore: 95,
		trackGroup: 'dsa',
		topicId: 'dsa',
		topicLabel: 'DSA',
		taskId: 'task-1',
		taskKind: 'solve',
		taskLabel: 'Two Sum',
		updatedAt: completedAt
	};
}

describe('Vice City Gamification Engine', () => {
	it('defines all 8 regional companions with audio motifs, duo banter, and route specialists', () => {
		expect(COMPANION_ORDER).toHaveLength(8);
		for (const id of COMPANION_ORDER) {
			expect(COMPANIONS[id].sprites.idle).toContain(`/assets/companions/${id}/idle.webp`);
			expect(COMPANIONS[id].dialogue.greeting.length).toBeGreaterThan(0);
			expect(COMPANIONS[id].audioNotes).toHaveLength(3);
			expect(COMPANIONS[id].duoReplies.length).toBeGreaterThan(0);
			expect(COMPANIONS[id].tagInLine.length).toBeGreaterThan(0);
		}
		expect(resolveSpecialistForRoute('/dsa')).toBe('indian');
		expect(resolveSpecialistForRoute('/system-design')).toBe('european');
		expect(resolveSpecialistForRoute('/notes')).toBe('japanese');
		expect(resolveSpecialistForRoute('/dashboard')).toBe('arabic');
		expect(resolveSpecialistForRoute('/react')).toBe('american');
		expect(TROPHY_CATALOG.length).toBeGreaterThanOrEqual(24);
	});

	it('excludes <1.5s suspect speed-clicks from Cash, Respect, Heat, and Daily Contracts', () => {
		const todayKey = '2026-12-07';
		const contract = { ...createDefaultContract(1), dailyReviewFloor: 3, dailySolveFloor: 0 };
		const fastLogs = [0, 1, 2].map((i) => makeRevlog(todayKey, i * 1000, Rating.Easy, `fast-${i}`));
		const fastSamples = fastLogs.map((l) =>
			createCalibrationSample({
				cardKey: l.key,
				category: 'dsa',
				predicted: 0.95,
				rating: Rating.Easy,
				elapsedSec: 0.7,
				reviewAt: l.reviewAt
			})
		);

		const ledger = reconcileHabitLedger({
			contract,
			startedAtDateKey: todayKey,
			activityByDate: {},
			revlogs: fastLogs,
			calibrationSamples: fastSamples,
			repairQuests: [],
			todayKey
		});

		const snap = computeViceSnapshot({
			ledger,
			contract,
			calibration: summarizeCalibration(fastSamples),
			calibrationSamples: fastSamples,
			repairQuests: [],
			revlogs: fastLogs,
			activityByDate: {},
			checks: {},
			notes: [],
			focusSessions: [],
			persisted: createDefaultViceState(1),
			todayKey
		});

		expect(snap.verifiedStats.suspectClicks).toBe(3);
		expect(snap.verifiedStats.validReviews).toBe(0);
		expect(snap.cash).toBe(0);
		expect(snap.respect).toBe(0);
		expect(snap.heatStars).toBe(0);
		expect(snap.dailyContracts[0].completed).toBe(false);
	});

	it('awards ★4 Flow Zone Heat, Daily Contracts, and Focus payouts for verified effort', () => {
		const todayKey = '2026-12-07';
		const contract = { ...createDefaultContract(1), dailyReviewFloor: 5, dailySolveFloor: 1 };

		// 5 verified reviews: 4 Good + 1 Again => 80% pass rate (inside 75%-88% Flow Zone)
		const revlogs = [0, 1, 2, 3, 4].map((i) =>
			makeRevlog(todayKey, i * 10_000, i === 4 ? Rating.Again : Rating.Good, `c-${i}`)
		);
		const samples = revlogs.map((l, i) =>
			createCalibrationSample({
				cardKey: l.key,
				category: 'systems',
				predicted: i === 4 ? 0.35 : 0.7,
				rating: l.rating,
				elapsedSec: 5.2,
				reviewAt: l.reviewAt
			})
		);
		const focusSessions = [makeFocusSession(todayKey, 20)];
		const activityByDate = { [todayKey]: ['dsa:two-sum'] };
		const checks = { 'dsa:two-sum': true };
		const notes: NoteRecord[] = [
			{
				key: 'item:dsa:two-sum',
				scope: 'item',
				page: 'dsa',
				title: 'Two Sum',
				markdown: 'Store seen complement values in a hash map for O(n) single pass.',
				tags: ['hashing'],
				createdAt: revlogs[0].reviewAt,
				updatedAt: revlogs[0].reviewAt
			}
		];

		const ledger = reconcileHabitLedger({
			contract,
			startedAtDateKey: todayKey,
			activityByDate,
			revlogs,
			calibrationSamples: samples,
			repairQuests: [],
			todayKey
		});

		const snap = computeViceSnapshot({
			ledger,
			contract,
			calibration: summarizeCalibration(samples, revlogs[0].reviewAt),
			calibrationSamples: samples,
			repairQuests: [],
			revlogs,
			activityByDate,
			checks,
			notes,
			focusSessions,
			persisted: createDefaultViceState(1),
			todayKey
		});

		expect(snap.verifiedStats.todayValidReviews).toBe(5);
		expect(snap.verifiedStats.todayPassRatePct).toBe(80);
		// Daily MVP + 20m focus + 80% flow + 5 valid calibrated => ★5 Vice Legend
		expect(snap.heatStars).toBe(5);
		expect(snap.dailyContracts.every((c) => c.completed)).toBe(true);
		expect(snap.cash).toBeGreaterThan(500);
		expect(snap.respect).toBeGreaterThan(150);
	});

	it('unlocks all 5 Weekly Heist stages and grants Heist Finale payout across an ISO week', () => {
		const weekDays = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
		const contract = { ...createDefaultContract(1), dailyReviewFloor: 3, dailySolveFloor: 0, weeklyActiveDaysTarget: 5 };
		const revlogs = weekDays.flatMap((dk, di) =>
			[0, 1, 2].map((i) => makeRevlog(dk, (di * 10 + i) * 5000, Rating.Good, `w-${di}-${i}`))
		);
		const activityByDate = {
			'2026-11-30': ['dsa:a'],
			'2026-12-01': ['dsa:b']
		};
		const checks = { 'dsa:a': true, 'dsa:b': true };
		const notes: NoteRecord[] = [
			{
				key: 'item:dsa:a',
				scope: 'item',
				page: 'dsa',
				title: 'A',
				markdown: 'Invariant: window expands right and shrinks left while invalid.',
				tags: [],
				createdAt: revlogs[0].reviewAt,
				updatedAt: revlogs[0].reviewAt
			}
		];

		const todayKey = '2026-12-04';
		const ledger = reconcileHabitLedger({
			contract,
			startedAtDateKey: '2026-11-30',
			activityByDate,
			revlogs,
			calibrationSamples: [],
			repairQuests: [],
			todayKey
		});

		const snap = computeViceSnapshot({
			ledger,
			contract,
			calibration: summarizeCalibration([]),
			calibrationSamples: [],
			repairQuests: [],
			revlogs,
			activityByDate,
			checks,
			notes,
			focusSessions: [makeFocusSession(todayKey, 25)],
			persisted: createDefaultViceState(1),
			todayKey
		});

		expect(snap.weeklyHeist.completedStages).toBe(5);
		expect(snap.weeklyHeist.finaleUnlocked).toBe(true);
		expect(snap.weeklyHeist.cutPct).toBe(100);
		expect(snap.cash).toBeGreaterThanOrEqual(HEIST_PAYOUT_CASH);
		expect(snap.respect).toBeGreaterThanOrEqual(HEIST_PAYOUT_RP);
		expect(snap.trophies.find((t) => t.id === 'heist-1')?.unlocked).toBe(true);
	});

	it('levels companion bonds deterministically and merges os_vice_v1 without losing trophies or bond XP', () => {
		expect(computeBondStatus('latina', 0).level).toBe(1);
		expect(computeBondStatus('latina', 320).level).toBe(3);
		expect(computeBondStatus('latina', 5000).level).toBe(10);

		const local = {
			...createDefaultViceState(100),
			hudEnabled: true,
			companionEnabled: false,
			activeCompanionId: 'indian',
			companionBondXp: { latina: 120, indian: 300 },
			unlockedTrophyIds: ['opener-spark'],
			claimedHeistWeeks: ['2026-W48']
		};
		const remote = {
			...createDefaultViceState(200),
			hudEnabled: false,
			companionEnabled: true,
			activeCompanionId: 'japanese',
			companionBondXp: { latina: 240, japanese: 90 },
			unlockedTrophyIds: ['streak-3'],
			claimedHeistWeeks: ['2026-W49']
		};

		const merged = mergeLocalStorageKey('os_vice_v1', local, remote) as any;
		expect(merged.updatedAt).toBe(200);
		expect(merged.activeCompanionId).toBe('japanese');
		expect(merged.companionEnabled).toBe(true);
		expect(merged.companionBondXp.latina).toBe(240);
		expect(merged.companionBondXp.indian).toBe(300);
		expect(merged.companionBondXp.japanese).toBe(90);
		expect(merged.unlockedTrophyIds).toEqual(expect.arrayContaining(['opener-spark', 'streak-3']));
		expect(merged.claimedHeistWeeks).toEqual(expect.arrayContaining(['2026-W48', '2026-W49']));
	});
});
