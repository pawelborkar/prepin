import { trackEvent } from '$lib/analytics/posthog';
import { getStudyDB, type FocusSessionRecord } from '$lib/db/dexie';
import {
	buildPomodoroEmbedUrl,
	buildPomodoroSetConfigMessage,
	clampBreakMinutes,
	clampFocusMinutes,
	clampLongBreakMinutes,
	computeSessionQuality,
	formatCountdown,
	isPomodoroAccent,
	isPomodoroSurface,
	normalizeEmbedConfig,
	parsePomodoroEmbedMessage,
	POMODORO_EMBED_ORIGIN,
	type PomodoroAccent,
	type PomodoroCommand,
	type PomodoroEmbedConfig,
	type PomodoroSurface,
	type PomodoroTheme,
	type PrepinFocusContext,
	type TimerMode
} from '$lib/focus/protocol';
import type { ResolvedTheme } from '$lib/gamification/viceTypes';
import { roadmapStore } from '$lib/stores/roadmap.svelte';

const ACTIVE_STATE_STORAGE_KEY = 'prepin-active-focus-v1';
const CONFIG_STORAGE_KEY = 'prepin-focus-config-v1';

export type ConflictResolution = 'save-and-switch' | 'discard-and-switch' | 'keep';

interface PersistedFocusConfig {
	accent: PomodoroAccent;
	surface: PomodoroSurface;
	focusMinutes: number;
	shortBreakMinutes: number;
	longBreakMinutes: number;
	showTasks: boolean;
	enableSounds: boolean;
}

interface PersistedActiveState {
	context: PrepinFocusContext | null;
	mode: TimerMode;
	durationMs: number;
	remainingMs: number;
	startedAt: number | null;
	endAtMs: number | null;
	isActive: boolean;
	distractions: number;
	sessionId: string | null;
	focusMinutes: number;
	shortBreakMinutes: number;
	longBreakMinutes: number;
}

function makeSessionId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `prepin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

class FocusStore {
	sessions = $state<FocusSessionRecord[]>([]);
	loaded = $state(false);

	activeContext = $state<PrepinFocusContext | null>(null);
	pendingContext = $state<PrepinFocusContext | null>(null);

	dockVisible = $state(false);
	dockExpanded = $state(false);
	embedReady = $state(false);
	embedLoadFailed = $state(false);

	focusMinutes = $state(25);
	shortBreakMinutes = $state(5);
	longBreakMinutes = $state(15);
	accent = $state<PomodoroAccent>('rose');
	surface = $state<PomodoroSurface>('transparent');
	showTasks = $state(true);
	enableSounds = $state(true);
	bootEmbedUrl = $state<string | null>(null);

	mode = $state<TimerMode>('focus');
	isActive = $state(false);
	durationMs = $state(25 * 60_000);
	remainingMs = $state(25 * 60_000);
	startedAt = $state<number | null>(null);
	distractions = $state(0);
	sessionId = $state<string | null>(null);

	private endAtMs: number | null = null;
	private tickTimer: ReturnType<typeof setInterval> | null = null;
	private initialized = false;
	private loadPromise: Promise<void> | null = null;
	private iframeEl: HTMLIFrameElement | null = null;
	private messageHandler: ((e: MessageEvent) => void) | null = null;

	readonly conflictModalOpen = $derived(this.pendingContext !== null);
	readonly formattedRemaining = $derived(formatCountdown(this.remainingMs));
	readonly elapsedMs = $derived(Math.max(0, this.durationMs - this.remainingMs));
	readonly hasActiveOrPausedWork = $derived(
		Boolean(this.activeContext && (this.isActive || this.elapsedMs >= 1000))
	);
	readonly progressPct = $derived(
		this.durationMs > 0
			? Math.min(100, Math.max(0, Math.round(((this.durationMs - this.remainingMs) / this.durationMs) * 100)))
			: 0
	);

	getEmbedConfig(themeOverride?: ResolvedTheme): PomodoroEmbedConfig {
		const resolved = themeOverride ?? roadmapStore.resolvedTheme;
		const embedTheme: PomodoroTheme = resolved === 'light' ? 'light' : 'dark';
		return normalizeEmbedConfig({
			theme: embedTheme,
			accent: this.accent,
			surface: this.surface,
			focusMinutes: this.focusMinutes,
			shortBreakMinutes: this.shortBreakMinutes,
			longBreakMinutes: this.longBreakMinutes,
			showTasks: this.showTasks,
			enableSounds: this.enableSounds,
			hideEmbedButton: true
		});
	}

	buildCurrentEmbedUrl(themeOverride?: ResolvedTheme): string {
		return buildPomodoroEmbedUrl(this.activeContext, this.getEmbedConfig(themeOverride));
	}

	ensureBootEmbedUrl(themeOverride?: ResolvedTheme): string {
		if (!this.bootEmbedUrl) {
			this.bootEmbedUrl = this.buildCurrentEmbedUrl(themeOverride);
		}
		return this.bootEmbedUrl;
	}

	getOrInitBootEmbedUrl(themeOverride?: ResolvedTheme): string {
		return this.bootEmbedUrl ?? this.buildCurrentEmbedUrl(themeOverride);
	}

	syncConfigToEmbed(themeOverride?: ResolvedTheme): void {
		if (!this.embedReady) return;
		this.postToEmbed(buildPomodoroSetConfigMessage(this.getEmbedConfig(themeOverride)));
	}

	readonly focusSessionsOnly = $derived(
		this.sessions.filter((s) => s.mode === 'focus' && s.durationMs > 0)
	);

	readonly totalFocusMs = $derived(
		this.focusSessionsOnly.reduce((sum, s) => sum + s.durationMs, 0)
	);

	readonly totalFocusMsByQuestion = $derived.by(() => {
		const map = new Map<string, number>();
		for (const s of this.focusSessionsOnly) {
			if (!s.questionKey) continue;
			map.set(s.questionKey, (map.get(s.questionKey) ?? 0) + s.durationMs);
		}
		return map;
	});

	readonly totalFocusMsByTopic = $derived.by(() => {
		const map = new Map<string, number>();
		for (const s of this.focusSessionsOnly) {
			map.set(s.topicId, (map.get(s.topicId) ?? 0) + s.durationMs);
		}
		return map;
	});

	readonly totalFocusMsByTask = $derived.by(() => {
		const map = new Map<string, number>();
		for (const s of this.focusSessionsOnly) {
			map.set(s.taskId, (map.get(s.taskId) ?? 0) + s.durationMs);
		}
		return map;
	});

	async ensureLoaded(): Promise<void> {
		if (this.loaded) return;
		if (this.loadPromise) return this.loadPromise;
		this.loadPromise = this.reloadSessions();
		return this.loadPromise;
	}

	async reloadSessions(): Promise<void> {
		const db = getStudyDB();
		if (!db) {
			this.loaded = true;
			return;
		}
		try {
			const rows = await db.focusSessions.orderBy('completedAt').reverse().toArray();
			this.sessions = rows;
		} catch {
			this.sessions = [];
		}
		this.loaded = true;
	}

	init(): void {
		if (typeof window === 'undefined' || this.initialized) return;
		this.initialized = true;
		void this.ensureLoaded();
		this.restoreConfig();
		this.restoreActiveState();
		if (this.dockVisible) {
			this.ensureBootEmbedUrl();
		}

		this.messageHandler = (event: MessageEvent) => {
			const parsed = parsePomodoroEmbedMessage(event);
			if (!parsed) return;

			if (parsed.type === 'POMODORO_READY') {
				this.embedReady = true;
				this.embedLoadFailed = false;
				this.syncConfigToEmbed();
				if (this.activeContext) {
					this.postToEmbed({
						type: 'POMODORO_SET_CONTEXT',
						version: 1,
						payload: {
							source: 'prepin',
							category: this.activeContext.topicLabel,
							taskTitle: this.activeContext.taskLabel,
							externalId: this.activeContext.taskId,
							meta: this.activeContext
						}
					});
				}
				return;
			}

			if (parsed.type === 'POMODORO_STATE_CHANGE') {
				this.embedReady = true;
				this.mode = parsed.payload.mode;
				this.durationMs = parsed.payload.durationMs;
				this.remainingMs = parsed.payload.remainingMs;
				this.startedAt = parsed.payload.startedAt;
				this.distractions = parsed.payload.distractions;
				this.isActive = parsed.payload.isActive;
				this.endAtMs = parsed.payload.isActive ? Date.now() + parsed.payload.remainingMs : null;
				this.syncTickLoop();
				this.persistActiveState();
				return;
			}

			if (parsed.type === 'POMODORO_SESSION_COMPLETED') {
				const p = parsed.payload;
				const ctx = this.resolveContextFromEmbedPayload(p.meta, p.externalId, p.category);
				void this.recordSession({
					sessionId: p.sessionId,
					source: 'pomodoro.in',
					mode: p.mode,
					durationMs: p.durationMs,
					startedAt: p.startedAt,
					completedAt: p.completedAt,
					completed: p.completed,
					distractions: p.distractions,
					qualityScore: p.qualityScore ?? computeSessionQuality(p.durationMs, p.distractions),
					trackGroup: ctx.trackGroup,
					topicId: ctx.topicId,
					topicLabel: ctx.topicLabel,
					questionKey: ctx.questionKey,
					questionTitle: ctx.questionTitle,
					taskId: ctx.taskId,
					taskKind: ctx.taskKind,
					taskLabel: ctx.taskLabel,
					updatedAt: Date.now()
				});
			}
		};

		window.addEventListener('message', this.messageHandler);
	}

	destroy(): void {
		this.stopTickLoop();
		if (typeof window !== 'undefined' && this.messageHandler) {
			window.removeEventListener('message', this.messageHandler);
			this.messageHandler = null;
		}
		this.initialized = false;
	}

	registerIframe(el: HTMLIFrameElement | null): void {
		this.iframeEl = el;
	}

	markEmbedLoaded(): void {
		const wasFailed = this.embedLoadFailed;
		this.embedLoadFailed = false;
		if (wasFailed) {
			trackEvent('focus_embed_status', { status: 'recovered' });
		}
	}

	markEmbedFailed(): void {
		this.embedLoadFailed = true;
		this.embedReady = false;
		trackEvent('focus_embed_status', { status: 'load_failed' });
	}

	getQuestionFocusMs(questionKey: string): number {
		return this.totalFocusMsByQuestion.get(questionKey) ?? 0;
	}

	getTopicFocusMs(topicId: string): number {
		return this.totalFocusMsByTopic.get(topicId) ?? 0;
	}

	getTaskFocusMs(taskId: string): number {
		return this.totalFocusMsByTask.get(taskId) ?? 0;
	}

	isContextActive(taskId: string): boolean {
		return this.activeContext?.taskId === taskId && (this.isActive || this.elapsedMs >= 1000);
	}

	/**
	 * Requests starting a focus timer for a specific topic, question, or task.
	 * If a different session is already running or has elapsed time, opens the
	 * 3-option conflict modal (Save & Switch, Discard & Switch, Keep Running).
	 */
	requestFocus(
		context: PrepinFocusContext,
		opts?: { expandDock?: boolean; autoStart?: boolean }
	): void {
		trackEvent('focus_timer_requested', {
			topic_id: context.topicId,
			topic_label: context.topicLabel,
			track_group: context.trackGroup,
			task_kind: context.taskKind,
			has_question: Boolean(context.questionKey),
			question_key: context.questionKey ?? null
		});
		if (
			this.activeContext &&
			this.activeContext.taskId !== context.taskId &&
			this.hasActiveOrPausedWork
		) {
			this.pendingContext = context;
			trackEvent('focus_conflict_modal_shown', {
				current_task_kind: this.activeContext.taskKind,
				next_task_kind: context.taskKind,
				elapsed_ms: this.elapsedMs
			});
			return;
		}

		const sameContext = this.activeContext?.taskId === context.taskId;
		this.activateContext(context, {
			expandDock: opts?.expandDock ?? true,
			autoStart: opts?.autoStart ?? !sameContext
		});
	}

	async resolveConflict(choice: ConflictResolution): Promise<void> {
		const next = this.pendingContext;
		this.pendingContext = null;
		if (!next) return;
		trackEvent('focus_conflict_resolved', {
			resolution: choice,
			elapsed_ms: this.elapsedMs,
			next_task_kind: next.taskKind
		});
		if (choice === 'keep') return;

		if (choice === 'save-and-switch') {
			await this.saveCurrentSession({ completed: false, notifyEmbed: true });
		} else {
			this.discardCurrentSession({ notifyEmbed: true });
		}

		this.activateContext(next, { expandDock: this.dockExpanded, autoStart: true });
	}

	openDock(expanded = true): void {
		this.ensureBootEmbedUrl();
		this.dockVisible = true;
		this.dockExpanded = expanded;
		trackEvent('focus_dock_opened', { expanded });
	}

	toggleDockExpanded(): void {
		this.ensureBootEmbedUrl();
		this.dockVisible = true;
		this.dockExpanded = !this.dockExpanded;
		trackEvent('focus_dock_toggled', { expanded: this.dockExpanded });
	}

	hideDock(): void {
		this.dockExpanded = false;
		if (!this.hasActiveOrPausedWork) {
			this.dockVisible = false;
		}
	}

	setDurationMinutes(mode: TimerMode, minutes: number): void {
		const clamped =
			mode === 'focus'
				? clampFocusMinutes(minutes)
				: mode === 'shortBreak'
					? clampBreakMinutes(minutes)
					: clampLongBreakMinutes(minutes);
		if (mode === 'focus') this.focusMinutes = clamped;
		else if (mode === 'shortBreak') this.shortBreakMinutes = clamped;
		else this.longBreakMinutes = clamped;

		if (!this.isActive && this.mode === mode) {
			this.durationMs = clamped * 60_000;
			this.remainingMs = this.durationMs;
			this.persistActiveState();
		}
		this.persistConfig();
		this.syncConfigToEmbed();
		trackEvent('focus_customizer_changed', { setting: `${mode}_minutes`, value: clamped });
	}

	setAccent(next: PomodoroAccent): void {
		if (!isPomodoroAccent(next) || this.accent === next) return;
		this.accent = next;
		this.persistConfig();
		this.syncConfigToEmbed();
		trackEvent('focus_customizer_changed', { setting: 'accent', value: next });
	}

	setSurface(next: PomodoroSurface): void {
		if (!isPomodoroSurface(next) || this.surface === next) return;
		this.surface = next;
		this.persistConfig();
		this.syncConfigToEmbed();
		trackEvent('focus_customizer_changed', { setting: 'surface', value: next });
	}

	setShowTasks(enabled: boolean): void {
		if (this.showTasks === enabled) return;
		this.showTasks = enabled;
		this.persistConfig();
		this.syncConfigToEmbed();
		trackEvent('focus_customizer_changed', { setting: 'show_tasks', value: enabled });
	}

	setEnableSounds(enabled: boolean): void {
		if (this.enableSounds === enabled) return;
		this.enableSounds = enabled;
		this.persistConfig();
		this.syncConfigToEmbed();
		trackEvent('focus_customizer_changed', { setting: 'enable_sounds', value: enabled });
	}

	resetConfigDefaults(): void {
		this.accent = 'rose';
		this.surface = 'transparent';
		this.showTasks = true;
		this.enableSounds = true;
		this.setDurationMinutes('focus', 25);
		this.setDurationMinutes('shortBreak', 5);
		this.setDurationMinutes('longBreak', 15);
		trackEvent('focus_customizer_changed', { setting: 'reset_defaults', value: true });
	}

	switchMode(nextMode: TimerMode): void {
		if (this.isActive) return;
		this.mode = nextMode;
		const mins =
			nextMode === 'focus'
				? this.focusMinutes
				: nextMode === 'shortBreak'
					? this.shortBreakMinutes
					: this.longBreakMinutes;
		this.durationMs = mins * 60_000;
		this.remainingMs = this.durationMs;
		this.startedAt = null;
		this.endAtMs = null;
		this.distractions = 0;
		this.sessionId = null;
		this.persistActiveState();
	}

	togglePlayPause(): void {
		if (this.isActive) {
			this.pauseTimer();
		} else {
			this.startTimer();
		}
	}

	startTimer(): void {
		if (this.isActive) return;
		const now = Date.now();
		if (this.remainingMs <= 0) {
			this.remainingMs = this.durationMs;
		}
		if (!this.startedAt) this.startedAt = now;
		if (!this.sessionId) this.sessionId = makeSessionId();
		this.isActive = true;
		this.endAtMs = now + this.remainingMs;
		this.ensureBootEmbedUrl();
		this.dockVisible = true;
		this.syncTickLoop();
		this.persistActiveState();
		this.sendCommand('start');
		trackEvent('focus_timer_started', {
			mode: this.mode,
			duration_minutes: Math.round(this.durationMs / 60_000),
			topic_id: this.activeContext?.topicId ?? 'general',
			track_group: this.activeContext?.trackGroup ?? null,
			task_kind: this.activeContext?.taskKind ?? null,
			has_question: Boolean(this.activeContext?.questionKey)
		});
	}

	pauseTimer(): void {
		if (!this.isActive) return;
		this.recomputeRemaining();
		this.isActive = false;
		this.endAtMs = null;
		this.syncTickLoop();
		this.persistActiveState();
		this.sendCommand('pause');
		trackEvent('focus_timer_paused', {
			mode: this.mode,
			elapsed_ms: this.elapsedMs,
			remaining_ms: this.remainingMs,
			topic_id: this.activeContext?.topicId ?? 'general'
		});
	}

	logDistraction(): void {
		if (!this.activeContext && !this.isActive) return;
		this.distractions += 1;
		this.persistActiveState();
		this.sendCommand('log-distraction');
		trackEvent('focus_distraction_logged', {
			distractions_count: this.distractions,
			mode: this.mode,
			topic_id: this.activeContext?.topicId ?? 'general'
		});
	}

	async saveAndFinishCurrent(): Promise<boolean> {
		const saved = await this.saveCurrentSession({ completed: false, notifyEmbed: true });
		if (saved) {
			roadmapStore.showToast(`Saved ${saved.taskLabel} focus session`);
		}
		return Boolean(saved);
	}

	discardCurrentSession(opts?: { notifyEmbed?: boolean }): void {
		const hadElapsed = this.elapsedMs;
		const prevMode = this.mode;
		const prevCtx = this.activeContext;
		this.isActive = false;
		this.endAtMs = null;
		this.startedAt = null;
		this.distractions = 0;
		this.sessionId = null;
		this.remainingMs = this.durationMs;
		this.syncTickLoop();
		this.persistActiveState();
		if (opts?.notifyEmbed) {
			this.sendCommand('discard');
		}
		if (hadElapsed >= 1000) {
			trackEvent('focus_session_discarded', {
				mode: prevMode,
				elapsed_ms: hadElapsed,
				topic_id: prevCtx?.topicId ?? 'general',
				task_kind: prevCtx?.taskKind ?? null
			});
		}
	}

	private activateContext(
		context: PrepinFocusContext,
		opts: { expandDock: boolean; autoStart: boolean }
	): void {
		this.activeContext = context;
		this.ensureBootEmbedUrl();
		this.dockVisible = true;
		if (opts.expandDock) this.dockExpanded = true;

		if (this.embedReady) {
			this.postToEmbed({
				type: 'POMODORO_SET_CONTEXT',
				version: 1,
				payload: {
					source: 'prepin',
					category: context.topicLabel,
					taskTitle: context.taskLabel,
					externalId: context.taskId,
					meta: context
				}
			});
		}

		if (opts.autoStart && !this.isActive) {
			this.mode = 'focus';
			this.durationMs = this.focusMinutes * 60_000;
			this.remainingMs = this.durationMs;
			this.startedAt = null;
			this.distractions = 0;
			this.sessionId = makeSessionId();
			this.startTimer();
		} else {
			this.persistActiveState();
		}
	}

	private async saveCurrentSession(opts: {
		completed: boolean;
		notifyEmbed: boolean;
	}): Promise<FocusSessionRecord | null> {
		this.recomputeRemaining();
		const elapsed = this.elapsedMs;
		const ctx = this.activeContext;
		const sid = this.sessionId ?? makeSessionId();
		const started = this.startedAt ?? Date.now() - elapsed;
		const completedAt = Date.now();
		const distractions = this.distractions;
		const mode = this.mode;

		if (opts.notifyEmbed && this.embedReady) {
			this.sendCommand('save-and-reset');
		}

		this.isActive = false;
		this.endAtMs = null;
		this.startedAt = null;
		this.distractions = 0;
		this.sessionId = null;
		this.remainingMs = this.durationMs;
		this.syncTickLoop();
		this.persistActiveState();

		if (!ctx || elapsed < 1000) return null;

		const record: FocusSessionRecord = {
			sessionId: sid,
			source: this.embedReady ? 'pomodoro.in' : 'prepin-local',
			mode,
			durationMs: elapsed,
			startedAt: started,
			completedAt,
			completed: opts.completed,
			distractions,
			qualityScore: computeSessionQuality(elapsed, distractions),
			trackGroup: ctx.trackGroup,
			topicId: ctx.topicId,
			topicLabel: ctx.topicLabel,
			questionKey: ctx.questionKey,
			questionTitle: ctx.questionTitle,
			taskId: ctx.taskId,
			taskKind: ctx.taskKind,
			taskLabel: ctx.taskLabel,
			updatedAt: completedAt
		};

		await this.recordSession(record);
		return record;
	}

	async recordSession(record: FocusSessionRecord): Promise<void> {
		await this.ensureLoaded();
		if (this.sessions.some((s) => s.sessionId === record.sessionId)) return;

		this.sessions = [record, ...this.sessions];
		const db = getStudyDB();
		if (db) {
			await db.focusSessions.put(record);
		}
		trackEvent(record.completed ? 'focus_session_completed' : 'focus_session_saved_early', {
			source: record.source,
			mode: record.mode,
			duration_ms: record.durationMs,
			duration_minutes: Math.round((record.durationMs / 60_000) * 10) / 10,
			completed: record.completed,
			distractions: record.distractions,
			quality_score: record.qualityScore,
			track_group: record.trackGroup,
			topic_id: record.topicId,
			task_kind: record.taskKind,
			has_question: Boolean(record.questionKey)
		});
		if (typeof window !== 'undefined' && record.mode === 'focus' && record.durationMs >= 10 * 60_000) {
			window.dispatchEvent(
				new CustomEvent('os:vice-event', {
					detail: { type: 'focus_complete', durationMs: record.durationMs, taskLabel: record.taskLabel }
				})
			);
		}
	}

	private resolveContextFromEmbedPayload(
		meta: Partial<PrepinFocusContext> | null | undefined,
		externalId: string | null | undefined,
		category: string
	): PrepinFocusContext {
		if (meta?.topicId && meta?.taskId && meta?.taskKind && meta?.trackGroup) {
			return {
				source: 'prepin',
				trackGroup: meta.trackGroup,
				topicId: meta.topicId,
				topicLabel: meta.topicLabel || category || meta.topicId,
				questionKey: meta.questionKey,
				questionTitle: meta.questionTitle,
				taskId: meta.taskId,
				taskKind: meta.taskKind,
				taskLabel: meta.taskLabel || meta.questionTitle || meta.taskId
			};
		}
		if (this.activeContext && (!externalId || externalId === this.activeContext.taskId)) {
			return this.activeContext;
		}
		const topicLabel = category || 'General';
		const topicId = topicLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
		return {
			source: 'prepin',
			trackGroup: 'frontend',
			topicId,
			topicLabel,
			taskId: externalId || `embed:${topicId}`,
			taskKind: 'solve',
			taskLabel: topicLabel
		};
	}

	private sendCommand(command: PomodoroCommand): void {
		if (!this.embedReady) return;
		this.postToEmbed({ type: 'POMODORO_COMMAND', version: 1, command });
	}

	private postToEmbed(message: unknown): void {
		const win = this.iframeEl?.contentWindow;
		if (!win) return;
		try {
			win.postMessage(message, POMODORO_EMBED_ORIGIN);
		} catch {
			// Ignore cross-origin frame teardown errors
		}
	}

	private recomputeRemaining(): void {
		if (!this.isActive || this.endAtMs === null) return;
		this.remainingMs = Math.max(0, this.endAtMs - Date.now());
	}

	private syncTickLoop(): void {
		if (this.isActive) {
			if (this.tickTimer !== null) return;
			this.tickTimer = setInterval(() => {
				this.recomputeRemaining();
				if (this.remainingMs <= 0 && this.isActive) {
					void this.handleCountdownCompleted();
				}
			}, 500);
		} else {
			this.stopTickLoop();
		}
	}

	private stopTickLoop(): void {
		if (this.tickTimer !== null) {
			clearInterval(this.tickTimer);
			this.tickTimer = null;
		}
	}

	private async handleCountdownCompleted(): Promise<void> {
		const completedMode = this.mode;
		const saved = await this.saveCurrentSession({ completed: true, notifyEmbed: false });
		if (completedMode === 'focus') {
			roadmapStore.showToast(
				saved
					? `Pomodoro complete · Logged ${Math.round(saved.durationMs / 60_000)}m on ${saved.taskLabel}`
					: 'Focus session complete!'
			);
		} else {
			roadmapStore.showToast('Break complete — ready for next focus block');
		}
	}

	private persistConfig(): void {
		if (typeof window === 'undefined') return;
		try {
			const cfg: PersistedFocusConfig = {
				accent: this.accent,
				surface: this.surface,
				focusMinutes: this.focusMinutes,
				shortBreakMinutes: this.shortBreakMinutes,
				longBreakMinutes: this.longBreakMinutes,
				showTasks: this.showTasks,
				enableSounds: this.enableSounds
			};
			window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
		} catch {
			// Ignore storage quota errors
		}
	}

	private restoreConfig(): void {
		if (typeof window === 'undefined') return;
		try {
			const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as Partial<PersistedFocusConfig>;
			if (isPomodoroAccent(parsed.accent)) this.accent = parsed.accent;
			if (isPomodoroSurface(parsed.surface)) this.surface = parsed.surface;
			if (typeof parsed.focusMinutes === 'number') {
				this.focusMinutes = clampFocusMinutes(parsed.focusMinutes);
			}
			if (typeof parsed.shortBreakMinutes === 'number') {
				this.shortBreakMinutes = clampBreakMinutes(parsed.shortBreakMinutes);
			}
			if (typeof parsed.longBreakMinutes === 'number') {
				this.longBreakMinutes = clampLongBreakMinutes(parsed.longBreakMinutes);
			}
			if (typeof parsed.showTasks === 'boolean') this.showTasks = parsed.showTasks;
			if (typeof parsed.enableSounds === 'boolean') this.enableSounds = parsed.enableSounds;

			if (!this.isActive && this.startedAt === null) {
				const mins =
					this.mode === 'focus'
						? this.focusMinutes
						: this.mode === 'shortBreak'
							? this.shortBreakMinutes
							: this.longBreakMinutes;
				this.durationMs = mins * 60_000;
				this.remainingMs = this.durationMs;
			}
		} catch {
			// Ignore malformed config
		}
	}

	private persistActiveState(): void {
		if (typeof window === 'undefined') return;
		try {
			const state: PersistedActiveState = {
				context: this.activeContext,
				mode: this.mode,
				durationMs: this.durationMs,
				remainingMs: this.remainingMs,
				startedAt: this.startedAt,
				endAtMs: this.endAtMs,
				isActive: this.isActive,
				distractions: this.distractions,
				sessionId: this.sessionId,
				focusMinutes: this.focusMinutes,
				shortBreakMinutes: this.shortBreakMinutes,
				longBreakMinutes: this.longBreakMinutes
			};
			window.localStorage.setItem(ACTIVE_STATE_STORAGE_KEY, JSON.stringify(state));
		} catch {
			// Ignore storage quota errors
		}
	}

	private restoreActiveState(): void {
		if (typeof window === 'undefined') return;
		try {
			const raw = window.localStorage.getItem(ACTIVE_STATE_STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as Partial<PersistedActiveState>;
			if (typeof parsed.focusMinutes === 'number') {
				this.focusMinutes = clampFocusMinutes(parsed.focusMinutes);
			}
			if (typeof parsed.shortBreakMinutes === 'number') {
				this.shortBreakMinutes = clampBreakMinutes(parsed.shortBreakMinutes);
			}
			if (typeof parsed.longBreakMinutes === 'number') {
				this.longBreakMinutes = clampBreakMinutes(parsed.longBreakMinutes);
			}
			if (parsed.context) this.activeContext = parsed.context;
			if (parsed.mode === 'focus' || parsed.mode === 'shortBreak' || parsed.mode === 'longBreak') {
				this.mode = parsed.mode;
			}
			if (typeof parsed.durationMs === 'number' && parsed.durationMs > 0) {
				this.durationMs = parsed.durationMs;
			}
			this.startedAt = typeof parsed.startedAt === 'number' ? parsed.startedAt : null;
			this.distractions = typeof parsed.distractions === 'number' ? parsed.distractions : 0;
			this.sessionId = typeof parsed.sessionId === 'string' ? parsed.sessionId : null;

			if (parsed.isActive && typeof parsed.endAtMs === 'number') {
				const rem = parsed.endAtMs - Date.now();
				if (rem > 0) {
					this.isActive = true;
					this.endAtMs = parsed.endAtMs;
					this.remainingMs = rem;
					this.dockVisible = true;
					this.syncTickLoop();
				} else {
					// Session finished while page was closed
					this.isActive = false;
					this.endAtMs = null;
					this.remainingMs = 0;
					void this.saveCurrentSession({ completed: true, notifyEmbed: false });
				}
			} else if (typeof parsed.remainingMs === 'number') {
				this.remainingMs = Math.max(0, Math.min(this.durationMs, parsed.remainingMs));
				if (this.activeContext && this.elapsedMs >= 1000) {
					this.dockVisible = true;
				}
			}
		} catch {
			// Ignore malformed storage
		}
	}
}

export const focusStore = new FocusStore();
