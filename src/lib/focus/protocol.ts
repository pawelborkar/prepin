import type { FocusTaskKind } from '$lib/db/dexie';

export const POMODORO_EMBED_ORIGIN = 'https://pomodoro.in';
export const POMODORO_EMBED_URL = 'https://pomodoro.in/embed';
export const POMODORO_DASHBOARD_URL = 'https://pomodoro.in';

export const MIN_FOCUS_MINUTES = 5;
export const MAX_FOCUS_MINUTES = 90;
export const MIN_BREAK_MINUTES = 1;
export const MAX_BREAK_MINUTES = 30;

export type TrackGroup = 'frontend' | 'dsa' | 'backend' | 'ai-systems';
export type TimerMode = 'focus' | 'shortBreak' | 'longBreak';
export type PomodoroAccent = 'rose' | 'blue' | 'emerald' | 'amber';
export type PomodoroSurface = 'transparent' | 'glass' | 'solid';
export type PomodoroTheme = 'dark' | 'light';

export interface PomodoroEmbedConfig {
	theme: PomodoroTheme;
	accent: PomodoroAccent;
	surface: PomodoroSurface;
	focusMinutes: number;
	shortBreakMinutes: number;
	longBreakMinutes: number;
	showTasks: boolean;
	enableSounds: boolean;
	hideEmbedButton: boolean;
}

export interface PomodoroSetConfigMessage {
	type: 'POMODORO_SET_CONFIG';
	version: 1;
	payload: PomodoroEmbedConfig;
}

export const POMODORO_ACCENT_HEX: Record<PomodoroAccent, string> = {
	rose: '#fb7185',
	blue: '#60a5fa',
	emerald: '#34d399',
	amber: '#fbbf24'
};

export interface PrepinFocusContext {
	source: 'prepin';
	trackGroup: TrackGroup;
	topicId: string;
	topicLabel: string;
	questionKey?: string;
	questionTitle?: string;
	taskId: string;
	taskKind: FocusTaskKind;
	taskLabel: string;
}

export type PomodoroCommand =
	| 'start'
	| 'pause'
	| 'reset'
	| 'save-and-reset'
	| 'discard'
	| 'skip'
	| 'log-distraction';

export interface PomodoroStatePayload {
	isActive: boolean;
	mode: TimerMode;
	remainingMs: number;
	durationMs: number;
	startedAt: number | null;
	distractions: number;
	activeExternalId?: string | null;
}

export interface PomodoroSessionCompletedPayload {
	sessionId: string;
	mode: TimerMode;
	durationMs: number;
	startedAt: number;
	completedAt: number;
	completed: boolean;
	distractions: number;
	qualityScore?: number;
	category: string;
	externalId?: string | null;
	meta?: Partial<PrepinFocusContext> | null;
}

export type ParsedPomodoroMessage =
	| { type: 'POMODORO_READY'; payload: Partial<PomodoroStatePayload> }
	| { type: 'POMODORO_STATE_CHANGE'; payload: PomodoroStatePayload }
	| { type: 'POMODORO_SESSION_COMPLETED'; payload: PomodoroSessionCompletedPayload };

interface OriginLike {
	isSameOrigin(other: OriginLike): boolean;
}

interface OriginConstructorLike {
	from(value: unknown): OriginLike;
}

function getOriginApi(): OriginConstructorLike | null {
	const g = globalThis as unknown as { Origin?: OriginConstructorLike };
	return typeof g.Origin?.from === 'function' ? g.Origin : null;
}

function extractOriginCandidate(candidate: unknown): OriginLike {
	const OriginApi = getOriginApi();
	if (!OriginApi) throw new Error('Origin API unavailable');
	try {
		return OriginApi.from(candidate);
	} catch (err) {
		if (typeof MessageEvent !== 'undefined' && candidate instanceof MessageEvent) {
			return OriginApi.from(candidate.origin);
		}
		throw err;
	}
}

/**
 * Validates that a message or URL matches `https://pomodoro.in` using the `Origin` API
 * when available, falling back to strict `URL` tuple-origin comparison.
 */
export function isTrustedPomodoroOrigin(candidate: unknown): boolean {
	try {
		const OriginApi = getOriginApi();
		if (OriginApi) {
			return extractOriginCandidate(candidate).isSameOrigin(OriginApi.from(POMODORO_EMBED_ORIGIN));
		}
		const urlString =
			typeof candidate === 'string'
				? candidate
				: typeof MessageEvent !== 'undefined' && candidate instanceof MessageEvent
					? candidate.origin
					: '';
		if (!urlString) return false;
		const parsed = new URL(urlString);
		const trusted = new URL(POMODORO_EMBED_ORIGIN);
		return parsed.origin !== 'null' && parsed.origin === trusted.origin;
	} catch {
		return false;
	}
}

export function clampFocusMinutes(minutes: number): number {
	if (!Number.isFinite(minutes)) return 25;
	return Math.max(MIN_FOCUS_MINUTES, Math.min(MAX_FOCUS_MINUTES, Math.round(minutes)));
}

export function clampBreakMinutes(minutes: number): number {
	if (!Number.isFinite(minutes)) return 5;
	return Math.max(MIN_BREAK_MINUTES, Math.min(MAX_BREAK_MINUTES, Math.round(minutes)));
}

export function clampLongBreakMinutes(minutes: number): number {
	if (!Number.isFinite(minutes)) return 15;
	return Math.max(MIN_BREAK_MINUTES, Math.min(MAX_BREAK_MINUTES, Math.round(minutes)));
}

export function isPomodoroAccent(value: unknown): value is PomodoroAccent {
	return value === 'rose' || value === 'blue' || value === 'emerald' || value === 'amber';
}

export function isPomodoroSurface(value: unknown): value is PomodoroSurface {
	return value === 'transparent' || value === 'glass' || value === 'solid';
}

export function normalizeEmbedConfig(
	partial?: Partial<PomodoroEmbedConfig>
): PomodoroEmbedConfig {
	return {
		theme: partial?.theme === 'light' ? 'light' : 'dark',
		accent: isPomodoroAccent(partial?.accent) ? partial.accent : 'rose',
		surface: isPomodoroSurface(partial?.surface) ? partial.surface : 'transparent',
		focusMinutes: clampFocusMinutes(partial?.focusMinutes ?? 25),
		shortBreakMinutes: clampBreakMinutes(partial?.shortBreakMinutes ?? 5),
		longBreakMinutes: clampLongBreakMinutes(partial?.longBreakMinutes ?? 15),
		showTasks: partial?.showTasks ?? true,
		enableSounds: partial?.enableSounds ?? true,
		hideEmbedButton: partial?.hideEmbedButton ?? true
	};
}

export function buildPomodoroSetConfigMessage(
	partial?: Partial<PomodoroEmbedConfig>
): PomodoroSetConfigMessage {
	return {
		type: 'POMODORO_SET_CONFIG',
		version: 1,
		payload: normalizeEmbedConfig(partial)
	};
}

export function buildPomodoroEmbedUrl(
	context?: PrepinFocusContext | null,
	opts?: Partial<PomodoroEmbedConfig> & { focusMinutes?: number }
): string {
	const cfg = normalizeEmbedConfig(opts);
	const url = new URL(POMODORO_EMBED_URL);
	url.searchParams.set('source', 'prepin');
	url.searchParams.set('theme', cfg.theme);
	url.searchParams.set('bg', cfg.surface);
	url.searchParams.set('accent', cfg.accent);
	url.searchParams.set('focus', String(cfg.focusMinutes));
	url.searchParams.set('shortBreak', String(cfg.shortBreakMinutes));
	url.searchParams.set('longBreak', String(cfg.longBreakMinutes));
	url.searchParams.set('tasks', cfg.showTasks ? '1' : '0');
	url.searchParams.set('sounds', cfg.enableSounds ? '1' : '0');
	if (cfg.hideEmbedButton) {
		url.searchParams.set('hideEmbed', '1');
	}
	if (context) {
		url.searchParams.set('category', context.topicLabel);
		url.searchParams.set('task', context.taskLabel);
		url.searchParams.set('externalId', context.taskId);
	}
	return url.toString();
}

export function computeSessionQuality(durationMs: number, distractions: number): number {
	const mins = Math.max(0, durationMs) / 60_000;
	if (mins <= 0) return 0;
	const safeDistractions = Math.max(0, Number.isFinite(distractions) ? distractions : 0);
	return Math.max(0, Math.round(100 - (safeDistractions / (mins / 60)) * 5));
}

export function formatCountdown(ms: number): string {
	const totalSec = Math.max(0, Math.ceil(ms / 1000));
	const mins = Math.floor(totalSec / 60);
	const secs = totalSec % 60;
	return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStopwatch(ms: number): string {
	const totalSec = Math.max(0, Math.floor(ms / 1000));
	const hours = Math.floor(totalSec / 3600);
	const mins = Math.floor((totalSec % 3600) / 60);
	const secs = totalSec % 60;
	if (hours > 0) {
		return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
	}
	return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatCountdownClock(ms: number): string {
	const totalSec = Math.max(0, Math.ceil(ms / 1000));
	const hours = Math.floor(totalSec / 3600);
	const mins = Math.floor((totalSec % 3600) / 60);
	const secs = totalSec % 60;
	if (hours > 0) {
		return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
	}
	return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatFocusDuration(ms: number): string {
	if (ms <= 0) return '0m';
	if (ms < 60_000) return '<1m';
	const totalMins = Math.round(ms / 60_000);
	if (totalMins < 60) return `${totalMins}m`;
	const hours = Math.floor(totalMins / 60);
	const remMins = totalMins % 60;
	return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

function isTimerMode(value: unknown): value is TimerMode {
	return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

export function parsePomodoroEmbedMessage(event: MessageEvent): ParsedPomodoroMessage | null {
	if (!isTrustedPomodoroOrigin(event)) return null;
	const raw = event.data;
	if (!raw || typeof raw !== 'object') return null;
	const msg = raw as { type?: unknown; payload?: unknown };

	if (msg.type === 'POMODORO_READY') {
		const p = (msg.payload && typeof msg.payload === 'object' ? msg.payload : {}) as Record<
			string,
			unknown
		>;
		return {
			type: 'POMODORO_READY',
			payload: {
				isActive: typeof p.isActive === 'boolean' ? p.isActive : false,
				mode: isTimerMode(p.mode) ? p.mode : 'focus',
				remainingMs:
					typeof p.remainingMs === 'number' && Number.isFinite(p.remainingMs)
						? Math.max(0, p.remainingMs)
						: undefined,
				durationMs:
					typeof p.durationMs === 'number' && Number.isFinite(p.durationMs)
						? Math.max(0, p.durationMs)
						: undefined,
				startedAt:
					typeof p.startedAt === 'number' && Number.isFinite(p.startedAt) ? p.startedAt : null,
				distractions:
					typeof p.distractions === 'number' && Number.isFinite(p.distractions)
						? Math.max(0, Math.round(p.distractions))
						: 0
			}
		};
	}

	if (msg.type === 'POMODORO_STATE_CHANGE' && msg.payload && typeof msg.payload === 'object') {
		const p = msg.payload as Record<string, unknown>;
		if (
			typeof p.isActive !== 'boolean' ||
			!isTimerMode(p.mode) ||
			typeof p.remainingMs !== 'number' ||
			!Number.isFinite(p.remainingMs) ||
			typeof p.durationMs !== 'number' ||
			!Number.isFinite(p.durationMs)
		) {
			return null;
		}
		return {
			type: 'POMODORO_STATE_CHANGE',
			payload: {
				isActive: p.isActive,
				mode: p.mode,
				remainingMs: Math.max(0, p.remainingMs),
				durationMs: Math.max(0, p.durationMs),
				startedAt:
					typeof p.startedAt === 'number' && Number.isFinite(p.startedAt) ? p.startedAt : null,
				distractions:
					typeof p.distractions === 'number' && Number.isFinite(p.distractions)
						? Math.max(0, Math.round(p.distractions))
						: 0,
				activeExternalId: typeof p.activeExternalId === 'string' ? p.activeExternalId : null
			}
		};
	}

	if (msg.type === 'POMODORO_SESSION_COMPLETED' && msg.payload && typeof msg.payload === 'object') {
		const p = msg.payload as Record<string, unknown>;
		if (
			typeof p.sessionId !== 'string' ||
			!p.sessionId ||
			!isTimerMode(p.mode) ||
			typeof p.durationMs !== 'number' ||
			!Number.isFinite(p.durationMs) ||
			p.durationMs <= 0 ||
			typeof p.startedAt !== 'number' ||
			!Number.isFinite(p.startedAt) ||
			typeof p.completedAt !== 'number' ||
			!Number.isFinite(p.completedAt)
		) {
			return null;
		}
		return {
			type: 'POMODORO_SESSION_COMPLETED',
			payload: {
				sessionId: p.sessionId,
				mode: p.mode,
				durationMs: Math.round(p.durationMs),
				startedAt: p.startedAt,
				completedAt: p.completedAt,
				completed: typeof p.completed === 'boolean' ? p.completed : true,
				distractions:
					typeof p.distractions === 'number' && Number.isFinite(p.distractions)
						? Math.max(0, Math.round(p.distractions))
						: 0,
				qualityScore:
					typeof p.qualityScore === 'number' && Number.isFinite(p.qualityScore)
						? Math.max(0, Math.min(100, Math.round(p.qualityScore)))
						: undefined,
				category: typeof p.category === 'string' ? p.category : '',
				externalId: typeof p.externalId === 'string' ? p.externalId : null,
				meta: p.meta && typeof p.meta === 'object' ? (p.meta as Partial<PrepinFocusContext>) : null
			}
		};
	}

	return null;
}

export function trackGroupForCategory(cat: string): TrackGroup {
	if (cat === 'python' || cat === 'database') return 'backend';
	if (cat === 'ai' || cat === 'system-design') return 'ai-systems';
	if (cat === 'dsa' || cat === 'blind75' || cat === 'neetcode150') return 'dsa';
	return 'frontend';
}

export const KEY_ITEM_TIMERS = 'cr-roadmap-timers-v1';
export const KEY_TIMER_PREFS = 'cr-roadmap-timer-prefs-v1';
export const DEFAULT_COUNTDOWN_MINUTES = 25;
export const COUNTDOWN_PRESET_MINUTES = [15, 25, 45, 60] as const;

export type ItemTimerMode = 'countdown' | 'stopwatch';

export interface ItemTimerEntry {
	totalMs: number;
	startedAt: number | null;
	updatedAt: number;
	mode?: ItemTimerMode;
	runTargetMs?: number | null;
	remainingMs?: number | null;
}

export interface ItemTimerPrefs {
	mode: ItemTimerMode;
	countdownMinutes: number;
	updatedAt: number;
}

export type ItemTimerMap = Record<string, ItemTimerEntry>;

const FORBIDDEN_TIMER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function clampCountdownMinutes(minutes: number): number {
	if (!Number.isFinite(minutes)) return DEFAULT_COUNTDOWN_MINUTES;
	return Math.max(1, Math.min(180, Math.round(minutes)));
}

export function sanitizeItemTimerPrefs(raw: unknown): ItemTimerPrefs {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { mode: 'countdown', countdownMinutes: DEFAULT_COUNTDOWN_MINUTES, updatedAt: 0 };
	}
	const rec = raw as Record<string, unknown>;
	return {
		mode: rec.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
		countdownMinutes: clampCountdownMinutes(Number(rec.countdownMinutes)),
		updatedAt:
			typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt >= 0
				? Math.round(rec.updatedAt)
				: 0
	};
}

export function sanitizeItemTimerMap(raw: unknown): ItemTimerMap {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const out: ItemTimerMap = {};
	for (const [key, val] of Object.entries(raw)) {
		if (
			!key ||
			FORBIDDEN_TIMER_KEYS.has(key) ||
			!val ||
			typeof val !== 'object' ||
			Array.isArray(val)
		) {
			continue;
		}
		const rec = val as Record<string, unknown>;
		const totalMs =
			typeof rec.totalMs === 'number' && Number.isFinite(rec.totalMs) && rec.totalMs >= 0
				? Math.round(rec.totalMs)
				: 0;
		const startedAt =
			typeof rec.startedAt === 'number' && Number.isFinite(rec.startedAt) && rec.startedAt > 0
				? Math.round(rec.startedAt)
				: null;
		const updatedAt =
			typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt >= 0
				? Math.round(rec.updatedAt)
				: 0;
		const mode: ItemTimerMode | undefined =
			rec.mode === 'countdown' || rec.mode === 'stopwatch' ? rec.mode : undefined;
		const runTargetMs =
			typeof rec.runTargetMs === 'number' && Number.isFinite(rec.runTargetMs) && rec.runTargetMs > 0
				? Math.round(rec.runTargetMs)
				: null;
		const remainingMs =
			typeof rec.remainingMs === 'number' && Number.isFinite(rec.remainingMs) && rec.remainingMs > 0
				? Math.round(rec.remainingMs)
				: null;

		if (totalMs === 0 && startedAt === null && remainingMs === null) continue;
		const entry: ItemTimerEntry = { totalMs, startedAt, updatedAt };
		if (mode) entry.mode = mode;
		if (runTargetMs !== null) entry.runTargetMs = runTargetMs;
		if (remainingMs !== null) entry.remainingMs = remainingMs;

		Object.defineProperty(out, key, {
			value: entry,
			enumerable: true,
			writable: true,
			configurable: true
		});
	}
	return out;
}

export function mergeItemTimerMaps(localVal: unknown, remoteVal: unknown): ItemTimerMap {
	const local = sanitizeItemTimerMap(localVal);
	const remote = sanitizeItemTimerMap(remoteVal);
	const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
	const merged: ItemTimerMap = {};

	for (const key of keys) {
		const l = local[key];
		const r = remote[key];
		let chosen: ItemTimerEntry;
		if (l && !r) {
			chosen = l;
		} else if (r && !l) {
			chosen = r;
		} else if (l && r) {
			const newer = r.updatedAt >= l.updatedAt ? r : l;
			chosen = {
				totalMs: Math.max(l.totalMs, r.totalMs),
				startedAt: newer.startedAt,
				updatedAt: Math.max(l.updatedAt, r.updatedAt)
			};
			if (newer.mode) chosen.mode = newer.mode;
			if (newer.runTargetMs != null) chosen.runTargetMs = newer.runTargetMs;
			if (newer.remainingMs != null) chosen.remainingMs = newer.remainingMs;
		} else {
			continue;
		}
		Object.defineProperty(merged, key, {
			value: chosen,
			enumerable: true,
			writable: true,
			configurable: true
		});
	}
	return merged;
}
