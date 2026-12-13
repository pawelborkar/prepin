import { trackEvent } from '$lib/analytics/posthog';
import { brierToCalibrationPoints } from '$lib/gamification/calibration';
import { toLocalDateKey } from '$lib/gamification/commitment';
import type { CalibrationSample } from '$lib/gamification/types';
import {
	COMPANION_ORDER,
	COMPANIONS,
	resolveSpecialistForRoute
} from '$lib/gamification/viceCatalog';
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
	CompanionSquadMode,
	VicePersistedState,
	ViceSnapshot
} from '$lib/gamification/viceTypes';
import { focusStore } from '$lib/stores/focus.svelte';
import { gamificationStore } from '$lib/stores/gamification.svelte';
import { roadmapStore, storage } from '$lib/stores/roadmap.svelte';
import { studyStore } from '$lib/stores/study.svelte';
import { launchViceConfetti } from '$lib/utils/viceConfetti';

export const KEY_VICE = 'os_vice_v1';
const KEY_TRACKED_DAILY_CONTRACTS = 'prepin-vice-daily-contracts-v1';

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
		squadMode:
			raw.squadMode === 'solo' || raw.squadMode === 'duo' || raw.squadMode === 'rotate'
				? raw.squadMode
				: 'duo',
		autoTagIn: raw.autoTagIn !== false,
		autoZenDuringFocus: raw.autoZenDuringFocus !== false,
		activeCompanionId: isCompanionId(raw.activeCompanionId) ? raw.activeCompanionId : 'latina',
		secondaryCompanionId: isCompanionId(raw.secondaryCompanionId)
			? raw.secondaryCompanionId
			: 'european',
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
	squadMode = $state<CompanionSquadMode>('duo');
	autoTagIn = $state(true);
	autoZenDuringFocus = $state(true);
	activeCompanionId = $state<CompanionId>('latina');
	secondaryCompanionId = $state<CompanionId>('european');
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
	secondaryPose = $state<CompanionPose>('idle');
	companionSpeech = $state<{ id: number; text: string } | null>(null);
	secondarySpeech = $state<{ id: number; text: string } | null>(null);
	floatingBadge = $state<{ id: number; text: string; isSecondary: boolean } | null>(null);
	currentBanner = $state<ViceBanner | null>(null);

	private bannerQueue: ViceBanner[] = [];
	private bannerTimer: ReturnType<typeof setTimeout> | undefined;
	private speechTimer: ReturnType<typeof setTimeout> | undefined;
	private poseTimer: ReturnType<typeof setTimeout> | undefined;
	private secSpeechTimer: ReturnType<typeof setTimeout> | undefined;
	private secPoseTimer: ReturnType<typeof setTimeout> | undefined;
	private duoDelayTimer: ReturnType<typeof setTimeout> | undefined;
	private badgeTimer: ReturnType<typeof setTimeout> | undefined;
	private lastFistBumpAt = 0;
	private lastTaggedRoute = '';
	private seq = 1;
	private initialized = false;
	private lineCursor = 0;

	readonly activeCompanion = $derived<CompanionProfile>(COMPANIONS[this.activeCompanionId]);
	readonly secondaryCompanion = $derived<CompanionProfile>(
		COMPANIONS[
			this.secondaryCompanionId === this.activeCompanionId
				? COMPANION_ORDER[(COMPANION_ORDER.indexOf(this.activeCompanionId) + 1) % COMPANION_ORDER.length]
				: this.secondaryCompanionId
		]
	);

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
			squadMode: this.squadMode,
			autoTagIn: this.autoTagIn,
			autoZenDuringFocus: this.autoZenDuringFocus,
			activeCompanionId: this.activeCompanionId,
			secondaryCompanionId: this.secondaryCompanionId,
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
		this.squadMode = loaded.squadMode ?? 'duo';
		this.autoTagIn = loaded.autoTagIn !== false;
		this.autoZenDuringFocus = loaded.autoZenDuringFocus;
		this.activeCompanionId = loaded.activeCompanionId;
		this.secondaryCompanionId = loaded.secondaryCompanionId ?? 'european';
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

	toggleHub(tab: ViceHubTab = 'heist'): void {
		if (this.hubOpen) {
			this.closeHub();
		} else {
			this.openHub(tab);
		}
	}

	closeHub(): void {
		this.hubOpen = false;
	}

	toggleRadar(): void {
		this.radarOpen = !this.radarOpen;
	}

	setHudEnabled(enabled: boolean): void {
		if (this.hudEnabled === enabled) return;
		this.hudEnabled = enabled;
		if (!enabled) this.radarOpen = false;
		this.persist();
		trackEvent('vice_hud_toggled', { enabled });
	}

	toggleHud(): void {
		this.setHudEnabled(!this.hudEnabled);
	}

	setCompanionEnabled(enabled: boolean): void {
		if (this.companionEnabled === enabled) return;
		this.companionEnabled = enabled;
		this.persist();
		trackEvent('vice_companion_toggled', {
			enabled,
			active_companion_id: this.activeCompanionId,
			squad_mode: this.squadMode
		});
		if (enabled) {
			this.react('greeting', 'idle');
		}
	}

	toggleCompanion(): void {
		this.setCompanionEnabled(!this.companionEnabled);
	}

	setSoundEnabled(enabled: boolean): void {
		if (this.soundEnabled === enabled) return;
		this.soundEnabled = enabled;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'sound_enabled', value: enabled });
		if (enabled) this.playChime('mission');
	}

	setPatrolMode(mode: CompanionPatrolMode): void {
		if (this.patrolMode === mode) return;
		this.patrolMode = mode;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'patrol_mode', value: mode });
	}

	setSquadMode(mode: CompanionSquadMode): void {
		if (this.squadMode === mode) return;
		this.squadMode = mode;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'squad_mode', value: mode });
	}

	cycleCompanion(delta: 1 | -1 = 1): void {
		const idx = COMPANION_ORDER.indexOf(this.activeCompanionId);
		const nextIdx = (idx + delta + COMPANION_ORDER.length) % COMPANION_ORDER.length;
		this.setActiveCompanion(COMPANION_ORDER[nextIdx]);
	}

	setSecondaryCompanion(id: CompanionId): void {
		if (this.secondaryCompanionId === id) return;
		this.secondaryCompanionId = id;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'secondary_companion', value: id });
	}

	setAutoZenDuringFocus(enabled: boolean): void {
		if (this.autoZenDuringFocus === enabled) return;
		this.autoZenDuringFocus = enabled;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'auto_zen_during_focus', value: enabled });
	}

	setAutoTagIn(enabled: boolean): void {
		if (this.autoTagIn === enabled) return;
		this.autoTagIn = enabled;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'auto_tag_in', value: enabled });
	}

	setActiveCompanion(id: CompanionId): void {
		if (this.activeCompanionId === id) return;
		this.activeCompanionId = id;
		this.persist();
		trackEvent('vice_settings_changed', { setting: 'active_companion', value: id });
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

	fistBump(isSecondary = false): void {
		const target = isSecondary ? this.secondaryCompanion : this.activeCompanion;
		const now = Date.now();
		const canGrantXp = now - this.lastFistBumpAt >= 25_000;

		if (canGrantXp) {
			this.lastFistBumpAt = now;
			const prev = this.companionBondXp[target.id] ?? 0;
			this.companionBondXp = { ...this.companionBondXp, [target.id]: prev + 5 };
			this.persist();
		}

		const badgeText = canGrantXp ? `+5 Bond XP · Respect +` : `${target.codename} hyped!`;
		this.floatingBadge = { id: this.seq++, text: badgeText, isSecondary };
		clearTimeout(this.badgeTimer);
		this.badgeTimer = setTimeout(() => {
			this.floatingBadge = null;
		}, 1900);

		if (isSecondary) {
			this.saySecondary(
				target.duoReplies[this.lineCursor % target.duoReplies.length],
				'celebrate'
			);
		} else {
			this.react('greeting', 'celebrate');
		}
		this.playChime('mission', target.id);
		launchViceConfetti({ xRatio: isSecondary ? 0.14 : 0.85, yRatio: 0.65, count: 28 });
	}

	handleRouteVisit(pathname: string): void {
		if (!this.autoTagIn || !this.companionEnabled) return;
		if (!pathname || pathname === this.lastTaggedRoute) return;
		this.lastTaggedRoute = pathname;

		const specialist = resolveSpecialistForRoute(pathname);
		if (!specialist) return;

		if (this.squadMode === 'duo') {
			if (specialist !== this.activeCompanionId && specialist !== this.secondaryCompanionId) {
				this.secondaryCompanionId = specialist;
				this.persist();
				this.saySecondary(COMPANIONS[specialist].tagInLine, 'nudge');
			}
		} else if (specialist !== this.activeCompanionId) {
			this.activeCompanionId = specialist;
			this.persist();
			this.sayPrimary(COMPANIONS[specialist].tagInLine, 'nudge');
		}
	}

	private handleViceThemeActivated(): void {
		if (this.updatedAt === 0 && !this.hudEnabled && !this.companionEnabled) {
			this.hudEnabled = true;
			this.companionEnabled = true;
			this.persist();
			trackEvent('vice_hud_toggled', { enabled: true, source: 'vice_theme_auto' });
			trackEvent('vice_companion_toggled', {
				enabled: true,
				active_companion_id: this.activeCompanionId,
				squad_mode: this.squadMode,
				source: 'vice_theme_auto'
			});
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
			this.react('opener_done', 'celebrate', true);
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
		this.react('opener_done', 'celebrate', true);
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
		this.react('focus_complete', 'celebrate', true);
		this.playChime('mission');
		launchViceConfetti({ count: 52 });
		this.syncMilestones();
	}

	handleNoteSaved(): void {
		this.addBondXp(10);
		this.react('note_saved', 'celebrate');
		this.syncMilestones();
	}

	private trackCompletedDailyContracts(snap: ViceSnapshot): void {
		if (typeof window === 'undefined') return;
		const todayKey = toLocalDateKey(new Date());
		let recordedIds: string[] = [];
		try {
			const raw = window.localStorage.getItem(KEY_TRACKED_DAILY_CONTRACTS);
			if (raw) {
				const parsed = JSON.parse(raw) as { dateKey?: string; ids?: unknown };
				if (parsed?.dateKey === todayKey && Array.isArray(parsed.ids)) {
					recordedIds = parsed.ids.filter((x): x is string => typeof x === 'string');
				}
			}
		} catch {
			// Ignore storage errors
		}
		const newlyCompleted = snap.dailyContracts.filter(
			(c) => c.completed && !recordedIds.includes(c.id)
		);
		if (newlyCompleted.length === 0) return;

		const nextIds = [...new Set([...recordedIds, ...newlyCompleted.map((c) => c.id)])];
		try {
			window.localStorage.setItem(
				KEY_TRACKED_DAILY_CONTRACTS,
				JSON.stringify({ dateKey: todayKey, ids: nextIds })
			);
		} catch {
			// Ignore storage errors
		}
		for (const contract of newlyCompleted) {
			trackEvent('vice_daily_contract_completed', {
				contract_id: contract.id,
				title: contract.title,
				reward_cash: contract.rewardCash,
				reward_rp: contract.rewardRp
			});
		}
	}

	syncMilestones(): void {
		const snap = this.snapshot;
		this.trackCompletedDailyContracts(snap);

		const newlyUnlocked = snap.trophies.filter(
			(t) => t.unlocked && !this.unlockedTrophyIds.includes(t.id)
		);
		if (newlyUnlocked.length > 0) {
			this.unlockedTrophyIds = [...this.unlockedTrophyIds, ...newlyUnlocked.map((t) => t.id)];
			for (const trophy of newlyUnlocked) {
				trackEvent('vice_trophy_unlocked', {
					trophy_id: trophy.id,
					title: trophy.title,
					tier: trophy.tier,
					category: trophy.category
				});
			}
			const first = newlyUnlocked[0];
			this.enqueueBanner({
				kicker: `${first.tier.toUpperCase()} TROPHY UNLOCKED`,
				title: first.title,
				subtitle: first.description,
				tone: 'trophy'
			});
			this.playChime('trophy');
			launchViceConfetti({ count: 60 });
		}

		if (
			snap.weeklyHeist.finaleUnlocked &&
			!this.claimedHeistWeeks.includes(snap.weeklyHeist.weekKey)
		) {
			this.claimedHeistWeeks = [...this.claimedHeistWeeks, snap.weeklyHeist.weekKey];
			trackEvent('vice_heist_claimed', {
				week_key: snap.weeklyHeist.weekKey,
				title: snap.weeklyHeist.title,
				payout_cash: HEIST_PAYOUT_CASH,
				payout_rp: HEIST_PAYOUT_RP
			});
			this.enqueueBanner({
				kicker: 'WEEKLY HEIST COMPLETE',
				title: snap.weeklyHeist.title,
				subtitle: `+$${HEIST_PAYOUT_CASH.toLocaleString()} · +${HEIST_PAYOUT_RP} RP`,
				tone: 'heist'
			});
			this.react('heist_finale', 'celebrate', true);
			this.playChime('trophy');
			launchViceConfetti({ count: 72 });
		}

		this.persist();
	}

	react(key: CompanionDialogueKey, pose: CompanionPose, withDuoCrossTalk = false): void {
		const profile = this.activeCompanion;
		const lines = profile.dialogue[key];
		const text = lines[this.lineCursor % lines.length];
		this.lineCursor += 1;
		this.sayPrimary(text, pose);

		if (withDuoCrossTalk && this.squadMode === 'duo' && this.companionEnabled) {
			clearTimeout(this.duoDelayTimer);
			this.duoDelayTimer = setTimeout(() => {
				const co = this.secondaryCompanion;
				const reply = co.duoReplies[this.lineCursor % co.duoReplies.length];
				this.lineCursor += 1;
				this.saySecondary(reply, 'celebrate');
			}, 1350);
		}
	}

	private sayPrimary(text: string, pose: CompanionPose): void {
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

	private saySecondary(text: string, pose: CompanionPose): void {
		this.secondaryPose = pose;
		this.secondarySpeech = { id: this.seq++, text };
		clearTimeout(this.secSpeechTimer);
		clearTimeout(this.secPoseTimer);
		this.secSpeechTimer = setTimeout(() => {
			this.secondarySpeech = null;
		}, 4500);
		this.secPoseTimer = setTimeout(() => {
			this.secondaryPose = 'idle';
		}, 3000);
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

	private playChime(kind: 'mission' | 'trophy' | 'nudge', companionId?: CompanionId): void {
		if (!this.soundEnabled || typeof window === 'undefined') return;
		const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return;
		try {
			const ctx = new Ctx();
			const motif = COMPANIONS[companionId ?? this.activeCompanionId].audioNotes;
			const freqs =
				kind === 'trophy'
					? [...motif, motif[2] * 1.25]
					: kind === 'mission'
						? [...motif]
						: [motif[1], motif[0] * 0.85];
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
