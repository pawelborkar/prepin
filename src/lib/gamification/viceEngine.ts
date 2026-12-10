import { Rating } from 'ts-fsrs';
import type { FocusSessionRecord, NoteRecord, SrsRevlogRecord } from '$lib/db/dexie';
import { brierToCalibrationPoints, evaluateFlowZone } from './calibration';
import { getIsoWeekKey, toLocalDateKey } from './commitment';
import type {
	CalibrationSample,
	CalibrationSummary,
	CommitmentContract,
	HabitLedger,
	RepairQuest
} from './types';
import { COMPANION_ORDER, CREW_RANKS, TROPHY_CATALOG } from './viceCatalog';
import type {
	CompanionBondStatus,
	CompanionId,
	CrewRank,
	DailyContract,
	HeistStage,
	TrophyStatus,
	VicePersistedState,
	ViceSnapshot,
	ViceVerifiedStats,
	WeeklyHeist
} from './viceTypes';

export const MIN_QUALIFIED_FOCUS_MS = 10 * 60_000;
export const MIN_INVARIANT_NOTE_LEN = 20;
export const MAX_BOND_LEVEL = 10;
export const BOND_XP_PER_LEVEL = 150;
export const HEIST_PAYOUT_CASH = 1500;
export const HEIST_PAYOUT_RP = 400;

export function createDefaultViceState(now = Date.now()): VicePersistedState {
	return {
		version: 1,
		hudEnabled: false,
		companionEnabled: false,
		soundEnabled: false,
		patrolMode: 'roam',
		squadMode: 'duo',
		autoTagIn: true,
		autoZenDuringFocus: true,
		activeCompanionId: 'latina',
		secondaryCompanionId: 'european',
		companionAnchor: null,
		companionBondXp: {},
		unlockedTrophyIds: [],
		claimedHeistWeeks: [],
		updatedAt: now
	};
}

export function getCrewRankForRp(respect: number): {
	rank: CrewRank;
	nextRank: CrewRank | null;
	progressPct: number;
} {
	let idx = 0;
	for (let i = 0; i < CREW_RANKS.length; i++) {
		if (respect >= CREW_RANKS[i].minRp) idx = i;
	}
	const rank = CREW_RANKS[idx];
	const nextRank = CREW_RANKS[idx + 1] ?? null;
	if (!nextRank) {
		return { rank, nextRank: null, progressPct: 100 };
	}
	const span = Math.max(1, nextRank.minRp - rank.minRp);
	const progressPct = Math.max(
		0,
		Math.min(100, Math.round(((respect - rank.minRp) / span) * 100))
	);
	return { rank, nextRank, progressPct };
}

export function computeBondStatus(id: CompanionId, rawXp: number): CompanionBondStatus {
	const xp = Math.max(0, Math.floor(rawXp));
	const level = Math.min(MAX_BOND_LEVEL, 1 + Math.floor(xp / BOND_XP_PER_LEVEL));
	const floorXp = (level - 1) * BOND_XP_PER_LEVEL;
	const nextLevelXp = level * BOND_XP_PER_LEVEL;
	const progressPct =
		level >= MAX_BOND_LEVEL
			? 100
			: Math.max(0, Math.min(100, Math.round(((xp - floorXp) / BOND_XP_PER_LEVEL) * 100)));

	return {
		id,
		xp,
		level,
		maxLevel: MAX_BOND_LEVEL,
		nextLevelXp,
		progressPct
	};
}

function buildSuspectReviewKeys(samples: CalibrationSample[]): Set<string> {
	const set = new Set<string>();
	for (const s of samples) {
		if (s.suspectSpeed) {
			set.add(`${s.cardKey}:${s.reviewAt}`);
			set.add(String(s.reviewAt));
		}
	}
	return set;
}

function isSuspectRevlog(log: SrsRevlogRecord, suspectSet: Set<string>): boolean {
	return suspectSet.has(`${log.key}:${log.reviewAt}`) || suspectSet.has(String(log.reviewAt));
}

function evaluateHeatStars(params: {
	todayReviews: number;
	todaySolves: number;
	todayFocusMinutes: number;
	todayMet: boolean;
	todayPassRatePct: number | null;
	todayValidCalibrated: number;
}): { stars: 0 | 1 | 2 | 3 | 4 | 5; label: string; hint: string } {
	const {
		todayReviews,
		todaySolves,
		todayFocusMinutes,
		todayMet,
		todayPassRatePct,
		todayValidCalibrated
	} = params;

	const hasOpener = todayReviews >= 3 || todaySolves >= 1 || todayFocusMinutes >= 10;
	if (!hasOpener) {
		return {
			stars: 0,
			label: 'Cold Streets',
			hint: 'Clear 3 reviews or 1 problem to ignite ★1 Heat.'
		};
	}

	const inFlowZone =
		todayReviews >= 3 &&
		todayPassRatePct !== null &&
		todayPassRatePct >= 75 &&
		todayPassRatePct <= 88;

	if (todayMet && todayFocusMinutes >= 20 && (inFlowZone || todayValidCalibrated >= 5)) {
		return {
			stars: 5,
			label: 'Vice Legend',
			hint: 'Daily MVP, deep focus, and peak calibration aligned.'
		};
	}

	if (inFlowZone && (todayMet || todayReviews >= 5)) {
		return {
			stars: 4,
			label: '85% Flow Zone',
			hint: `Pass rate ${todayPassRatePct}% sits in the optimal 75%–88% retention band.`
		};
	}

	if (todayMet || (todayReviews >= 5 && (todaySolves >= 1 || todayFocusMinutes >= 15))) {
		return {
			stars: 3,
			label: 'Locked In',
			hint: 'Daily floor reached — add a focus sprint or hit 75%–88% flow for ★4.'
		};
	}

	if (todayReviews >= 5 || todaySolves >= 1 || todayFocusMinutes >= 15) {
		return {
			stars: 2,
			label: 'Street Hustle',
			hint: 'Momentum building — push to your Daily MVP target for ★3.'
		};
	}

	return {
		stars: 1,
		label: 'Opener Lit',
		hint: 'First spark landed — keep rolling to raise Heat.'
	};
}

export function getDailyContracts(params: {
	contract: CommitmentContract;
	todayReviews: number;
	todaySolves: number;
	todayFocusMinutes: number;
	todayHighCalHits: number;
	todayNotesCount: number;
}): DailyContract[] {
	const {
		contract,
		todayReviews,
		todaySolves,
		todayFocusMinutes,
		todayHighCalHits,
		todayNotesCount
	} = params;

	const openerDone = todayReviews >= 3 || todaySolves >= 1;
	const openerProgress = openerDone ? 3 : Math.min(3, todayReviews);

	const reviewFloor = Math.max(1, contract.dailyReviewFloor);
	const solveFloor = Math.max(0, contract.dailySolveFloor);
	const mainTarget = reviewFloor + solveFloor;
	const mainProgress =
		Math.min(reviewFloor, todayReviews) + Math.min(solveFloor, todaySolves);
	const mainDone = todayReviews >= reviewFloor && todaySolves >= solveFloor;

	const precisionDone =
		todayFocusMinutes >= 15 || todayHighCalHits >= 3 || todayNotesCount >= 1;
	const precisionProgress = precisionDone
		? 3
		: Math.max(
				Math.min(2, Math.floor(todayFocusMinutes / 5)),
				Math.min(2, todayHighCalHits)
			);

	return [
		{
			id: 'opener',
			title: 'The Opener',
			subtitle: 'Complete 3 verified reviews or 1 solved question today',
			progress: openerProgress,
			target: 3,
			completed: openerDone,
			rewardCash: 250,
			rewardRp: 60
		},
		{
			id: 'main_score',
			title: 'Main Score',
			subtitle: `Hit ${reviewFloor} reviews${solveFloor > 0 ? ` + ${solveFloor} solve${solveFloor > 1 ? 's' : ''}` : ''}`,
			progress: mainProgress,
			target: mainTarget,
			completed: mainDone,
			rewardCash: 500,
			rewardRp: 140
		},
		{
			id: 'precision_hit',
			title: 'Precision Hit',
			subtitle: '15m+ Focus block, 3 sharp Brier bets (75+), or 1 invariant note',
			progress: precisionProgress,
			target: 3,
			completed: precisionDone,
			rewardCash: 350,
			rewardRp: 100
		}
	];
}

export function getWeeklyHeist(params: {
	weekKey: string;
	ledger: HabitLedger;
	weeklyActiveDays: number;
	weeklyValidReviews: number;
	weeklyFocusMinutes: number;
	weeklySolves: number;
	weeklyNotesCount: number;
	weeklyHighCalHits: number;
	claimedHeistWeeks: string[];
}): WeeklyHeist {
	const {
		weekKey,
		ledger,
		weeklyActiveDays,
		weeklyValidReviews,
		weeklyFocusMinutes,
		weeklySolves,
		weeklyNotesCount,
		weeklyHighCalHits,
		claimedHeistWeeks
	} = params;

	const finaleDayTarget = Math.max(3, Math.min(5, ledger.weeklyTarget));

	const stages: HeistStage[] = [
		{
			step: 1,
			codename: 'Recon',
			objective: 'Log 3+ verified reviews or 1 active study day this week',
			progress: Math.min(3, Math.max(weeklyValidReviews, weeklyActiveDays * 3)),
			target: 3,
			completed: weeklyValidReviews >= 3 || weeklyActiveDays >= 1
		},
		{
			step: 2,
			codename: 'Signal Tap',
			objective: 'Write 1 invariant note (20+ chars) or log 8 verified reviews',
			progress: weeklyNotesCount >= 1 ? 8 : Math.min(8, weeklyValidReviews),
			target: 8,
			completed: weeklyNotesCount >= 1 || weeklyValidReviews >= 8
		},
		{
			step: 3,
			codename: 'Tech Rig',
			objective: 'Bank 20+ focus minutes or 2 solved roadmap questions this week',
			progress:
				weeklySolves >= 2
					? 20
					: Math.min(20, Math.max(weeklyFocusMinutes, weeklySolves * 10)),
			target: 20,
			completed: weeklyFocusMinutes >= 20 || weeklySolves >= 2
		},
		{
			step: 4,
			codename: 'Precision Drill',
			objective: 'Land 3 sharp Brier hits (75+) or 15 verified weekly reviews',
			progress:
				weeklyHighCalHits >= 3
					? 15
					: Math.min(15, Math.max(weeklyValidReviews, weeklyHighCalHits * 5)),
			target: 15,
			completed: weeklyHighCalHits >= 3 || weeklyValidReviews >= 15
		},
		{
			step: 5,
			codename: 'The Finale',
			objective: `Hit ${finaleDayTarget} daily MVP cadence days in ${weekKey}`,
			progress: Math.min(finaleDayTarget, ledger.weeklyHits),
			target: finaleDayTarget,
			completed: ledger.weeklyHits >= finaleDayTarget
		}
	];

	const completedStages = stages.filter((s) => s.completed).length;
	const finaleUnlocked = stages.every((s) => s.completed);
	const payoutClaimed = claimedHeistWeeks.includes(weekKey);

	return {
		weekKey,
		title: `Leonida Vault · ${weekKey}`,
		stages,
		completedStages,
		totalStages: stages.length,
		cutPct: Math.round((completedStages / stages.length) * 100),
		finaleUnlocked,
		payoutClaimed,
		payoutCash: HEIST_PAYOUT_CASH,
		payoutRp: HEIST_PAYOUT_RP
	};
}

export function evaluateTrophies(params: {
	persistedUnlockedIds: string[];
	stats: ViceVerifiedStats;
	streakDays: number;
	calibration: CalibrationSummary;
	claimedHeistsCount: number;
	maxBondLevel: number;
	currentHeistUnlocked: boolean;
}): TrophyStatus[] {
	const {
		persistedUnlockedIds,
		stats,
		streakDays,
		calibration,
		claimedHeistsCount,
		maxBondLevel,
		currentHeistUnlocked
	} = params;

	const persistedSet = new Set(persistedUnlockedIds);
	const effectiveHeists = Math.max(claimedHeistsCount, currentHeistUnlocked ? 1 : 0);

	const progressFor = (id: string): number => {
		switch (id) {
			case 'opener-spark':
				return stats.validReviews >= 3 || stats.solvedCount >= 1 ? 1 : 0;
			case 'streak-3':
			case 'streak-7':
			case 'streak-21':
			case 'streak-60':
				return streakDays;
			case 'heist-1':
			case 'heist-4':
				return effectiveHeists;
			case 'cal-10':
			case 'cal-50':
			case 'cal-master-200':
				return calibration.sampleCount;
			case 'cal-sniper-80':
				return calibration.sampleCount >= 15 ? calibration.brierScore : 0;
			case 'cal-high-hits-25':
				return stats.highCalibrationHits;
			case 'focus-1':
			case 'focus-10':
				return stats.qualifiedFocusBlocks;
			case 'focus-600m':
			case 'focus-2400m':
				return stats.focusMinutes;
			case 'reviews-25':
			case 'reviews-250':
				return stats.validReviews;
			case 'solves-15':
			case 'solves-75':
				return stats.solvedCount;
			case 'notes-10':
				return stats.invariantNotes;
			case 'repair-3':
				return stats.repairsCompleted;
			case 'crew-bond-5':
			case 'crew-bond-10':
				return maxBondLevel;
			default:
				return 0;
		}
	};

	return TROPHY_CATALOG.map((def) => {
		const rawProgress = Math.max(0, Math.floor(progressFor(def.id)));
		const unlocked = persistedSet.has(def.id) || rawProgress >= def.target;
		return {
			...def,
			progress: unlocked ? def.target : Math.min(def.target, rawProgress),
			unlocked
		};
	});
}

/**
 * Computes the complete Vice City gamification snapshot deterministically
 * from verified study telemetry, ignoring <1.5s speed-click spam.
 */
export function computeViceSnapshot(input: {
	ledger: HabitLedger;
	contract: CommitmentContract;
	calibration: CalibrationSummary;
	calibrationSamples: CalibrationSample[];
	repairQuests: RepairQuest[];
	repairedQuestKeys?: string[];
	revlogs: SrsRevlogRecord[];
	activityByDate: Record<string, string[]>;
	checks: Record<string, boolean>;
	notes: NoteRecord[];
	focusSessions: FocusSessionRecord[];
	persisted: VicePersistedState;
	todayKey?: string;
}): ViceSnapshot {
	const todayKey = input.todayKey ?? toLocalDateKey(new Date());
	const weekKey = getIsoWeekKey(todayKey);
	const suspectSet = buildSuspectReviewKeys(input.calibrationSamples);

	// 1. Reviews (excluding <1.5s suspect speed clicks)
	let validReviews = 0;
	let suspectClicks = 0;
	let todayValidReviews = 0;
	let todayPasses = 0;
	let weeklyValidReviews = 0;
	const weeklyReviewDays = new Set<string>();

	for (const log of input.revlogs) {
		if (isSuspectRevlog(log, suspectSet)) {
			suspectClicks += 1;
			continue;
		}
		validReviews += 1;
		const dk = toLocalDateKey(new Date(log.reviewAt));
		if (dk === todayKey) {
			todayValidReviews += 1;
			if (log.rating >= Rating.Hard) todayPasses += 1;
		}
		if (getIsoWeekKey(dk) === weekKey) {
			weeklyValidReviews += 1;
			weeklyReviewDays.add(dk);
		}
	}

	// 2. Calibration high-accuracy hits
	let highCalibrationHits = 0;
	let todayHighCalHits = 0;
	let todayValidCalibrated = 0;
	let weeklyHighCalHits = 0;

	for (const sample of input.calibrationSamples) {
		if (sample.suspectSpeed) continue;
		const pts = brierToCalibrationPoints(sample.brierScore);
		const dk = toLocalDateKey(new Date(sample.reviewAt));
		if (dk === todayKey) todayValidCalibrated += 1;
		if (pts >= 75) {
			highCalibrationHits += 1;
			if (dk === todayKey) todayHighCalHits += 1;
			if (getIsoWeekKey(dk) === weekKey) weeklyHighCalHits += 1;
		}
	}

	// 3. Roadmap solves
	const solvedKeys = new Set<string>();
	for (const [k, v] of Object.entries(input.checks)) {
		if (v === true) solvedKeys.add(k);
	}
	const todaySolves = input.activityByDate[todayKey]?.length ?? 0;
	let weeklySolves = 0;
	const weeklyActiveDaySet = new Set<string>(weeklyReviewDays);
	for (const [dk, items] of Object.entries(input.activityByDate)) {
		if (items.length > 0 && getIsoWeekKey(dk) === weekKey) {
			weeklySolves += items.length;
			weeklyActiveDaySet.add(dk);
		}
	}

	// 4. Qualified Focus sessions (>= 10 min focus mode)
	let focusMinutes = 0;
	let qualifiedFocusBlocks = 0;
	let todayFocusMinutes = 0;
	let weeklyFocusMinutes = 0;
	let focusCash = 0;
	let focusRp = 0;

	for (const s of input.focusSessions) {
		if (s.mode !== 'focus' || s.durationMs <= 0) continue;
		const mins = Math.floor(s.durationMs / 60_000);
		focusMinutes += mins;
		const dk = toLocalDateKey(new Date(s.completedAt));
		if (dk === todayKey) todayFocusMinutes += mins;
		if (getIsoWeekKey(dk) === weekKey) weeklyFocusMinutes += mins;

		if (s.durationMs >= MIN_QUALIFIED_FOCUS_MS) {
			qualifiedFocusBlocks += 1;
			focusCash += 150 + Math.max(0, mins - 10) * 5;
			focusRp += 50 + Math.max(0, mins - 10) * 2;
		}
	}

	// 5. Invariant notes (>= 20 chars)
	let invariantNotes = 0;
	let todayNotesCount = 0;
	let weeklyNotesCount = 0;
	for (const n of input.notes) {
		if (n.markdown.trim().length < MIN_INVARIANT_NOTE_LEN) continue;
		invariantNotes += 1;
		const dk = toLocalDateKey(new Date(n.updatedAt));
		if (dk === todayKey) todayNotesCount += 1;
		if (getIsoWeekKey(dk) === weekKey) weeklyNotesCount += 1;
	}

	// 6. Repair Quests completed
	const repairedSet = new Set<string>(input.repairedQuestKeys ?? []);
	for (const q of input.repairQuests) {
		if (q.completed) repairedSet.add(q.cardKey);
	}
	const repairsCompleted = repairedSet.size;

	// 7. Contracts & Weekly Heist
	const dailyContracts = getDailyContracts({
		contract: input.contract,
		todayReviews: todayValidReviews,
		todaySolves,
		todayFocusMinutes,
		todayHighCalHits,
		todayNotesCount
	});

	const weeklyHeist = getWeeklyHeist({
		weekKey,
		ledger: input.ledger,
		weeklyActiveDays: weeklyActiveDaySet.size,
		weeklyValidReviews,
		weeklyFocusMinutes,
		weeklySolves,
		weeklyNotesCount,
		weeklyHighCalHits,
		claimedHeistWeeks: input.persisted.claimedHeistWeeks
	});

	const effectiveClaimedHeists = new Set(input.persisted.claimedHeistWeeks);
	if (weeklyHeist.finaleUnlocked) effectiveClaimedHeists.add(weekKey);

	// 8. Economy (Cash & Respect)
	const cash =
		validReviews * 35 +
		highCalibrationHits * 25 +
		solvedKeys.size * 120 +
		focusCash +
		invariantNotes * 80 +
		repairsCompleted * 250 +
		effectiveClaimedHeists.size * HEIST_PAYOUT_CASH;

	const respect =
		validReviews * 12 +
		highCalibrationHits * 10 +
		solvedKeys.size * 40 +
		focusRp +
		invariantNotes * 30 +
		repairsCompleted * 90 +
		effectiveClaimedHeists.size * HEIST_PAYOUT_RP;

	const { rank, nextRank, progressPct } = getCrewRankForRp(respect);

	// 9. Flow Heat Stars (0-5★)
	const flowZone = evaluateFlowZone(todayValidReviews, todayPasses);
	const todayPassRatePct = todayValidReviews > 0 ? flowZone.passRatePct : null;
	const heat = evaluateHeatStars({
		todayReviews: todayValidReviews,
		todaySolves,
		todayFocusMinutes,
		todayMet: input.ledger.todayMet,
		todayPassRatePct,
		todayValidCalibrated
	});

	// 10. Companion Bonds
	const companionBonds = {} as Record<CompanionId, CompanionBondStatus>;
	let maxBondLevel = 1;
	for (const id of COMPANION_ORDER) {
		const rawXp = input.persisted.companionBondXp[id] ?? 0;
		const status = computeBondStatus(id, rawXp);
		companionBonds[id] = status;
		if (status.level > maxBondLevel) maxBondLevel = status.level;
	}

	const verifiedStats: ViceVerifiedStats = {
		validReviews,
		suspectClicks,
		highCalibrationHits,
		solvedCount: solvedKeys.size,
		focusMinutes,
		qualifiedFocusBlocks,
		invariantNotes,
		repairsCompleted,
		todayValidReviews,
		todaySolves,
		todayFocusMinutes,
		todayPassRatePct
	};

	// 11. Trophies
	const trophies = evaluateTrophies({
		persistedUnlockedIds: input.persisted.unlockedTrophyIds,
		stats: verifiedStats,
		streakDays: input.ledger.effectiveStreakDays,
		calibration: input.calibration,
		claimedHeistsCount: effectiveClaimedHeists.size,
		maxBondLevel,
		currentHeistUnlocked: weeklyHeist.finaleUnlocked
	});

	return {
		todayKey,
		weekKey,
		cash,
		respect,
		rank,
		nextRank,
		rankProgressPct: progressPct,
		heatStars: heat.stars,
		heatLabel: heat.label,
		heatHint: heat.hint,
		bailBonds: input.ledger.shields,
		maxBailBonds: input.ledger.maxShields,
		dailyContracts,
		weeklyHeist,
		trophies,
		unlockedTrophiesCount: trophies.filter((t) => t.unlocked).length,
		companionBonds,
		verifiedStats
	};
}
