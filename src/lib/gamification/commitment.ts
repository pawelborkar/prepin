import { Rating } from 'ts-fsrs';
import type { NoteRecord, SrsCardRecord, SrsRevlogRecord } from '$lib/db/dexie';
import { isCardLeech } from '$lib/srs/fsrs';
import { brierToCalibrationPoints } from './calibration';
import type {
	CalibrationSample,
	CommitmentContract,
	HabitDayRecord,
	HabitLedger,
	RepairQuest,
	ShieldEvent
} from './types';

export const MAX_RECOVERY_SHIELDS = 2;
export const SHIELD_PROGRESS_THRESHOLD = 100;
const INITIAL_ENDOWMENT_SHIELDS = 1;
const MIN_INVARIANT_NOTE_CHARS = 20;
const REQUIRED_REPAIR_PASSES = 2;

export function createDefaultContract(now = Date.now()): CommitmentContract {
	return {
		dailyReviewFloor: 5,
		dailySolveFloor: 1,
		weeklyActiveDaysTarget: 5,
		strictCalibrationMode: false,
		implementationIntention: {
			cue: '',
			place: ''
		},
		updatedAt: now
	};
}

export function toLocalDateKey(d = new Date()): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
	const [y, m, d] = dateKey.split('-').map(Number);
	return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
	const dt = parseLocalDateKey(dateKey);
	dt.setDate(dt.getDate() + deltaDays);
	return toLocalDateKey(dt);
}

export function getIsoWeekKey(dateKey: string): string {
	const dt = parseLocalDateKey(dateKey);
	const dayNum = dt.getDay() || 7; // Mon=1 .. Sun=7
	dt.setDate(dt.getDate() + 4 - dayNum);
	const yearStart = new Date(dt.getFullYear(), 0, 1, 12, 0, 0, 0);
	const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
	return `${dt.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function buildRepairQuests(
	cards: SrsCardRecord[],
	notesByKey: Map<string, NoteRecord>,
	revlogs: SrsRevlogRecord[]
): RepairQuest[] {
	const logsByCard = new Map<string, SrsRevlogRecord[]>();
	for (const log of revlogs) {
		const list = logsByCard.get(log.key) ?? [];
		list.push(log);
		logsByCard.set(log.key, list);
	}

	const quests: RepairQuest[] = [];
	for (const card of cards) {
		if (card.suspended) continue;
		const note = notesByKey.get(`item:${card.key}`);
		const isLeech = isCardLeech(card);
		const isLowConfidence = note?.confidence === 1;
		if (!isLeech && !isLowConfidence) continue;

		const hasInvariantNote = (note?.markdown?.trim().length ?? 0) >= MIN_INVARIANT_NOTE_CHARS;
		const cardLogs = [...(logsByCard.get(card.key) ?? [])].sort((a, b) => a.reviewAt - b.reviewAt);

		let consecutivePasses = 0;
		for (let i = cardLogs.length - 1; i >= 0; i--) {
			if (cardLogs[i].rating >= Rating.Good) {
				consecutivePasses += 1;
			} else {
				break;
			}
		}

		const completed = hasInvariantNote && consecutivePasses >= REQUIRED_REPAIR_PASSES;
		quests.push({
			cardKey: card.key,
			title: card.title,
			category: card.category,
			lapses: card.card.lapses ?? 0,
			hasInvariantNote,
			consecutivePasses: Math.min(consecutivePasses, REQUIRED_REPAIR_PASSES),
			requiredPasses: REQUIRED_REPAIR_PASSES,
			completed,
			reason: isLeech ? 'leech' : 'low-confidence'
		});
	}

	return quests.sort((a, b) => {
		if (a.completed !== b.completed) return a.completed ? 1 : -1;
		return b.lapses - a.lapses || a.title.localeCompare(b.title);
	});
}

function isDailyGoalMet(reviews: number, solves: number, contract: CommitmentContract): boolean {
	if (contract.dailyReviewFloor > 0 && reviews >= contract.dailyReviewFloor) return true;
	if (contract.dailySolveFloor > 0 && solves >= contract.dailySolveFloor) {
		const companionReviews = Math.min(2, contract.dailyReviewFloor);
		return reviews >= companionReviews;
	}
	return false;
}

/**
 * Deterministically reconciles daily commitments, weekly rest allowances,
 * mastery-earned Recovery Shields (cap 2), and streak continuity.
 */
export function reconcileHabitLedger(params: {
	contract: CommitmentContract;
	startedAtDateKey: string;
	activityByDate: Record<string, string[]>;
	revlogs: SrsRevlogRecord[];
	calibrationSamples: CalibrationSample[];
	repairQuests: RepairQuest[];
	repairedQuestKeys?: string[];
	todayKey?: string;
}): HabitLedger {
	const todayKey = params.todayKey ?? toLocalDateKey(new Date());
	const { contract } = params;

	// Build suspect review timestamps so speed-clicks (<1.5s Good/Easy) do not earn daily credit.
	const suspectSet = new Set(
		params.calibrationSamples
			.filter((s) => s.suspectSpeed)
			.map((s) => `${s.cardKey}:${s.reviewAt}`)
	);

	const reviewsByDate = new Map<string, number>();
	for (const r of params.revlogs) {
		if (suspectSet.has(`${r.key}:${r.reviewAt}`)) continue;
		const dk = toLocalDateKey(new Date(r.reviewAt));
		reviewsByDate.set(dk, (reviewsByDate.get(dk) ?? 0) + 1);
	}

	const solvesByDate = new Map<string, number>();
	for (const [dk, keys] of Object.entries(params.activityByDate)) {
		if (/^\d{4}-\d{2}-\d{2}$/.test(dk) && Array.isArray(keys)) {
			solvesByDate.set(dk, keys.length);
		}
	}

	// Determine effective start date bounded to at most 90 days before todayKey.
	const minLookbackKey = addDaysToDateKey(todayKey, -89);
	let effectiveStart = params.startedAtDateKey || todayKey;
	if (effectiveStart > todayKey) effectiveStart = todayKey;
	if (effectiveStart < minLookbackKey) effectiveStart = minLookbackKey;

	// Precompute calibration bonus days (>=10 valid samples with >=75 Brier score).
	const calSamplesByDate = new Map<string, CalibrationSample[]>();
	for (const s of params.calibrationSamples) {
		if (s.suspectSpeed) continue;
		const dk = toLocalDateKey(new Date(s.reviewAt));
		const list = calSamplesByDate.get(dk) ?? [];
		list.push(s);
		calSamplesByDate.set(dk, list);
	}

	const dayRecords: HabitDayRecord[] = [];
	const shieldEvents: ShieldEvent[] = [];
	let shields = INITIAL_ENDOWMENT_SHIELDS;
	let shieldProgress = 0;

	const grantProgress = (amount: number, dateKey: string, reason: string) => {
		if (amount <= 0) return;
		if (shields >= MAX_RECOVERY_SHIELDS) {
			shieldProgress = SHIELD_PROGRESS_THRESHOLD;
			return;
		}
		shieldProgress += amount;
		while (shieldProgress >= SHIELD_PROGRESS_THRESHOLD && shields < MAX_RECOVERY_SHIELDS) {
			shieldProgress -= SHIELD_PROGRESS_THRESHOLD;
			shields += 1;
			shieldEvents.push({ dateKey, kind: 'earned', delta: 1, reason });
		}
		if (shields >= MAX_RECOVERY_SHIELDS) {
			shieldProgress = SHIELD_PROGRESS_THRESHOLD;
		}
	};

	// Track per-week hit count & rest allowance (7 - weeklyActiveDaysTarget).
	const weeklyTarget = Math.max(1, Math.min(7, contract.weeklyActiveDaysTarget));
	const restAllowancePerWeek = 7 - weeklyTarget;
	let currentWeekKey = '';
	let weekHits = 0;
	let weekRestUsed = 0;
	let weekFirstDay = '';
	let weekLastDay = '';

	const finalizeCompletedWeek = (wk: string, lastDk: string) => {
		if (!wk || !lastDk) return;
		if (weekHits >= weeklyTarget) {
			grantProgress(60, lastDk, `Weekly target met (${wk})`);
		}
	};

	let cursor = effectiveStart;
	while (cursor <= todayKey) {
		const wk = getIsoWeekKey(cursor);
		if (wk !== currentWeekKey) {
			if (currentWeekKey && weekLastDay < todayKey) {
				finalizeCompletedWeek(currentWeekKey, weekLastDay);
			}
			currentWeekKey = wk;
			weekHits = 0;
			weekRestUsed = 0;
			weekFirstDay = cursor;
		}
		weekLastDay = cursor;

		const reviews = reviewsByDate.get(cursor) ?? 0;
		const solves = solvesByDate.get(cursor) ?? 0;
		const met = isDailyGoalMet(reviews, solves, contract);

		let status: HabitDayRecord['status'];
		if (met) {
			status = 'hit';
			weekHits += 1;
		} else if (cursor === todayKey) {
			status = 'pending';
		} else if (weekRestUsed < restAllowancePerWeek && weekFirstDay <= cursor) {
			status = 'rest';
			weekRestUsed += 1;
		} else if (shields > 0) {
			status = 'shielded';
			shields -= 1;
			shieldEvents.push({
				dateKey: cursor,
				kind: 'consumed',
				delta: -1,
				reason: 'Absorbed missed active day'
			});
		} else {
			status = 'missed';
		}

		// Check calibration mastery bonus on this day
		const dayCal = calSamplesByDate.get(cursor);
		if (dayCal && dayCal.length >= 10) {
			const avgBrier =
				dayCal.reduce((acc, s) => acc + brierToCalibrationPoints(s.brierScore), 0) /
				dayCal.length;
			if (avgBrier >= 75) {
				grantProgress(25, cursor, 'Calibrated session (75+ Brier)');
			}
		}

		dayRecords.push({
			dateKey: cursor,
			weekKey: wk,
			reviews,
			solves,
			status
		});

		cursor = addDaysToDateKey(cursor, 1);
	}

	// Award repair quest completion bonuses (both currently completed and previously recorded repairs).
	const repairedKeys = new Set<string>(params.repairedQuestKeys ?? []);
	for (const q of params.repairQuests) {
		if (q.completed) repairedKeys.add(q.cardKey);
	}
	for (const key of repairedKeys) {
		grantProgress(40, todayKey, `Weak spot repaired (${key})`);
	}

	// Compute active continuity streak backwards from today (or yesterday if today is pending).
	let effectiveStreakDays = 0;
	for (let i = dayRecords.length - 1; i >= 0; i--) {
		const rec = dayRecords[i];
		if (rec.status === 'pending') continue;
		if (rec.status === 'hit' || rec.status === 'shielded' || rec.status === 'rest') {
			effectiveStreakDays += 1;
		} else {
			break;
		}
	}

	const todayRecord = dayRecords.at(-1);
	const todayReviews = todayRecord?.reviews ?? 0;
	const todaySolves = todayRecord?.solves ?? 0;
	const todayMet = todayRecord?.status === 'hit';

	return {
		startedAtDateKey: effectiveStart,
		shields,
		maxShields: MAX_RECOVERY_SHIELDS,
		shieldProgress,
		effectiveStreakDays,
		weeklyHits: weekHits,
		weeklyTarget,
		todayReviews,
		todaySolves,
		todayMet,
		recentDays: dayRecords.slice(-14),
		shieldEvents: shieldEvents.slice(-20)
	};
}
