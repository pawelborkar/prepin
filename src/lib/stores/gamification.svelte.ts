import { trackEvent } from '$lib/analytics/posthog';
import { roadmapStore, storage } from '$lib/stores/roadmap.svelte';
import { studyStore } from '$lib/stores/study.svelte';
import { createCalibrationSample, summarizeCalibration } from '$lib/gamification/calibration';
import {
	buildRepairQuests,
	createDefaultContract,
	reconcileHabitLedger,
	toLocalDateKey
} from '$lib/gamification/commitment';
import type {
	CalibrationSample,
	CommitmentContract,
	ConfidenceProb,
	GamificationPersistedState
} from '$lib/gamification/types';
import type { Rating } from 'ts-fsrs';

export const KEY_GAMIFICATION = 'os_gamification_v1';
export const MAX_CALIBRATION_SAMPLES = 400;
const KEY_SEEN_SHIELD_CONSUMED = 'prepin-seen-shield-consumed-v1';

function sanitizeContract(raw: Partial<CommitmentContract> | undefined): CommitmentContract {
	const base = createDefaultContract(0);
	if (!raw || typeof raw !== 'object') return base;
	const clampInt = (val: unknown, min: number, max: number, fallback: number) => {
		const n = Number(val);
		if (!Number.isFinite(n)) return fallback;
		return Math.max(min, Math.min(max, Math.round(n)));
	};
	return {
		dailyReviewFloor: clampInt(raw.dailyReviewFloor, 1, 50, base.dailyReviewFloor),
		dailySolveFloor: clampInt(raw.dailySolveFloor, 0, 10, base.dailySolveFloor),
		weeklyActiveDaysTarget: clampInt(raw.weeklyActiveDaysTarget, 1, 7, base.weeklyActiveDaysTarget),
		strictCalibrationMode: Boolean(raw.strictCalibrationMode),
		implementationIntention: {
			cue:
				typeof raw.implementationIntention?.cue === 'string'
					? raw.implementationIntention.cue.slice(0, 80)
					: '',
			place:
				typeof raw.implementationIntention?.place === 'string'
					? raw.implementationIntention.place.slice(0, 60)
					: ''
		},
		updatedAt:
			typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0
	};
}

function sanitizeSamples(raw: unknown): CalibrationSample[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const valid: CalibrationSample[] = [];
	for (const item of raw) {
		if (!item || typeof item !== 'object') continue;
		const s = item as Partial<CalibrationSample>;
		if (
			typeof s.cardKey !== 'string' ||
			!s.cardKey ||
			typeof s.reviewAt !== 'number' ||
			!Number.isFinite(s.reviewAt)
		) {
			continue;
		}
		const id = `${s.cardKey}:${s.reviewAt}`;
		if (seen.has(id)) continue;
		seen.add(id);
		const predicted = s.predicted === 0.35 || s.predicted === 0.7 || s.predicted === 0.95 ? s.predicted : 0.7;
		valid.push({
			cardKey: s.cardKey,
			category: typeof s.category === 'string' ? s.category : 'general',
			predicted,
			recalled: Boolean(s.recalled),
			rating: (Number(s.rating) || 3) as Rating,
			elapsedSec: typeof s.elapsedSec === 'number' && Number.isFinite(s.elapsedSec) ? s.elapsedSec : 3,
			brierScore: typeof s.brierScore === 'number' && Number.isFinite(s.brierScore) ? s.brierScore : 0,
			suspectSpeed: Boolean(s.suspectSpeed),
			reviewAt: s.reviewAt
		});
	}
	return valid.sort((a, b) => b.reviewAt - a.reviewAt).slice(0, MAX_CALIBRATION_SAMPLES);
}

function loadStateFromStorage(): GamificationPersistedState {
	const todayKey = toLocalDateKey(new Date());
	const raw = storage.get<Partial<GamificationPersistedState> | null>(KEY_GAMIFICATION, null);
	if (!raw || typeof raw !== 'object') {
		return {
			version: 1,
			startedAtDateKey: todayKey,
			contract: createDefaultContract(0),
			calibrationSamples: [],
			repairedQuestKeys: [],
			updatedAt: 0
		};
	}

	const startedAtDateKey =
		typeof raw.startedAtDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startedAtDateKey)
			? raw.startedAtDateKey
			: todayKey;

	const repairedQuestKeys = Array.isArray(raw.repairedQuestKeys)
		? [...new Set(raw.repairedQuestKeys.filter((k): k is string => typeof k === 'string' && k.length > 0))]
		: [];

	return {
		version: 1,
		startedAtDateKey,
		contract: sanitizeContract(raw.contract),
		calibrationSamples: sanitizeSamples(raw.calibrationSamples),
		repairedQuestKeys,
		updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0
	};
}

class GamificationStore {
	startedAtDateKey = $state<string>(toLocalDateKey(new Date()));
	contract = $state<CommitmentContract>(createDefaultContract(0));
	calibrationSamples = $state<CalibrationSample[]>([]);
	repairedQuestKeys = $state<string[]>([]);
	private initialized = false;

	readonly repairQuests = $derived.by(() => {
		const cards = [...studyStore.cardsByKey.values()];
		return buildRepairQuests(cards, studyStore.notesByKey, studyStore.revlogs);
	});

	readonly activeRepairQuests = $derived(this.repairQuests.filter((q) => !q.completed));

	readonly calibrationSummary = $derived(summarizeCalibration(this.calibrationSamples));

	readonly ledger = $derived(
		reconcileHabitLedger({
			contract: this.contract,
			startedAtDateKey: this.startedAtDateKey,
			activityByDate: roadmapStore.activity,
			revlogs: studyStore.revlogs,
			calibrationSamples: this.calibrationSamples,
			repairQuests: this.repairQuests,
			repairedQuestKeys: this.repairedQuestKeys
		})
	);

	init(): void {
		if (typeof window === 'undefined') return;
		this.reloadFromStorage();
		if (this.initialized) return;
		this.initialized = true;

		// Persist initial startedAtDateKey on first run if absent
		if (window.localStorage.getItem(KEY_GAMIFICATION) === null) {
			this.persist(false);
		}

		window.addEventListener('storage', (e) => {
			if (e.key === KEY_GAMIFICATION) {
				this.reloadFromStorage();
			}
		});
		window.addEventListener('os:sync-restored', () => {
			this.reloadFromStorage();
		});
	}

	reloadFromStorage(): void {
		const loaded = loadStateFromStorage();
		this.startedAtDateKey = loaded.startedAtDateKey;
		this.contract = loaded.contract;
		this.calibrationSamples = loaded.calibrationSamples;
		this.repairedQuestKeys = loaded.repairedQuestKeys;
	}

	private persist(markDirty = true): void {
		const payload: GamificationPersistedState = {
			version: 1,
			startedAtDateKey: this.startedAtDateKey,
			contract: this.contract,
			calibrationSamples: this.calibrationSamples.slice(0, MAX_CALIBRATION_SAMPLES),
			repairedQuestKeys: this.repairedQuestKeys,
			updatedAt: Date.now()
		};
		if (markDirty) {
			storage.set(KEY_GAMIFICATION, payload);
		} else if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(KEY_GAMIFICATION, JSON.stringify(payload));
			} catch {
				// Ignore storage errors
			}
		}
	}

	updateContract(patch: Partial<CommitmentContract>): void {
		this.contract = sanitizeContract({
			...this.contract,
			...patch,
			implementationIntention: {
				...this.contract.implementationIntention,
				...(patch.implementationIntention ?? {})
			},
			updatedAt: Date.now()
		});
		this.persist(true);
		trackEvent('habit_contract_saved', {
			daily_review_floor: this.contract.dailyReviewFloor,
			daily_solve_floor: this.contract.dailySolveFloor,
			weekly_active_days_target: this.contract.weeklyActiveDaysTarget,
			strict_calibration_mode: this.contract.strictCalibrationMode,
			has_cue: Boolean(this.contract.implementationIntention.cue.trim()),
			has_place: Boolean(this.contract.implementationIntention.place.trim())
		});
	}

	recordCalibrationReview(params: {
		cardKey: string;
		category: string;
		predicted: ConfidenceProb;
		rating: Rating;
		elapsedSec: number;
		reviewAt: number;
	}): CalibrationSample {
		const prevShields = this.ledger.shields;
		const sample = createCalibrationSample(params);
		this.calibrationSamples = [sample, ...this.calibrationSamples].slice(0, MAX_CALIBRATION_SAMPLES);

		// Latch any newly completed repair quests
		const newlyCompleted = this.repairQuests.filter(
			(q) => q.completed && !this.repairedQuestKeys.includes(q.cardKey)
		);
		if (newlyCompleted.length > 0) {
			this.repairedQuestKeys = [...this.repairedQuestKeys, ...newlyCompleted.map((q) => q.cardKey)];
			for (const quest of newlyCompleted) {
				trackEvent('repair_quest_completed', {
					card_key: quest.cardKey,
					category: quest.category,
					reason: quest.reason,
					lapses: quest.lapses,
					total_repaired_count: this.repairedQuestKeys.length
				});
			}
		}

		const nextLedger = this.ledger;
		if (nextLedger.shields !== prevShields) {
			const latestEvent = nextLedger.shieldEvents.at(-1);
			trackEvent('habit_shield_changed', {
				kind: nextLedger.shields > prevShields ? 'earned' : 'consumed',
				delta: nextLedger.shields - prevShields,
				shields_count: nextLedger.shields,
				reason: latestEvent?.reason ?? 'Calibration & repair mastery'
			});
		}

		this.persist(true);
		return sample;
	}

	syncConsumedShieldTelemetry(): void {
		if (typeof window === 'undefined') return;
		const ledger = this.ledger;
		const latestConsumed = [...ledger.shieldEvents].reverse().find((e) => e.kind === 'consumed');
		if (!latestConsumed) return;
		const sig = `${latestConsumed.dateKey}:${latestConsumed.delta}`;
		try {
			if (window.localStorage.getItem(KEY_SEEN_SHIELD_CONSUMED) === sig) return;
			window.localStorage.setItem(KEY_SEEN_SHIELD_CONSUMED, sig);
		} catch {
			return;
		}
		trackEvent('habit_shield_changed', {
			kind: 'consumed',
			delta: latestConsumed.delta,
			shields_count: ledger.shields,
			date_key: latestConsumed.dateKey,
			reason: latestConsumed.reason
		});
	}

	undoCalibrationSample(cardKey: string, reviewAt: number): void {
		const filtered = this.calibrationSamples.filter(
			(s) => !(s.cardKey === cardKey && s.reviewAt === reviewAt)
		);
		if (filtered.length !== this.calibrationSamples.length) {
			this.calibrationSamples = filtered;
			this.persist(true);
		}
	}
}

export const gamificationStore = new GamificationStore();
