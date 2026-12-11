import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FocusSessionRecord } from '$lib/db/dexie';
import { focusStore } from '$lib/stores/focus.svelte';
import { KEY_ITEM_TIMERS, stopwatchStore } from '$lib/stores/stopwatch.svelte';

function makePomodoroSession(questionKey: string, durationMs: number): FocusSessionRecord {
	return {
		sessionId: `pom-${questionKey}-${durationMs}`,
		source: 'pomodoro.in',
		mode: 'focus',
		durationMs,
		startedAt: 1_000,
		completedAt: 1_000 + durationMs,
		completed: true,
		distractions: 0,
		qualityScore: 100,
		trackGroup: 'dsa',
		topicId: 'blind75',
		topicLabel: 'Blind 75',
		questionKey,
		questionTitle: 'Two Sum',
		taskId: `${questionKey}:solve`,
		taskKind: 'solve',
		taskLabel: 'Two Sum',
		updatedAt: 1_000 + durationMs
	};
}

function createMockStorage() {
	const store = new Map<string, string>();
	return {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			store.set(key, String(value));
		},
		removeItem: (key: string) => {
			store.delete(key);
		},
		clear: () => store.clear()
	};
}

describe('stopwatchStore', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
		const mockStorage = createMockStorage();
		vi.stubGlobal('window', {
			localStorage: mockStorage,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		});
		stopwatchStore.clearAllForTest();
		focusStore.sessions = [];
	});

	afterEach(() => {
		stopwatchStore.destroy();
		stopwatchStore.clearAllForTest();
		focusStore.sessions = [];
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('tracks elapsed time, auto-pauses previous active item, and supports reset', () => {
		stopwatchStore.start('lc:two-sum', { category: 'blind75', moduleId: 'b75-arrays' });
		expect(stopwatchStore.isRunning('lc:two-sum')).toBe(true);
		expect(stopwatchStore.activeKey).toBe('lc:two-sum');

		vi.advanceTimersByTime(65_000);
		stopwatchStore.nowMs = Date.now();
		expect(stopwatchStore.getStopwatchMs('lc:two-sum')).toBe(65_000);

		// Starting a second item automatically pauses the first item and preserves its elapsed time.
		stopwatchStore.start('js-debounce', { category: 'javascript', moduleId: 'js-coding' });
		expect(stopwatchStore.isRunning('lc:two-sum')).toBe(false);
		expect(stopwatchStore.isRunning('js-debounce')).toBe(true);
		expect(stopwatchStore.getStopwatchMs('lc:two-sum')).toBe(65_000);

		vi.advanceTimersByTime(30_000);
		stopwatchStore.stop('js-debounce');
		expect(stopwatchStore.isRunning('js-debounce')).toBe(false);
		expect(stopwatchStore.getStopwatchMs('js-debounce')).toBe(30_000);
		expect(stopwatchStore.activeKey).toBeNull();

		stopwatchStore.reset('lc:two-sum');
		expect(stopwatchStore.getStopwatchMs('lc:two-sum')).toBe(0);
		expect(stopwatchStore.getStopwatchMs('js-debounce')).toBe(30_000);
	});

	it('persists running timer state in localStorage across reload', () => {
		stopwatchStore.start('lc:two-sum');
		vi.advanceTimersByTime(45_000);

		// Simulate reloading from localStorage 45 seconds later
		stopwatchStore.destroy();
		stopwatchStore.timers = {};
		stopwatchStore.reloadFromStorage();

		expect(stopwatchStore.isRunning('lc:two-sum')).toBe(true);
		expect(stopwatchStore.getStopwatchMs('lc:two-sum')).toBe(45_000);
		expect(window.localStorage.getItem(KEY_ITEM_TIMERS)).toContain('lc:two-sum');
	});

	it('combines stopwatch and Pomodoro focus time across sections and categories with deduplication', () => {
		stopwatchStore.start('lc:two-sum');
		vi.advanceTimersByTime(120_000);
		stopwatchStore.stop('lc:two-sum');

		focusStore.sessions = [makePomodoroSession('lc:two-sum', 300_000)];

		// Total combines 2m stopwatch + 5m Pomodoro = 7m
		expect(stopwatchStore.getTotalMs('lc:two-sum')).toBe(420_000);

		// Deduplicates duplicate pKey entries in section rollups
		expect(
			stopwatchStore.getItemsTotalMs([{ pKey: 'lc:two-sum' }, { pKey: 'lc:two-sum' }])
		).toBe(420_000);

		// Canonical pKey rolls up into every DSA category list containing Two Sum
		expect(stopwatchStore.getCategoryTotalMs('short', 'blind75')).toBe(420_000);
		expect(stopwatchStore.getCategoryTotalMs('short', 'neetcode150')).toBe(420_000);
		expect(stopwatchStore.getCategoryTotalMs('short', 'dsa')).toBe(420_000);

		// Non-DSA frontend ('short', 'all') excludes DSA items
		expect(stopwatchStore.getCategoryTotalMs('short', 'all')).toBe(0);

		const combined = stopwatchStore.getCombinedMap();
		expect(combined['lc:two-sum']).toBe(420_000);
	});

	it('defaults to 25m countdown, caps forgotten timers at target duration, and supports pause/resume', () => {
		expect(stopwatchStore.defaultMode).toBe('countdown');
		expect(stopwatchStore.countdownMinutes).toBe(25);

		// Start default 25m countdown on Two Sum and advance 3 hours (forgotten timer)
		stopwatchStore.start('lc:two-sum', { title: 'Two Sum' });
		expect(stopwatchStore.getMode('lc:two-sum')).toBe('countdown');
		expect(stopwatchStore.getCountdownRemainingMs('lc:two-sum')).toBe(25 * 60_000);

		vi.advanceTimersByTime(3 * 60 * 60_000);
		stopwatchStore.nowMs = Date.now();
		stopwatchStore.reconcileExpired(Date.now(), false);

		// Capped at exact 25m (1,500,000 ms), never 3 hours
		expect(stopwatchStore.isRunning('lc:two-sum')).toBe(false);
		expect(stopwatchStore.activeKey).toBeNull();
		expect(stopwatchStore.getStopwatchMs('lc:two-sum')).toBe(25 * 60_000);
		expect(stopwatchStore.getCountdownRemainingMs('lc:two-sum')).toBeNull();

		// Pause & resume a 15m countdown
		stopwatchStore.setCountdownMinutes(15);
		stopwatchStore.start('js-debounce', { title: 'Debounce' });
		vi.advanceTimersByTime(5 * 60_000);
		stopwatchStore.stop('js-debounce');

		expect(stopwatchStore.getStopwatchMs('js-debounce')).toBe(5 * 60_000);
		expect(stopwatchStore.getCountdownRemainingMs('js-debounce')).toBe(10 * 60_000);

		// Resuming continues the remaining 10m block and caps at 15m total
		stopwatchStore.start('js-debounce', { title: 'Debounce' });
		vi.advanceTimersByTime(12 * 60_000);
		stopwatchStore.reconcileExpired(Date.now(), false);
		expect(stopwatchStore.isRunning('js-debounce')).toBe(false);
		expect(stopwatchStore.getStopwatchMs('js-debounce')).toBe(15 * 60_000);

		// Switching mode to stopwatch persists across reload
		stopwatchStore.setDefaultMode('stopwatch');
		stopwatchStore.setCountdownMinutes(45);
		stopwatchStore.destroy();
		stopwatchStore.reloadFromStorage();
		expect(stopwatchStore.defaultMode).toBe('stopwatch');
		expect(stopwatchStore.countdownMinutes).toBe(45);
	});
});
