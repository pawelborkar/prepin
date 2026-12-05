import { describe, expect, it } from 'vitest';
import {
	brierToCalibrationPoints,
	computeBrierScore,
	createCalibrationSample,
	evaluateFlowZone,
	isSuspectSpeedClick,
	summarizeCalibration
} from '$lib/gamification/calibration';
import {
	buildRepairQuests,
	createDefaultContract,
	MAX_RECOVERY_SHIELDS,
	reconcileHabitLedger
} from '$lib/gamification/commitment';
import type { NoteRecord, SrsRevlogRecord } from '$lib/db/dexie';
import { createNewSrsCard, Rating, State } from '$lib/srs/fsrs';
import { mergeLocalStorageKey } from '$lib/sync/backup';

describe('Proper Brier Calibration & 85% Flow Rule', () => {
	it('strictly rewards truthful probability reporting over misreporting', () => {
		// Suppose true recall probability is 0.70 across 20 cards (14 passes, 6 fails)
		const outcomes = [...Array(14).fill(true), ...Array(6).fill(false)];
		const meanScore = (p: number) =>
			outcomes.reduce((acc, y) => acc + (1 - computeBrierScore(p, y)), 0) / outcomes.length;

		const truthful = meanScore(0.7);
		const overconfident = meanScore(0.95);
		const underconfident = meanScore(0.35);

		expect(truthful).toBeGreaterThan(overconfident);
		expect(truthful).toBeGreaterThan(underconfident);
		expect(brierToCalibrationPoints(computeBrierScore(0.95, false))).toBeLessThan(15);
	});

	it('excludes <1.5s Good/Easy speed-clicks from valid calibration summary', () => {
		const now = Date.now();
		expect(isSuspectSpeedClick(0.9, Rating.Easy)).toBe(true);
		expect(isSuspectSpeedClick(0.9, Rating.Again)).toBe(false);
		expect(isSuspectSpeedClick(2.5, Rating.Good)).toBe(false);

		const fastCheese = createCalibrationSample({
			cardKey: 'c1',
			category: 'systems',
			predicted: 0.95,
			rating: Rating.Easy,
			elapsedSec: 0.8,
			reviewAt: now - 1000
		});
		const honest = createCalibrationSample({
			cardKey: 'c2',
			category: 'python',
			predicted: 0.7,
			rating: Rating.Good,
			elapsedSec: 4.2,
			reviewAt: now
		});

		const summary = summarizeCalibration([fastCheese, honest], now);
		expect(summary.suspectCount).toBe(1);
		expect(summary.sampleCount).toBe(1);
		expect(summary.brierScore).toBe(91);
	});

	it('detects topic overconfidence when >=3 samples exist', () => {
		const now = Date.now();
		const samples = Array.from({ length: 5 }, (_, idx) =>
			createCalibrationSample({
				cardKey: `sys-${idx}`,
				category: 'systems',
				predicted: 0.95,
				rating: idx < 2 ? Rating.Good : Rating.Again, // 40% actual vs 95% predicted
				elapsedSec: 5,
				reviewAt: now - idx * 1000
			})
		);
		const summary = summarizeCalibration(samples, now);
		expect(summary.biasLabel).toBe('Overconfident');
		expect(summary.byTopic[0].category).toBe('systems');
		expect(summary.byTopic[0].biasPct).toBe(55);
		expect(summary.byTopic[0].reliable).toBe(true);
	});

	it('classifies session pass rates into 85% flow bands', () => {
		expect(evaluateFlowZone(2, 2).zone).toBe('warming_up');
		expect(evaluateFlowZone(10, 8).zone).toBe('optimal_flow');
		expect(evaluateFlowZone(10, 10).zone).toBe('underchallenged');
		expect(evaluateFlowZone(10, 6).zone).toBe('overloaded');
	});
});

describe('Commitment Contract, Recovery Shields & Repair Quests', () => {
	function makeRevlogs(dateKey: string, count: number, cardKey = 'k1'): SrsRevlogRecord[] {
		const baseMs = new Date(`${dateKey}T10:00:00`).getTime();
		return Array.from({ length: count }, (_, i) => ({
			key: cardKey,
			rating: Rating.Good,
			state: State.Review,
			due: new Date(baseMs + 86400000).toISOString(),
			stability: 5,
			difficulty: 5,
			scheduled_days: 1,
			reviewAt: baseMs + i * 1000
		}));
	}

	it('respects weekly guilt-free rest days and consumes a shield only after exceeding rest allowance', () => {
		const contract = { ...createDefaultContract(1), dailyReviewFloor: 3, weeklyActiveDaysTarget: 5 };
		// Mon 2026-11-30 .. Sun 2026-12-06 (today = 2026-12-06)
		const revlogs = [
			...makeRevlogs('2026-11-30', 3),
			...makeRevlogs('2026-12-01', 3),
			...makeRevlogs('2026-12-02', 3),
			...makeRevlogs('2026-12-03', 3)
			// Missed Fri 12-04 (rest 1), Sat 12-05 (rest 2), Sun 12-06 is pending
		];
		const ledger1 = reconcileHabitLedger({
			contract,
			startedAtDateKey: '2026-11-30',
			activityByDate: {},
			revlogs,
			calibrationSamples: [],
			repairQuests: [],
			todayKey: '2026-12-06'
		});
		expect(ledger1.shields).toBe(1);
		expect(ledger1.recentDays.find((d) => d.dateKey === '2026-12-04')?.status).toBe('rest');
		expect(ledger1.recentDays.find((d) => d.dateKey === '2026-12-05')?.status).toBe('rest');
		expect(ledger1.effectiveStreakDays).toBe(6);

		// Now miss Thu 12-03 too (3 misses in a 5-day week -> 2 rest + 1 shielded)
		const revlogs3 = revlogs.filter((r) => new Date(r.reviewAt).getDate() !== 3);
		const ledger2 = reconcileHabitLedger({
			contract,
			startedAtDateKey: '2026-11-30',
			activityByDate: {},
			revlogs: revlogs3,
			calibrationSamples: [],
			repairQuests: [],
			todayKey: '2026-12-06'
		});
		expect(ledger2.shields).toBe(0);
		expect(ledger2.recentDays.find((d) => d.dateKey === '2026-12-05')?.status).toBe('shielded');
		expect(ledger2.effectiveStreakDays).toBe(6);

		// Running reconciliation twice is strictly deterministic & idempotent
		const ledgerRepeat = reconcileHabitLedger({
			contract,
			startedAtDateKey: '2026-11-30',
			activityByDate: {},
			revlogs: revlogs3,
			calibrationSamples: [],
			repairQuests: [],
			todayKey: '2026-12-06'
		});
		expect(ledgerRepeat.shields).toBe(ledger2.shields);
		expect(ledgerRepeat.effectiveStreakDays).toBe(ledger2.effectiveStreakDays);
	});

	it('caps Recovery Shields at MAX_RECOVERY_SHIELDS (2)', () => {
		const contract = createDefaultContract(1);
		const ledger = reconcileHabitLedger({
			contract,
			startedAtDateKey: '2026-12-06',
			activityByDate: {},
			revlogs: [],
			calibrationSamples: [],
			repairQuests: [],
			repairedQuestKeys: ['a', 'b', 'c', 'd', 'e'], // 5 * 40 = 200 progress
			todayKey: '2026-12-06'
		});
		expect(ledger.shields).toBe(MAX_RECOVERY_SHIELDS);
	});

	it('tracks Weak-Spot Repair Quests requiring an invariant note and 2 Good/Easy recalls', () => {
		const card = createNewSrsCard({
			key: 'lp-mvcc',
			page: 'interview-questions',
			category: 'database',
			title: 'PostgreSQL MVCC',
			front: 'Explain snapshot isolation',
			back: 'Readers do not block writers.'
		});
		card.card.lapses = 3;

		const note: NoteRecord = {
			key: 'item:lp-mvcc',
			scope: 'item',
			page: 'interview-questions',
			markdown: 'Each tuple stores xmin/xmax transaction IDs; vacuum cleans dead tuples.',
			tags: [],
			createdAt: 1,
			updatedAt: 1
		};

		const baseMs = Date.now() - 10_000;
		const revlogs: SrsRevlogRecord[] = [
			{
				key: 'lp-mvcc',
				rating: Rating.Again,
				state: State.Review,
				due: new Date().toISOString(),
				stability: 1,
				difficulty: 6,
				scheduled_days: 0,
				reviewAt: baseMs
			},
			{
				key: 'lp-mvcc',
				rating: Rating.Good,
				state: State.Relearning,
				due: new Date().toISOString(),
				stability: 2,
				difficulty: 6,
				scheduled_days: 1,
				reviewAt: baseMs + 2000
			}
		];

		const partial = buildRepairQuests([card], new Map([['item:lp-mvcc', note]]), revlogs);
		expect(partial).toHaveLength(1);
		expect(partial[0].hasInvariantNote).toBe(true);
		expect(partial[0].consecutivePasses).toBe(1);
		expect(partial[0].completed).toBe(false);

		revlogs.push({
			...revlogs[1],
			rating: Rating.Easy,
			reviewAt: baseMs + 5000
		});
		const done = buildRepairQuests([card], new Map([['item:lp-mvcc', note]]), revlogs);
		expect(done[0].completed).toBe(true);
		expect(done[0].consecutivePasses).toBe(2);
	});

	it('merges os_gamification_v1 deterministically without dropping calibration samples', () => {
		const local = {
			version: 1,
			startedAtDateKey: '2026-12-01',
			contract: { dailyReviewFloor: 5, updatedAt: 100 },
			calibrationSamples: [{ cardKey: 'a', reviewAt: 1000 }],
			repairedQuestKeys: ['a'],
			updatedAt: 100
		};
		const remote = {
			version: 1,
			startedAtDateKey: '2026-11-28',
			contract: { dailyReviewFloor: 8, updatedAt: 200 },
			calibrationSamples: [
				{ cardKey: 'a', reviewAt: 1000 },
				{ cardKey: 'b', reviewAt: 2000 }
			],
			repairedQuestKeys: ['b'],
			updatedAt: 200
		};
		const merged = mergeLocalStorageKey('os_gamification_v1', local, remote) as any;
		expect(merged.startedAtDateKey).toBe('2026-11-28');
		expect(merged.contract.dailyReviewFloor).toBe(8);
		expect(merged.calibrationSamples.map((s: any) => s.cardKey)).toEqual(['b', 'a']);
		expect(merged.repairedQuestKeys.sort()).toEqual(['a', 'b']);
	});
});
