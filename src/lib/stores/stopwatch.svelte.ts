import { trackEvent } from '$lib/analytics/posthog';
import { allQuestions } from '$lib/data/interviewQuestions';
import type { Track } from '$lib/data/types';
import {
	clampCountdownMinutes,
	DEFAULT_COUNTDOWN_MINUTES,
	formatFocusDuration,
	KEY_ITEM_TIMERS,
	KEY_TIMER_PREFS,
	sanitizeItemTimerMap,
	sanitizeItemTimerPrefs,
	type ItemTimerEntry,
	type ItemTimerMap,
	type ItemTimerMode
} from '$lib/focus/protocol';
import { focusStore } from '$lib/stores/focus.svelte';
import { roadmapStore, storage } from '$lib/stores/roadmap.svelte';

export {
	KEY_ITEM_TIMERS,
	KEY_TIMER_PREFS,
	sanitizeItemTimerMap,
	sanitizeItemTimerPrefs,
	type ItemTimerEntry,
	type ItemTimerMap,
	type ItemTimerMode
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isDsaCategory = (cat: string) =>
	cat === 'dsa' || cat === 'blind75' || cat === 'neetcode150';

const categoryKeysIndex = (() => {
	const map = new Map<string, string[]>();
	const sets = new Map<string, Set<string>>();

	const addKey = (bucket: string, pKey: string) => {
		let set = sets.get(bucket);
		if (!set) {
			set = new Set<string>();
			sets.set(bucket, set);
		}
		if (!set.has(pKey)) {
			set.add(pKey);
			let list = map.get(bucket);
			if (!list) {
				list = [];
				map.set(bucket, list);
			}
			list.push(pKey);
		}
	};

	for (const q of allQuestions) {
		addKey(`${q.track}:${q.category}`, q.pKey);
		if (q.track === 'short' && !isDsaCategory(q.category)) {
			addKey('short:all', q.pKey);
		}
	}

	return map;
})();

const titleByKey = new Map<string, string>(allQuestions.map((q) => [q.pKey, q.title]));

function playTimerDoneChime(): void {
	if (typeof window === 'undefined') return;
	try {
		const AudioCtor =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtor) return;
		const ctx = new AudioCtor();
		const notes = [880, 1174.66];
		notes.forEach((freq, idx) => {
			const delay = idx * 0.14;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = 'sine';
			osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
			gain.gain.setValueAtTime(0.18, ctx.currentTime + delay);
			gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.28);
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(ctx.currentTime + delay);
			osc.stop(ctx.currentTime + delay + 0.3);
		});
		window.setTimeout(() => {
			void ctx.close().catch(() => {});
		}, 700);
	} catch {
		// Ignore Web Audio restrictions in headless or muted environments
	}
}

export interface StartTimerMeta {
	category?: string;
	moduleId?: string;
	title?: string;
	mode?: ItemTimerMode;
	minutes?: number;
}

class StopwatchStore {
	timers = $state<ItemTimerMap>({});
	nowMs = $state(Date.now());
	defaultMode = $state<ItemTimerMode>('countdown');
	countdownMinutes = $state<number>(DEFAULT_COUNTDOWN_MINUTES);

	private initialized = false;
	private worker: Worker | null = null;
	private workerUrl: string | null = null;
	private fallbackInterval: ReturnType<typeof setInterval> | null = null;
	private storageHandler: ((e: StorageEvent) => void) | null = null;
	private syncRestoredHandler: (() => void) | null = null;
	private activeTitles = new Map<string, string>();

	readonly activeKey = $derived.by<string | null>(() => {
		for (const [key, entry] of Object.entries(this.timers)) {
			if (entry.startedAt !== null) return key;
		}
		return null;
	});

	readonly isAnyRunning = $derived(this.activeKey !== null);

	readonly totalStopwatchMs = $derived.by(() => {
		let sum = 0;
		for (const key of Object.keys(this.timers)) {
			sum += this.getStopwatchMs(key);
		}
		return sum;
	});

	init(): void {
		if (typeof window === 'undefined') return;
		this.reloadFromStorage();
		if (this.initialized) return;
		this.initialized = true;

		this.storageHandler = (e: StorageEvent) => {
			if (e.key === KEY_ITEM_TIMERS || e.key === KEY_TIMER_PREFS) {
				this.reloadFromStorage();
			}
		};
		this.syncRestoredHandler = () => {
			this.reloadFromStorage();
		};
		window.addEventListener('storage', this.storageHandler);
		window.addEventListener('os:sync-restored', this.syncRestoredHandler);
	}

	destroy(): void {
		this.stopTicker();
		if (typeof window !== 'undefined') {
			if (this.storageHandler) {
				window.removeEventListener('storage', this.storageHandler);
				this.storageHandler = null;
			}
			if (this.syncRestoredHandler) {
				window.removeEventListener('os:sync-restored', this.syncRestoredHandler);
				this.syncRestoredHandler = null;
			}
		}
		this.initialized = false;
	}

	reloadFromStorage(): void {
		const rawPrefs = storage.get<unknown>(KEY_TIMER_PREFS, null);
		const prefs = sanitizeItemTimerPrefs(rawPrefs);
		this.defaultMode = prefs.mode;
		this.countdownMinutes = prefs.countdownMinutes;

		const raw = storage.get<unknown>(KEY_ITEM_TIMERS, {});
		this.timers = sanitizeItemTimerMap(raw);
		this.nowMs = Date.now();
		this.reconcileExpired(this.nowMs, false);
		this.syncTicker();
	}

	private persist(): void {
		storage.set(KEY_ITEM_TIMERS, this.timers);
	}

	private persistPrefs(): void {
		storage.set(KEY_TIMER_PREFS, {
			mode: this.defaultMode,
			countdownMinutes: this.countdownMinutes,
			updatedAt: Date.now()
		});
	}

	setDefaultMode(mode: ItemTimerMode): void {
		if (this.defaultMode === mode) return;
		this.defaultMode = mode;
		this.persistPrefs();
		trackEvent('item_timer_mode_changed', { mode });
	}

	setCountdownMinutes(minutes: number): void {
		const clamped = clampCountdownMinutes(minutes);
		if (this.countdownMinutes === clamped) return;
		this.countdownMinutes = clamped;
		this.persistPrefs();
		trackEvent('item_timer_duration_changed', { countdown_minutes: clamped });
	}

	private settleRunningEntry(entry: ItemTimerEntry, now: number): ItemTimerEntry {
		if (entry.startedAt === null) return entry;
		const mode: ItemTimerMode = entry.mode ?? 'stopwatch';
		const rawElapsed = Math.max(0, now - entry.startedAt);
		if (mode === 'countdown') {
			const target = entry.runTargetMs ?? this.countdownMinutes * 60_000;
			const credited = Math.min(target, rawElapsed);
			const remaining = Math.max(0, target - credited);
			if (remaining === 0) {
				return {
					totalMs: entry.totalMs + credited,
					startedAt: null,
					updatedAt: entry.startedAt + target
				};
			}
			return {
				totalMs: entry.totalMs + credited,
				startedAt: null,
				updatedAt: now,
				mode: 'countdown',
				runTargetMs: target,
				remainingMs: remaining
			};
		}
		return {
			totalMs: entry.totalMs + rawElapsed,
			startedAt: null,
			updatedAt: now
		};
	}

	/**
	 * Finalizes any running countdown whose target duration has elapsed so forgotten
	 * timers never accumulate time beyond their scheduled countdown block.
	 */
	reconcileExpired(now = Date.now(), notify = true): void {
		let changed = false;
		const completedKeys: Array<{ key: string; targetMs: number }> = [];
		const next: ItemTimerMap = { ...this.timers };

		for (const [key, entry] of Object.entries(next)) {
			if (entry.startedAt === null || entry.mode !== 'countdown') continue;
			const target = entry.runTargetMs ?? this.countdownMinutes * 60_000;
			if (now - entry.startedAt >= target) {
				next[key] = this.settleRunningEntry(entry, now);
				changed = true;
				completedKeys.push({ key, targetMs: target });
			}
		}

		if (!changed) return;
		this.timers = next;
		this.persist();
		this.syncTicker();

		for (const { key, targetMs } of completedKeys) {
			const label = this.activeTitles.get(key) ?? titleByKey.get(key) ?? 'Item';
			trackEvent('item_timer_completed', {
				question_key: key,
				target_ms: targetMs
			});
			if (notify) {
				playTimerDoneChime();
				roadmapStore.showToast(`⏱ ${formatFocusDuration(targetMs)} timer complete · ${label}`);
			}
		}
	}

	private onTick(): void {
		const now = Date.now();
		this.nowMs = now;
		this.reconcileExpired(now, true);
	}

	private syncTicker(): void {
		if (this.activeKey !== null) {
			this.startTicker();
		} else {
			this.stopTicker();
		}
	}

	private startTicker(): void {
		if (this.worker || this.fallbackInterval) return;
		if (typeof window === 'undefined') return;

		if (
			typeof Worker === 'function' &&
			typeof Blob === 'function' &&
			typeof URL !== 'undefined' &&
			typeof URL.createObjectURL === 'function'
		) {
			try {
				const workerCode = `
					let iv = null;
					self.onmessage = function(e) {
						if (e.data === 'start') {
							if (!iv) iv = setInterval(() => { self.postMessage('tick'); }, 500);
						} else if (e.data === 'stop') {
							clearInterval(iv);
							iv = null;
						}
					};
				`;
				const blob = new Blob([workerCode], { type: 'application/javascript' });
				this.workerUrl = URL.createObjectURL(blob);
				const worker = new Worker(this.workerUrl);
				worker.onmessage = () => {
					this.onTick();
				};
				worker.postMessage('start');
				this.worker = worker;
				return;
			} catch {
				this.cleanupWorker();
			}
		}

		this.fallbackInterval = setInterval(() => {
			this.onTick();
		}, 500);
	}

	private cleanupWorker(): void {
		if (this.worker) {
			try {
				this.worker.postMessage('stop');
				this.worker.terminate();
			} catch {
				// Ignore termination errors
			}
			this.worker = null;
		}
		if (this.workerUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
			try {
				URL.revokeObjectURL(this.workerUrl);
			} catch {
				// Ignore revoke errors
			}
			this.workerUrl = null;
		}
	}

	private stopTicker(): void {
		this.cleanupWorker();
		if (this.fallbackInterval) {
			clearInterval(this.fallbackInterval);
			this.fallbackInterval = null;
		}
	}

	isRunning(pKey: string): boolean {
		return this.timers[pKey]?.startedAt != null;
	}

	getMode(pKey: string): ItemTimerMode {
		const entry = this.timers[pKey];
		if (entry?.startedAt != null && entry.mode) return entry.mode;
		if (entry?.mode === 'countdown' && entry.remainingMs && entry.remainingMs > 0) {
			return 'countdown';
		}
		return this.defaultMode;
	}

	getCountdownRemainingMs(pKey: string): number | null {
		const entry = this.timers[pKey];
		if (!entry || entry.mode !== 'countdown') return null;
		if (entry.startedAt !== null) {
			const target = entry.runTargetMs ?? this.countdownMinutes * 60_000;
			return Math.max(0, target - Math.max(0, this.nowMs - entry.startedAt));
		}
		if (entry.remainingMs != null && entry.remainingMs > 0) {
			return entry.remainingMs;
		}
		return null;
	}

	getStopwatchMs(pKey: string): number {
		const entry = this.timers[pKey];
		if (!entry) return 0;
		if (entry.startedAt === null) return entry.totalMs;
		const rawElapsed = Math.max(0, this.nowMs - entry.startedAt);
		if (entry.mode === 'countdown') {
			const target = entry.runTargetMs ?? this.countdownMinutes * 60_000;
			return entry.totalMs + Math.min(target, rawElapsed);
		}
		return entry.totalMs + rawElapsed;
	}

	getTotalMs(pKey: string): number {
		return this.getStopwatchMs(pKey) + focusStore.getQuestionFocusMs(pKey);
	}

	getItemsTotalMs(items: ReadonlyArray<{ pKey: string }>): number {
		const seen = new Set<string>();
		let total = 0;
		for (const item of items) {
			if (seen.has(item.pKey)) continue;
			seen.add(item.pKey);
			total += this.getTotalMs(item.pKey);
		}
		return total;
	}

	hasRunningInItems(items: ReadonlyArray<{ pKey: string }>): boolean {
		const active = this.activeKey;
		if (!active) return false;
		return items.some((item) => item.pKey === active);
	}

	getCategoryTotalMs(track: Track, category: string): number {
		const keys = categoryKeysIndex.get(`${track}:${category}`);
		if (!keys) return 0;
		let total = 0;
		for (const key of keys) {
			total += this.getTotalMs(key);
		}
		return total;
	}

	hasRunningInCategory(track: Track, category: string): boolean {
		const active = this.activeKey;
		if (!active) return false;
		const keys = categoryKeysIndex.get(`${track}:${category}`);
		return Boolean(keys && keys.includes(active));
	}

	getTimedItemsCount(items: ReadonlyArray<{ pKey: string }>): number {
		const seen = new Set<string>();
		let count = 0;
		for (const item of items) {
			if (seen.has(item.pKey)) continue;
			seen.add(item.pKey);
			if (this.getTotalMs(item.pKey) > 0) count += 1;
		}
		return count;
	}

	getCombinedMap(): Record<string, number> {
		const out: Record<string, number> = {};
		const keys = new Set<string>([
			...Object.keys(this.timers),
			...focusStore.totalFocusMsByQuestion.keys()
		]);
		for (const key of keys) {
			const ms = this.getTotalMs(key);
			if (ms > 0) {
				Object.defineProperty(out, key, {
					value: ms,
					enumerable: true,
					writable: true,
					configurable: true
				});
			}
		}
		return out;
	}

	start(pKey: string, meta?: StartTimerMeta): void {
		if (!pKey || FORBIDDEN_KEYS.has(pKey)) return;
		const now = Date.now();
		this.nowMs = now;
		this.reconcileExpired(now, false);

		const current = this.timers[pKey];
		if (current?.startedAt != null) return;

		if (meta?.title) {
			this.activeTitles.set(pKey, meta.title);
		}

		const next: ItemTimerMap = { ...this.timers };
		// Single-active rule: settle any other running timer before starting this one.
		for (const [k, entry] of Object.entries(next)) {
			if (k !== pKey && entry.startedAt !== null) {
				next[k] = this.settleRunningEntry(entry, now);
			}
		}

		const mode: ItemTimerMode = meta?.mode ?? this.defaultMode;
		const prevTotal = current?.totalMs ?? 0;

		if (mode === 'countdown') {
			const resumeRemaining =
				current?.mode === 'countdown' && current.remainingMs && current.remainingMs > 0
					? current.remainingMs
					: null;
			const targetMs =
				resumeRemaining ??
				clampCountdownMinutes(meta?.minutes ?? this.countdownMinutes) * 60_000;
			next[pKey] = {
				totalMs: prevTotal,
				startedAt: now,
				updatedAt: now,
				mode: 'countdown',
				runTargetMs: targetMs
			};
		} else {
			next[pKey] = {
				totalMs: prevTotal,
				startedAt: now,
				updatedAt: now,
				mode: 'stopwatch'
			};
		}

		this.timers = next;
		this.persist();
		this.syncTicker();
		trackEvent('item_timer_started', {
			question_key: pKey,
			category: meta?.category ?? null,
			module_id: meta?.moduleId ?? null,
			mode,
			prior_ms: prevTotal
		});
	}

	stop(pKey: string, meta?: { category?: string; moduleId?: string }): void {
		const current = this.timers[pKey];
		if (!current || current.startedAt === null) return;

		const now = Date.now();
		this.nowMs = now;
		const settled = this.settleRunningEntry(current, now);
		const delta = Math.max(0, settled.totalMs - current.totalMs);

		if (settled.totalMs === 0 && !settled.remainingMs) {
			const next = { ...this.timers };
			delete next[pKey];
			this.timers = next;
		} else {
			this.timers = {
				...this.timers,
				[pKey]: settled
			};
		}

		this.persist();
		this.syncTicker();
		trackEvent('item_timer_stopped', {
			question_key: pKey,
			category: meta?.category ?? null,
			module_id: meta?.moduleId ?? null,
			mode: current.mode ?? 'stopwatch',
			session_ms: delta,
			total_ms: settled.totalMs
		});
	}

	toggle(pKey: string, meta?: StartTimerMeta): void {
		if (this.isRunning(pKey)) {
			this.stop(pKey, meta);
		} else {
			this.start(pKey, meta);
		}
	}

	reset(pKey: string, meta?: { category?: string; moduleId?: string }): void {
		if (!this.timers[pKey]) return;
		const next = { ...this.timers };
		delete next[pKey];
		this.timers = next;
		this.nowMs = Date.now();
		this.persist();
		this.syncTicker();
		trackEvent('item_timer_reset', {
			question_key: pKey,
			category: meta?.category ?? null,
			module_id: meta?.moduleId ?? null
		});
	}

	clearAllForTest(): void {
		this.stopTicker();
		this.timers = {};
		this.defaultMode = 'countdown';
		this.countdownMinutes = DEFAULT_COUNTDOWN_MINUTES;
		this.nowMs = Date.now();
		this.activeTitles.clear();
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.removeItem(KEY_ITEM_TIMERS);
				window.localStorage.removeItem(KEY_TIMER_PREFS);
			} catch {
				// Ignore storage errors
			}
		}
	}
}

export const stopwatchStore = new StopwatchStore();
