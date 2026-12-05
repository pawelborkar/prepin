import type { Rating } from 'ts-fsrs';

export type ConfidenceProb = 0.35 | 0.7 | 0.95;

export interface CalibrationSample {
	cardKey: string;
	category: string;
	predicted: ConfidenceProb;
	recalled: boolean;
	rating: Rating;
	elapsedSec: number;
	brierScore: number;
	suspectSpeed: boolean;
	reviewAt: number;
}

export interface CalibrationBucketSummary {
	predicted: ConfidenceProb;
	label: string;
	expectedPct: number;
	count: number;
	actualPct: number;
	deltaPct: number;
}

export interface TopicCalibrationBias {
	category: string;
	count: number;
	brierScore: number;
	predictedPct: number;
	actualPct: number;
	biasPct: number;
	reliable: boolean;
}

export interface CalibrationSummary {
	sampleCount: number;
	suspectCount: number;
	brierScore: number;
	meanBiasPct: number;
	biasLabel: 'Calibrated' | 'Overconfident' | 'Underconfident' | 'No data';
	buckets: CalibrationBucketSummary[];
	byTopic: TopicCalibrationBias[];
}

export type FlowZoneKind = 'warming_up' | 'optimal_flow' | 'underchallenged' | 'overloaded';

export interface FlowZoneStatus {
	passRatePct: number;
	zone: FlowZoneKind;
	label: string;
	hint: string;
}

export interface ImplementationIntention {
	cue: string;
	place: string;
}

export interface CommitmentContract {
	dailyReviewFloor: number;
	dailySolveFloor: number;
	weeklyActiveDaysTarget: number;
	strictCalibrationMode: boolean;
	implementationIntention: ImplementationIntention;
	updatedAt: number;
}

export type HabitDayStatus = 'hit' | 'shielded' | 'rest' | 'missed' | 'pending';

export interface HabitDayRecord {
	dateKey: string;
	weekKey: string;
	reviews: number;
	solves: number;
	status: HabitDayStatus;
}

export interface ShieldEvent {
	dateKey: string;
	kind: 'earned' | 'consumed';
	delta: number;
	reason: string;
}

export interface HabitLedger {
	startedAtDateKey: string;
	shields: number;
	maxShields: number;
	shieldProgress: number;
	effectiveStreakDays: number;
	weeklyHits: number;
	weeklyTarget: number;
	todayReviews: number;
	todaySolves: number;
	todayMet: boolean;
	recentDays: HabitDayRecord[];
	shieldEvents: ShieldEvent[];
}

export interface RepairQuest {
	cardKey: string;
	title: string;
	category: string;
	lapses: number;
	hasInvariantNote: boolean;
	consecutivePasses: number;
	requiredPasses: number;
	completed: boolean;
	reason: 'leech' | 'low-confidence';
}

export interface GamificationPersistedState {
	version: 1;
	startedAtDateKey: string;
	contract: CommitmentContract;
	calibrationSamples: CalibrationSample[];
	repairedQuestKeys: string[];
	updatedAt: number;
}

export interface CohortPercentiles {
	consistencyPct: number;
	retentionPct: number;
	calibrationPct: number;
}

export interface StudyPactMemberView {
	alias: string;
	weeklyDaysHit: number;
	goalDays: number;
	calibrationScore: number;
	isSelf: boolean;
}

export interface StudyPactView {
	id: string;
	inviteCode: string;
	title: string;
	weekKey: string;
	pactStreak: number;
	members: StudyPactMemberView[];
	allMembersMet: boolean;
}

export interface AccountabilityProfileView {
	optedIn: boolean;
	displayAlias: string;
	weeklyGoalDays: number;
	dailyReviewTarget: number;
	consistency7d: number;
	retention30d: number;
	calibrationScore: number;
	pactStreak: number;
}

export interface AccountabilitySummary {
	authenticated: boolean;
	profile: AccountabilityProfileView;
	cohort: {
		cohortSize: number;
		minCohortSize: number;
		percentiles: CohortPercentiles | null;
	};
	pacts: StudyPactView[];
}
