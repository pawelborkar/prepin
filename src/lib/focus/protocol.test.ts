import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	buildPomodoroEmbedUrl,
	clampBreakMinutes,
	clampFocusMinutes,
	computeSessionQuality,
	formatCountdown,
	formatFocusDuration,
	isTrustedPomodoroOrigin,
	parsePomodoroEmbedMessage,
	type PrepinFocusContext
} from '$lib/focus/protocol';
import { focusStore } from '$lib/stores/focus.svelte';

const ctxA: PrepinFocusContext = {
	source: 'prepin',
	trackGroup: 'dsa',
	topicId: 'blind75',
	topicLabel: 'Blind 75',
	questionKey: 'lc:two-sum',
	questionTitle: 'Two Sum',
	taskId: 'lc:two-sum:solve',
	taskKind: 'solve',
	taskLabel: 'Two Sum'
};

const ctxB: PrepinFocusContext = {
	source: 'prepin',
	trackGroup: 'frontend',
	topicId: 'react',
	topicLabel: 'React',
	questionKey: 'rc-effect',
	questionTitle: 'The wrong room keeps receiving updates',
	taskId: 'rc-effect:solve',
	taskKind: 'solve',
	taskLabel: 'The wrong room keeps receiving updates'
};

describe('pomodoro.in embed protocol', () => {
	it('validates exact pomodoro.in origin and rejects lookalikes or opaque null', () => {
		expect(isTrustedPomodoroOrigin('https://pomodoro.in')).toBe(true);
		expect(isTrustedPomodoroOrigin('https://pomodoro.in:443')).toBe(true);
		expect(isTrustedPomodoroOrigin('http://pomodoro.in')).toBe(false);
		expect(isTrustedPomodoroOrigin('https://sub.pomodoro.in')).toBe(false);
		expect(isTrustedPomodoroOrigin('https://pomodoro.in.attacker.example')).toBe(false);
		expect(isTrustedPomodoroOrigin('null')).toBe(false);
		expect(isTrustedPomodoroOrigin('')).toBe(false);
	});

	it('clamps focus and break durations and builds embed URL', () => {
		expect(clampFocusMinutes(2)).toBe(5);
		expect(clampFocusMinutes(180)).toBe(90);
		expect(clampBreakMinutes(0)).toBe(1);
		expect(clampBreakMinutes(60)).toBe(30);

		const url = new URL(buildPomodoroEmbedUrl(ctxA, { focusMinutes: 120, theme: 'dark' }));
		expect(url.origin).toBe('https://pomodoro.in');
		expect(url.pathname).toBe('/embed');
		expect(url.searchParams.get('source')).toBe('prepin');
		expect(url.searchParams.get('category')).toBe('Blind 75');
		expect(url.searchParams.get('task')).toBe('Two Sum');
		expect(url.searchParams.get('externalId')).toBe('lc:two-sum:solve');
		expect(url.searchParams.get('focus')).toBe('90');
		expect(url.searchParams.get('theme')).toBe('dark');
	});

	it('parses valid POMODORO_SESSION_COMPLETED and rejects untrusted origins', () => {
		const validEvent = new MessageEvent('message', {
			origin: 'https://pomodoro.in',
			data: {
				type: 'POMODORO_SESSION_COMPLETED',
				payload: {
					sessionId: 'sess-123',
					mode: 'focus',
					durationMs: 1_500_000,
					startedAt: 1_000,
					completedAt: 1_501_000,
					completed: true,
					distractions: 1,
					category: 'Blind 75',
					externalId: 'lc:two-sum:solve',
					meta: ctxA
				}
			}
		});
		const parsed = parsePomodoroEmbedMessage(validEvent);
		expect(parsed?.type).toBe('POMODORO_SESSION_COMPLETED');
		if (parsed?.type === 'POMODORO_SESSION_COMPLETED') {
			expect(parsed.payload.sessionId).toBe('sess-123');
			expect(parsed.payload.durationMs).toBe(1_500_000);
		}

		const untrustedEvent = new MessageEvent('message', {
			origin: 'https://evil.example',
			data: validEvent.data
		});
		expect(parsePomodoroEmbedMessage(untrustedEvent)).toBeNull();
	});

	it('formats durations, countdowns, and quality scores', () => {
		expect(formatCountdown(0)).toBe('00:00');
		expect(formatCountdown(125_000)).toBe('02:05');
		expect(formatFocusDuration(0)).toBe('0m');
		expect(formatFocusDuration(30_000)).toBe('<1m');
		expect(formatFocusDuration(45 * 60_000)).toBe('45m');
		expect(formatFocusDuration(75 * 60_000)).toBe('1h 15m');
		expect(computeSessionQuality(60 * 60_000, 2)).toBe(90);
	});
});

describe('focusStore single-timer conflict flow', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
		focusStore.discardCurrentSession();
		focusStore.sessions = [];
		focusStore.activeContext = null;
		focusStore.pendingContext = null;
	});

	afterEach(() => {
		focusStore.discardCurrentSession();
		vi.useRealTimers();
	});

	it('prompts conflict modal when switching while a timer is active and supports Keep, Discard, and Save', async () => {
		focusStore.requestFocus(ctxA);
		expect(focusStore.activeContext?.taskId).toBe(ctxA.taskId);
		expect(focusStore.isActive).toBe(true);
		expect(focusStore.conflictModalOpen).toBe(false);

		// Requesting a different item while running opens the 3-option modal
		focusStore.requestFocus(ctxB);
		expect(focusStore.conflictModalOpen).toBe(true);
		expect(focusStore.pendingContext?.taskId).toBe(ctxB.taskId);

		// Keep running preserves A
		await focusStore.resolveConflict('keep');
		expect(focusStore.conflictModalOpen).toBe(false);
		expect(focusStore.activeContext?.taskId).toBe(ctxA.taskId);
		expect(focusStore.isActive).toBe(true);

		// Discard & switch switches to B without recording a session
		focusStore.requestFocus(ctxB);
		await focusStore.resolveConflict('discard-and-switch');
		expect(focusStore.activeContext?.taskId).toBe(ctxB.taskId);
		expect(focusStore.sessions).toHaveLength(0);

		// Advance clock 2 minutes, then Save & switch records elapsed session on B and switches to A
		vi.advanceTimersByTime(120_000);
		focusStore.requestFocus(ctxA);
		await focusStore.resolveConflict('save-and-switch');
		expect(focusStore.activeContext?.taskId).toBe(ctxA.taskId);
		expect(focusStore.sessions).toHaveLength(1);
		expect(focusStore.sessions[0].questionKey).toBe('rc-effect');
		expect(focusStore.sessions[0].durationMs).toBe(120_000);
	});
});
