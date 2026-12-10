import { trackEvent } from '$lib/analytics/posthog';
import { allQuestions } from '$lib/data/interviewQuestions';
import type { Track } from '$lib/data/types';
import {
	KEY_ITEM_TIMERS,
	sanitizeItemTimerMap,
	type ItemTimerEntry,
	type ItemTimerMap
} from '$lib/focus/protocol';
import { focusStore } from '$lib/stores/focus.svelte';
import { storage } from '$lib/stores/roadmap.svelte';

export { KEY_ITEM_TIMERS, sanitizeItemTimerMap, type ItemTimerEntry, type ItemTimerMap };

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

class StopwatchStore {
	timers = $state<ItemTimerMap>({});
	nowMs = $state(Date.now());

	private initialized = false;
	private worker: Worker | null = null;
	private workerUrl: string | null = null;
	private fallbackInterval: ReturnType<typeof setInterval> | null = null;
	private storageHandler: ((e: StorageEvent) => void) | null = null;
	private syncRestoredHandler: (() => void) | null = null;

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
			if (e.key === KEY_ITEM_TIMERS) {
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
		const raw = storage.get<unknown>(KEY_ITEM_TIMERS, {});
		this.timers = sanitizeItemTimerMap(raw);
		this.nowMs = Date.now();
		this.syncTicker();
	}

	private persist(): void {
		storage.set(KEY_ITEM_TIMERS, this.timers);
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

		// Use a Blob Web Worker (matching os.pawel.in/workout.html) so ticks stay
		// responsive when tabs are throttled, falling back cleanly to setInterval.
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
					this.nowMs = Date.now();
				};
				worker.postMessage('start');
				this.worker = worker;
				return;
			} catch {
				this.cleanupWorker();
			}
		}

		this.fallbackInterval = setInterval(() => {
			this.nowMs = Date.now();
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

	getStopwatchMs(pKey: string): number {
		const entry = this.timers[pKey];
		if (!entry) return 0;
		const live = entry.startedAt !== null ? Math.max(0, this.nowMs - entry.startedAt) : 0;
		return entry.totalMs + live;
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

	start(pKey: string, meta?: { category?: string; moduleId?: string }): void {
		if (!pKey || FORBIDDEN_KEYS.has(pKey)) return;
		const now = Date.now();
		this.nowMs = now;

		const current = this.timers[pKey];
		if (current?.startedAt != null) return;

		const next: ItemTimerMap = { ...this.timers };
		// Single-active rule: settle any other running stopwatch before starting this one.
		for (const [k, entry] of Object.entries(next)) {
			if (k !== pKey && entry.startedAt !== null) {
				const delta = Math.max(0, now - entry.startedAt);
				next[k] = {
					totalMs: entry.totalMs + delta,
					startedAt: null,
					updatedAt: now
				};
			}
		}

		const prevTotal = current?.totalMs ?? 0;
		next[pKey] = {
			totalMs: prevTotal,
			startedAt: now,
			updatedAt: now
		};

		this.timers = next;
		this.persist();
		this.syncTicker();
		trackEvent('item_timer_started', {
			question_key: pKey,
			category: meta?.category ?? null,
			module_id: meta?.moduleId ?? null,
			prior_ms: prevTotal
		});
	}

	stop(pKey: string, meta?: { category?: string; moduleId?: string }): void {
		const current = this.timers[pKey];
		if (!current || current.startedAt === null) return;

		const now = Date.now();
		this.nowMs = now;
		const delta = Math.max(0, now - current.startedAt);
		const totalMs = current.totalMs + delta;

		if (totalMs === 0) {
			const next = { ...this.timers };
			delete next[pKey];
			this.timers = next;
		} else {
			this.timers = {
				...this.timers,
				[pKey]: {
					totalMs,
					startedAt: null,
					updatedAt: now
				}
			};
		}

		this.persist();
		this.syncTicker();
		trackEvent('item_timer_stopped', {
			question_key: pKey,
			category: meta?.category ?? null,
			module_id: meta?.moduleId ?? null,
			session_ms: delta,
			total_ms: totalMs
		});
	}

	toggle(pKey: string, meta?: { category?: string; moduleId?: string }): void {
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
		this.nowMs = Date.now();
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.removeItem(KEY_ITEM_TIMERS);
			} catch {
				// Ignore storage errors
			}
		}
	}
}

export const stopwatchStore = new StopwatchStore();
