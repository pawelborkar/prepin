import { brierToCalibrationPoints } from '$lib/gamification/calibration';
import type { CalibrationSample } from '$lib/gamification/types';
import { COMPANION_ORDER, COMPANIONS } from '$lib/gamification/viceCatalog';
import {
	computeViceSnapshot,
	createDefaultViceState,
	HEIST_PAYOUT_CASH,
	HEIST_PAYOUT_RP
} from '$lib/gamification/viceEngine';
import type {
	CompanionAnchor,
	CompanionDialogueKey,
	CompanionId,
	CompanionPatrolMode,
	CompanionPose,
	CompanionProfile,
	VicePersistedState,
	ViceSnapshot
} from '$lib/gamification/viceTypes';
import { focusStore } from '$lib/stores/focus.svelte';
import { gamificationStore } from '$lib/stores/gamification.svelte';
import { roadmapStore, storage } from '$lib/stores/roadmap.svelte';
import { studyStore } from '$lib/stores/study.svelte';

export const KEY_VICE = 'os_vice_v1';

export type ViceHubTab = 'heist' | 'crew' | 'trophies' | 'settings';

export interface ViceBanner {
	id: number;
	kicker: string;
	title: string;
	subtitle: string;
	tone: 'mission' | 'trophy' | 'heist';
}

function isCompanionId(val: unknown): val is CompanionId {
	return typeof val === 'string' && COMPANION_ORDER.includes(val as CompanionId);
}

function sanitizeAnchor(raw: unknown): CompanionAnchor | null {
	if (!raw || typeof raw !== 'object') return null;
	const a = raw as Partial<CompanionAnchor>;
	if (typeof a.xPct !== 'number' || typeof a.yPct !== 'number') return null;
	if (!Number.isFinite(a.xPct) || !Number.isFinite(a.yPct)) return null;
	return {
		xPct: Math.max(4, Math.min(92, a.xPct)),
		yPct: Math.max(8, Math.min(88, a.yPct))
	};
}

function loadViceState(): VicePersistedState {
	const base = createDefaultViceState(0);
	const raw = storage.get<Partial<VicePersistedState> | null>(KEY_VICE, null);
	if (!raw || typeof raw !== 'object') return base;

	const companionBondXp: Partial<Record<CompanionId, number>> = {};
	if (raw.companionBondXp && typeof raw.companionBondXp === 'object') {
		for (const id of COMPANION_ORDER) {
			const val = Number(raw.companionBondXp[id] ?? 0);
			if (Number.isFinite(val) && val > 0) {
				companionBondXp[id] = Math.floor(val);
			}
		}
	}

	const uniqueStrings = (arr: unknown): string[] =>
		Array.isArray(arr)
			? [...new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0))]
			: [];

	return {
		version: 1,
		hudEnabled: Boolean(raw.hudEnabled),
		companionEnabled: Boolean(raw.companionEnabled),
		soundEnabled: Boolean(raw.soundEnabled),
		patrolMode:
			raw.patrolMode === 'roam' || raw.patrolMode === 'corner' || raw.patrolMode === 'reactive'
				? raw.patrolMode
				: 'roam',
		autoZenDuringFocus: raw.autoZenDuringFocus !== false,
		activeCompanionId: isCompanionId(raw.activeCompanionId) ? raw.activeCompanionId : 'latina',
		companionAnchor: sanitizeAnchor(raw.companionAnchor),
		companionBondXp,
		unlockedTrophyIds: uniqueStrings(raw.unlockedTrophyIds),
		claimedHeistWeeks: uniqueStrings(raw.claimedHeistWeeks),
		updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0
	};
}

class ViceStore {
	hudEnabled = $state(false);
	companionEnabled = $state(false);
	soundEnabled = $state(false);
	patrolMode = $state<CompanionPatrolMode>('roam');
	autoZenDuringFocus = $state(true);
	activeCompanionId = $state<CompanionId>('latina');
	companionAnchor = $state<CompanionAnchor | null>(null);
	companionBondXp = $state<Partial<Record<CompanionId, number>>>({});
	unlockedTrophyIds = $state<string[]>([]);
	claimedHeistWeeks = $state<string[]>([]);
	updatedAt = $state(0);

	// Transient UI & animation state
	hubOpen = $state(false);
	hubTab = $state<ViceHubTab>('heist');
	radarOpen = $state(false);
	activeRecallBusy = $state(false);
	companionPose = $state<CompanionPose>('idle');
	companionSpeech = $state<{ id: number; text: string } | null>(null);
	currentBanner = $state<ViceBanner | null>(null);

	private bannerQueue: ViceBanner[] = [];
	private bannerTimer: ReturnType<typeof setTimeout> | undefined;
	private speechTimer: ReturnType<typeof setTimeout> | undefined;
	private poseTimer: ReturnType<typeof setTimeout> | undefined;
	private seq = 1;
	private initialized = false;
	private lineCursor = 0;

	readonly activeCompanion = $derived<CompanionProfile>(COMPANIONS[this.activeCompanionId]);

	readonly autoZenActive = $derived(
		this.autoZenDuringFocus && (this.activeRecallBusy || focusStore.isActive)
	);

	readonly effectivePose = $derived<CompanionPose>(
		this.autoZenActive && this.companionPose === 'idle' ? 'focus' : this.companionPose
	);

	readonly snapshot = $derived<ViceSnapshot>(
		computeViceSnapshot({
			ledger: gamificationStore.ledger,
			contract: gamificationStore.contract,
			calibration: gamificationStore.calibrationSummary,
			calibrationSamples: gamificationStore.calibrationSamples,
			repairQuests: gamificationStore.repairQuests,
			repairedQuestKeys: gamificationStore.repairedQuestKeys,
			revlogs: studyStore.revlogs,
			activityByDate: roadmapStore.activity,
			checks: roadmapStore.checks,
			notes: [...studyStore.notesByKey.values()],
			focusSessions: focusStore.sessions,
			persisted: this.toPersistedState()
		})
	);

	private toPersistedState(): VicePersistedState {
		return {
			version: 1,
			hudEnabled: this.hudEnabled,
			companionEnabled: this.companionEnabled,
			soundEnabled: this.soundEnabled,
			patrolMode: this.patrolMode,
			autoZenDuringFocus: this.autoZenDuringFocus,
			activeCompanionId: this.activeCompanionId,
			companionAnchor: this.companionAnchor,
			companionBondXp: this.companionBondXp,
			unlockedTrophyIds: this.unlockedTrophyIds,
			claimedHeistWeeks: this.claimedHeistWeeks,
			updatedAt: this.updatedAt
		};
	}

	init(): void {
		if (typeof window === 'undefined') return;
		this.reloadFromStorage();
		if (this.initialized) return;
		this.initialized = true;

		window.addEventListener('storage', (e) => {
			if (e.key === KEY_VICE) {
				this.reloadFromStorage();
			}
		});
		window.addEventListener('os:sync-restored', () => {
			this.reloadFromStorage();
		});
		window.addEventListener('os:vice-event', (e) => {
			const detail = (e as CustomEvent<Record<string, unknown>>).detail;
			if (!detail || typeof detail.type !== 'string') return;
			if (detail.type === 'theme_changed' && detail.theme === 'vice') {
				this.handleViceThemeActivated();
			} else if (detail.type === 'question_solved') {
				this.handleQuestionSolved();
			} else if (detail.type === 'focus_complete') {
				this.handleFocusCompleted(Number(detail.durationMs ?? 0));
			} else if (detail.type === 'note_saved') {
				this.handleNoteSaved();
			}
		});
	}

	reloadFromStorage(): void {
		const loaded = loadViceState();
		this.hudEnabled = loaded.hudEnabled;
		this.companionEnabled = loaded.companionEnabled;
		this.soundEnabled = loaded.soundEnabled;
		this.patrolMode = loaded.patrolMode;
		this.autoZenDuringFocus = loaded.autoZenDuringFocus;
		this.activeCompanionId = loaded.activeCompanionId;
		this.companionAnchor = loaded.companionAnchor;
		this.companionBondXp = loaded.companionBondXp;
		this.unlockedTrophyIds = loaded.unlockedTrophyIds;
		this.claimedHeistWeeks = loaded.claimedHeistWeeks;
		this.updatedAt = loaded.updatedAt;
	}

	private persist(): void {
		this.updatedAt = Date.now();
		storage.set(KEY_VICE, this.toPersistedState());
	}

	openHub(tab: ViceHubTab = 'heist'): void {
		this.hubTab = tab;
		this.hubOpen = true;
		this.radarOpen = false;
	}

	closeHub(): void {
		this.hubOpen = false;
	}

	toggleRadar(): void {
		this.radarOpen = !this.radarOpen;
	}

	setHudEnabled(enabled: boolean): void {
		this.hudEnabled = enabled;
		if (!enabled) this.radarOpen = false;
		this.persist();
	}

	toggleHud(): void {
		this.setHudEnabled(!this.hudEnabled);
	}

	setCompanionEnabled(enabled: boolean): void {
		this.companionEnabled = enabled;
		this.persist();
		if (enabled) {
			this.react('greeting', 'idle');
		}
	}

	toggleCompanion(): void {
		this.setCompanionEnabled(!this.companionEnabled);
	}

	setSoundEnabled(enabled: boolean): void {
		this.soundEnabled = enabled;
		this.persist();
		if (enabled) this.playChime('mission');
	}

	setPatrolMode(mode: CompanionPatrolMode): void {
		this.patrolMode = mode;
		this.persist();
	}

	setAutoZenDuringFocus(enabled: boolean): void {
		this.autoZenDuringFocus = enabled;
		this.persist();
	}

	setActiveCompanion(id: CompanionId): void {
		this.activeCompanionId = id;
		this.persist();
		if (this.companionEnabled) {
			this.react('greeting', 'celebrate');
		}
	}

	setCompanionAnchor(anchor: CompanionAnchor | null): void {
		this.companionAnchor = anchor ? sanitizeAnchor(anchor) : null;
		this.persist();
	}

	setActiveRecallBusy(busy: boolean): void {
		this.activeRecallBusy = busy;
	}

	pokeCompanion(): void {
		const keys: CompanionDialogueKey[] = ['idle_tip', 'greeting'];
		const key = keys[this.lineCursor % keys.length];
		this.react(key, 'idle');
	}

	private handleViceThemeActivated(): void {
		if (this.updatedAt === 0 && !this.hudEnabled && !this.companionEnabled) {
			this.hudEnabled = true;
			this.companionEnabled = true;
			this.persist();
			this.react('greeting', 'celebrate');
		}
	}

	private addBondXp(amount: number): void {
		if (amount <= 0) return;
		const id = this.activeCompanionId;
		const prev = this.companionBondXp[id] ?? 0;
		this.companionBondXp = { ...this.companionBondXp, [id]: prev + amount };
	}

	onReviewRecorded(sample: CalibrationSample | null, suspectOverride = false): void {
		if (sample?.suspectSpeed || suspectOverride) {
			this.react('suspect_speed', 'nudge');
			this.playChime('nudge');
			return;
		}
		this.addBondXp(sample ? 12 : 8);
		const snap = this.snapshot;
		if (sample && brierToCalibrationPoints(sample.brierScore) >= 75) {
			this.react('calibration_sniper', 'celebrate');
		} else if (snap.dailyContracts[0]?.completed && snap.verifiedStats.todayValidReviews === 3) {
			this.enqueueBanner({
				kicker: 'CONTRACT COMPLETE',
				title: 'The Opener Cleared',
				subtitle: '+$250 · +60 RP · ★1 Heat Lit',
				tone: 'mission'
			});
			this.react('opener_done', 'celebrate');
			this.playChime('mission');
		}
		this.syncMilestones();
	}

	handleQuestionSolved(): void {
		this.addBondXp(20);
		this.enqueueBanner({
			kicker: 'SCORE LOGGED',
			title: 'Question Solved',
			subtitle: '+$120 · +40 RP added to bankroll',
			tone: 'mission'
		});
		this.react('opener_done', 'celebrate');
		this.playChime('mission');
		this.syncMilestones();
	}

	handleFocusCompleted(durationMs: number): void {
		if (durationMs < 10 * 60_000) return;
		const mins = Math.round(durationMs / 60_000);
		this.addBondXp(25);
		this.enqueueBanner({
			kicker: 'MISSION PASSED',
			title: `${mins}m Focus Block Verified`,
			subtitle: `+$${150 + Math.max(0, mins - 10) * 5} · +${50 + Math.max(0, mins - 10) * 2} RP`,
			tone: 'mission'
		});
		this.react('focus_complete', 'celebrate');
		this.playChime('mission');
		this.syncMilestones();
	}

	handleNoteSaved(): void {
		this.addBondXp(10);
		this.react('note_saved', 'celebrate');
		this.syncMilestones();
	}

	syncMilestones(): void {
		const snap = this.snapshot;
		let changed = false;

		const newlyUnlocked = snap.trophies.filter(
			(t) => t.unlocked && !this.unlockedTrophyIds.includes(t.id)
		);
		if (newlyUnlocked.length > 0) {
			this.unlockedTrophyIds = [...this.unlockedTrophyIds, ...newlyUnlocked.map((t) => t.id)];
			changed = true;
			const first = newlyUnlocked[0];
			this.enqueueBanner({
				kicker: `${first.tier.toUpperCase()} TROPHY UNLOCKED`,
				title: first.title,
				subtitle: first.description,
				tone: 'trophy'
			});
			this.playChime('trophy');
		}

		if (
			snap.weeklyHeist.finaleUnlocked &&
			!this.claimedHeistWeeks.includes(snap.weeklyHeist.weekKey)
		) {
			this.claimedHeistWeeks = [...this.claimedHeistWeeks, snap.weeklyHeist.weekKey];
			changed = true;
			this.enqueueBanner({
				kicker: 'WEEKLY HEIST COMPLETE',
				title: snap.weeklyHeist.title,
				subtitle: `+$${HEIST_PAYOUT_CASH.toLocaleString()} · +${HEIST_PAYOUT_RP} RP`,
				tone: 'heist'
			});
			this.react('heist_finale', 'celebrate');
			this.playChime('trophy');
		}

		if (changed) {
			this.persist();
		} else {
			this.persist();
		}
	}

	react(key: CompanionDialogueKey, pose: CompanionPose): void {
		const profile = this.activeCompanion;
		const lines = profile.dialogue[key];
		const text = lines[this.lineCursor % lines.length];
		this.lineCursor += 1;

		this.companionPose = pose;
		this.companionSpeech = { id: this.seq++, text };

		clearTimeout(this.speechTimer);
		clearTimeout(this.poseTimer);
		this.speechTimer = setTimeout(() => {
			this.companionSpeech = null;
		}, 4800);
		this.poseTimer = setTimeout(() => {
			this.companionPose = 'idle';
		}, 3200);
	}

	dismissBanner(): void {
		clearTimeout(this.bannerTimer);
		const next = this.bannerQueue.shift() ?? null;
		this.currentBanner = next;
		if (next) {
			this.bannerTimer = setTimeout(() => this.dismissBanner(), 4200);
		}
	}

	private enqueueBanner(banner: Omit<ViceBanner, 'id'>): void {
		if (!this.hudEnabled && roadmapStore.resolvedTheme !== 'vice') return;
		const item: ViceBanner = { ...banner, id: this.seq++ };
		if (!this.currentBanner) {
			this.currentBanner = item;
			clearTimeout(this.bannerTimer);
			this.bannerTimer = setTimeout(() => this.dismissBanner(), 4200);
		} else if (this.bannerQueue.length < 4) {
			this.bannerQueue.push(item);
		}
	}

	private playChime(kind: 'mission' | 'trophy' | 'nudge'): void {
		if (!this.soundEnabled || typeof window === 'undefined') return;
		const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return;
		try {
			const ctx = new Ctx();
			const freqs =
				kind === 'trophy'
					? [523.25, 659.25, 783.99, 1046.5]
					: kind === 'mission'
						? [440, 554.37, 659.25]
						: [330, 261.63];
			freqs.forEach((freq, idx) => {
				const osc = ctx.createOscillator();
				const gain = ctx.createGain();
				osc.type = 'triangle';
				osc.frequency.value = freq;
				const start = ctx.currentTime + idx * 0.075;
				gain.gain.setValueAtTime(0.001, start);
				gain.gain.exponentialRampToValueAtTime(0.06, start + 0.02);
				gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
				osc.connect(gain);
				gain.connect(ctx.destination);
				osc.start(start);
				osc.stop(start + 0.25);
			});
			setTimeout(() => {
				void ctx.close().catch(() => {});
			}, 700);
		} catch {
			// Ignore Web Audio restrictions
		}
	}
}

export const viceStore = new ViceStore();
