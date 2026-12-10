import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	buildPomodoroEmbedUrl,
	buildPomodoroSetConfigMessage,
	clampBreakMinutes,
	clampFocusMinutes,
	clampLongBreakMinutes,
	computeSessionQuality,
	formatCountdown,
	formatCountdownClock,
	formatFocusDuration,
	formatStopwatch,
	isTrustedPomodoroOrigin,
	parsePomodoroEmbedMessage,
	POMODORO_EMBED_ORIGIN,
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

	it('clamps focus and break durations and builds embed URL with customization params', () => {
		expect(clampFocusMinutes(2)).toBe(5);
		expect(clampFocusMinutes(180)).toBe(90);
		expect(clampBreakMinutes(0)).toBe(1);
		expect(clampBreakMinutes(60)).toBe(30);
		expect(clampLongBreakMinutes(0)).toBe(1);
		expect(clampLongBreakMinutes(99)).toBe(30);

		const url = new URL(
			buildPomodoroEmbedUrl(ctxA, {
				focusMinutes: 120,
				shortBreakMinutes: 10,
				longBreakMinutes: 20,
				theme: 'dark',
				accent: 'blue',
				surface: 'glass',
				showTasks: true,
				enableSounds: false,
				hideEmbedButton: true
			})
		);
		expect(url.origin).toBe('https://pomodoro.in');
		expect(url.pathname).toBe('/embed');
		expect(url.searchParams.get('source')).toBe('prepin');
		expect(url.searchParams.get('category')).toBe('Blind 75');
		expect(url.searchParams.get('task')).toBe('Two Sum');
		expect(url.searchParams.get('externalId')).toBe('lc:two-sum:solve');
		expect(url.searchParams.get('focus')).toBe('90');
		expect(url.searchParams.get('shortBreak')).toBe('10');
		expect(url.searchParams.get('longBreak')).toBe('20');
		expect(url.searchParams.get('theme')).toBe('dark');
		expect(url.searchParams.get('accent')).toBe('blue');
		expect(url.searchParams.get('bg')).toBe('glass');
		expect(url.searchParams.get('tasks')).toBe('1');
		expect(url.searchParams.get('sounds')).toBe('0');
		expect(url.searchParams.get('hideEmbed')).toBe('1');

		const msg = buildPomodoroSetConfigMessage({
			theme: 'light',
			accent: 'emerald',
			focusMinutes: 300
		});
		expect(msg.type).toBe('POMODORO_SET_CONFIG');
		expect(msg.payload.focusMinutes).toBe(90);
		expect(msg.payload.theme).toBe('light');
		expect(msg.payload.accent).toBe('emerald');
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

	it('formats durations, countdowns, stopwatches, and quality scores', () => {
		expect(formatCountdown(0)).toBe('00:00');
		expect(formatCountdown(125_000)).toBe('02:05');
		expect(formatStopwatch(0)).toBe('0:00');
		expect(formatStopwatch(59_900)).toBe('0:59');
		expect(formatStopwatch(725_000)).toBe('12:05');
		expect(formatStopwatch(3_723_000)).toBe('1:02:03');
		expect(formatCountdownClock(0)).toBe('0:00');
		expect(formatCountdownClock(1_500_000)).toBe('25:00');
		expect(formatCountdownClock(1_499_200)).toBe('25:00');
		expect(formatCountdownClock(59_100)).toBe('1:00');
		expect(formatCountdownClock(3_661_000)).toBe('1:01:01');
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

	it('pushes live POMODORO_SET_CONFIG via postMessage without resetting bootEmbedUrl', () => {
		const posted: Array<{ message: unknown; origin: string }> = [];
		const fakeIframe = {
			contentWindow: {
				postMessage(message: unknown, origin: string) {
					posted.push({ message, origin });
				}
			}
		} as unknown as HTMLIFrameElement;

		const bootUrl = focusStore.ensureBootEmbedUrl('dark');
		focusStore.registerIframe(fakeIframe);
		focusStore.embedReady = true;

		focusStore.setAccent('emerald');
		focusStore.setSurface('glass');
		focusStore.setEnableSounds(false);

		expect(focusStore.bootEmbedUrl).toBe(bootUrl);
		expect(focusStore.getOrInitBootEmbedUrl('dark')).toBe(bootUrl);
		expect(posted.length).toBe(3);
		expect(posted[0].origin).toBe(POMODORO_EMBED_ORIGIN);
		expect(posted[2].message).toMatchObject({
			type: 'POMODORO_SET_CONFIG',
			version: 1,
			payload: {
				accent: 'emerald',
				surface: 'glass',
				enableSounds: false,
				hideEmbedButton: true
			}
		});

		focusStore.embedReady = false;
		focusStore.registerIframe(null);
	});
});
