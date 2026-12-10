export type ThemePreference = 'light' | 'dark' | 'system' | 'vice';
export type ResolvedTheme = 'light' | 'dark' | 'vice';

export type CompanionId =
	| 'european'
	| 'latina'
	| 'indian'
	| 'chinese'
	| 'asian'
	| 'japanese'
	| 'arabic'
	| 'american';

export type CompanionPose = 'idle' | 'celebrate' | 'focus' | 'nudge';
export type CompanionSpriteKey = 'avatar' | CompanionPose;
export type CompanionPatrolMode = 'roam' | 'corner' | 'reactive';
export type CompanionSquadMode = 'solo' | 'duo' | 'rotate';

export type CompanionDialogueKey =
	| 'greeting'
	| 'opener_done'
	| 'daily_mvp'
	| 'focus_start'
	| 'focus_complete'
	| 'calibration_sniper'
	| 'suspect_speed'
	| 'shield_saved'
	| 'heist_finale'
	| 'note_saved'
	| 'idle_tip';

export interface CompanionProfile {
	id: CompanionId;
	codename: string;
	name: string;
	originLabel: string;
	specialty: string;
	tagline: string;
	accentHex: string;
	glowHex: string;
	audioNotes: readonly [number, number, number];
	duoReplies: readonly string[];
	tagInLine: string;
	sprites: Record<CompanionSpriteKey, string>;
	dialogue: Record<CompanionDialogueKey, readonly string[]>;
}

export interface CompanionBondStatus {
	id: CompanionId;
	xp: number;
	level: number;
	maxLevel: number;
	nextLevelXp: number;
	progressPct: number;
}

export interface CrewRank {
	level: number;
	title: string;
	minRp: number;
	badge: string;
}

export interface DailyContract {
	id: 'opener' | 'main_score' | 'precision_hit';
	title: string;
	subtitle: string;
	progress: number;
	target: number;
	completed: boolean;
	rewardCash: number;
	rewardRp: number;
}

export interface HeistStage {
	step: number;
	codename: string;
	objective: string;
	progress: number;
	target: number;
	completed: boolean;
}

export interface WeeklyHeist {
	weekKey: string;
	title: string;
	stages: HeistStage[];
	completedStages: number;
	totalStages: number;
	cutPct: number;
	finaleUnlocked: boolean;
	payoutClaimed: boolean;
	payoutCash: number;
	payoutRp: number;
}

export type TrophyTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export interface TrophyDefinition {
	id: string;
	title: string;
	description: string;
	tier: TrophyTier;
	category: 'Consistency' | 'Calibration' | 'Focus' | 'Mastery' | 'Crew';
	target: number;
}

export interface TrophyStatus extends TrophyDefinition {
	progress: number;
	unlocked: boolean;
}

export interface CompanionAnchor {
	xPct: number;
	yPct: number;
}

export interface VicePersistedState {
	version: 1;
	hudEnabled: boolean;
	companionEnabled: boolean;
	soundEnabled: boolean;
	patrolMode: CompanionPatrolMode;
	squadMode?: CompanionSquadMode;
	autoTagIn?: boolean;
	autoZenDuringFocus: boolean;
	activeCompanionId: CompanionId;
	secondaryCompanionId?: CompanionId;
	companionAnchor: CompanionAnchor | null;
	companionBondXp: Partial<Record<CompanionId, number>>;
	unlockedTrophyIds: string[];
	claimedHeistWeeks: string[];
	updatedAt: number;
}

export interface ViceVerifiedStats {
	validReviews: number;
	suspectClicks: number;
	highCalibrationHits: number;
	solvedCount: number;
	focusMinutes: number;
	qualifiedFocusBlocks: number;
	invariantNotes: number;
	repairsCompleted: number;
	todayValidReviews: number;
	todaySolves: number;
	todayFocusMinutes: number;
	todayPassRatePct: number | null;
}

export interface ViceSnapshot {
	todayKey: string;
	weekKey: string;
	cash: number;
	respect: number;
	rank: CrewRank;
	nextRank: CrewRank | null;
	rankProgressPct: number;
	heatStars: 0 | 1 | 2 | 3 | 4 | 5;
	heatLabel: string;
	heatHint: string;
	bailBonds: number;
	maxBailBonds: number;
	dailyContracts: DailyContract[];
	weeklyHeist: WeeklyHeist;
	trophies: TrophyStatus[];
	unlockedTrophiesCount: number;
	companionBonds: Record<CompanionId, CompanionBondStatus>;
	verifiedStats: ViceVerifiedStats;
}
