import { trackEvent } from '$lib/analytics/posthog';
import {
	allQuestions,
	itemByProgressKey,
	progressKey,
	questionToCardSeed
} from '$lib/data/interviewQuestions';
import type { FlattenedQuestion, QuestionItem } from '$lib/data/types';
import type { ResolvedTheme, ThemePreference } from '$lib/gamification/viceTypes';
import {
	CATEGORY_ROUTES,
	dataStructureEntryBySlug,
	patternEntryBySlug
} from '$lib/seo/catalog';
import { studyStore } from '$lib/stores/study.svelte';
import { syncStore } from '$lib/stores/sync.svelte';

export const KEY_PROGRESS = 'cr-roadmap-checks-v1';
export const KEY_HISTORY = 'cr-roadmap-activity-v1';
export const KEY_THEME = 'cr-roadmap-theme-v1';
export const KEY_SIDEBAR = 'cr-roadmap-sidebar-v1';
export const KEY_LAST_SECTION = 'cr-roadmap-last-section-v1';
export const QUEUE_KEY = 'cr-roadmap-concept-queue-v1';
const KEY_SESSION_LANDED = 'cr-roadmap-session-landed-v1';

const STATIC_SECTION_PATHS = new Set<string>([
	...CATEGORY_ROUTES.map((r) => r.path),
	'/dashboard',
	'/notes',
	'/questions',
	'/patterns',
	'/data-structures'
]);

export function normalizeSectionPath(pathname: string): string {
	if (!pathname) return '/';
	const clean = pathname.split('?')[0].split('#')[0];
	if (clean === '/') return '/';
	return clean.replace(/\/+$/, '') || '/';
}

export function isRememberableSection(pathname: string): boolean {
	const path = normalizeSectionPath(pathname);
	if (STATIC_SECTION_PATHS.has(path)) return true;
	if (path.startsWith('/patterns/')) {
		return Boolean(patternEntryBySlug(path.slice('/patterns/'.length)));
	}
	if (path.startsWith('/data-structures/')) {
		return Boolean(dataStructureEntryBySlug(path.slice('/data-structures/'.length)));
	}
	return false;
}

const validProgressKeys = new Set(allQuestions.map((q) => q.pKey));
const legacyKeyMap = new Map(allQuestions.map((q) => [q.id, q.pKey]));

export const storage = {
	get<T>(key: string, fallback: T): T {
		if (typeof window === 'undefined') return fallback;
		try {
			const v = window.localStorage.getItem(key);
			return v === null ? fallback : (JSON.parse(v) as T);
		} catch {
			return fallback;
		}
	},
	set(key: string, value: unknown): boolean {
		if (typeof window === 'undefined') return false;
		try {
			window.localStorage.setItem(key, JSON.stringify(value));
			syncStore.markChecklistChanged(key);
			return true;
		} catch {
			return false;
		}
	}
};

export function localDateKey(d = new Date()): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

function loadChecksFromStorage(): Record<string, boolean> {
	const raw = storage.get<Record<string, unknown>>(KEY_PROGRESS, {});
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const next: Record<string, boolean> = {};
	for (const [k, v] of Object.entries(raw)) {
		if (v !== true) continue;
		const canonical = validProgressKeys.has(k) ? k : legacyKeyMap.get(k);
		if (canonical && validProgressKeys.has(canonical)) next[canonical] = true;
	}
	return next;
}

function loadActivityFromStorage(): Record<string, string[]> {
	const raw = storage.get<Record<string, unknown>>(KEY_HISTORY, {});
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const out: Record<string, string[]> = {};
	for (const [date, list] of Object.entries(raw)) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) continue;
		const seen = new Set<string>();
		const valid: string[] = [];
		for (const k of list) {
			if (typeof k === 'string' && validProgressKeys.has(k) && !seen.has(k)) {
				seen.add(k);
				valid.push(k);
			}
		}
		if (valid.length) out[date] = valid;
	}
	return out;
}

export const uniqueAllQuestions: FlattenedQuestion[] = (() => {
	const seen = new Set<string>();
	const res: FlattenedQuestion[] = [];
	for (const item of allQuestions) {
		if (seen.has(item.pKey)) continue;
		seen.add(item.pKey);
		res.push(item);
	}
	return res;
})();

class RoadmapStore {
	checks = $state<Record<string, boolean>>({});
	activity = $state<Record<string, string[]>>({});
	themePreference = $state<ThemePreference>('dark');
	systemDark = $state(true);
	desktopSidebarCollapsed = $state(false);
	lastVisitedSection = $state<string>('/');
	toastMsg = $state('');
	toastVisible = $state(false);

	private initialized = false;
	private sessionLanded = false;
	private toastTimer: ReturnType<typeof setTimeout> | undefined;

	readonly resolvedTheme = $derived<ResolvedTheme>(
		this.themePreference === 'system' ? (this.systemDark ? 'dark' : 'light') : this.themePreference
	);

	readonly sidebarDone = $derived(uniqueAllQuestions.filter((q) => this.isChecked(q)).length);

	init() {
		if (typeof window === 'undefined') return;
		this.reloadFromStorage();
		if (this.initialized) return;
		this.initialized = true;

		const mqTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
		if (mqTheme) {
			this.systemDark = mqTheme.matches;
			mqTheme.addEventListener?.('change', (e) => {
				this.systemDark = e.matches;
			});
		}

		window.addEventListener('storage', (e) => {
			if (e.key === KEY_PROGRESS || e.key === KEY_HISTORY) {
				this.checks = loadChecksFromStorage();
				this.activity = loadActivityFromStorage();
			}
		});
		window.addEventListener('os:sync-restored', () => {
			this.reloadFromStorage();
		});
	}

	reloadFromStorage() {
		this.checks = loadChecksFromStorage();
		this.activity = loadActivityFromStorage();
		const savedTheme = storage.get<string>(KEY_THEME, 'dark');
		if (
			savedTheme === 'light' ||
			savedTheme === 'dark' ||
			savedTheme === 'system' ||
			savedTheme === 'vice'
		) {
			this.themePreference = savedTheme;
		}
		this.desktopSidebarCollapsed = storage.get<boolean>(KEY_SIDEBAR, false) === true;
		if (typeof window !== 'undefined') {
			try {
				const savedSection = window.localStorage.getItem(KEY_LAST_SECTION);
				if (savedSection && isRememberableSection(savedSection)) {
					this.lastVisitedSection = normalizeSectionPath(savedSection);
				}
			} catch {
				// Ignore storage errors
			}
		}
	}

	recordVisitedSection(pathname: string): void {
		const path = normalizeSectionPath(pathname);
		if (!isRememberableSection(path)) return;
		this.lastVisitedSection = path;
		if (typeof window === 'undefined') return;
		try {
			window.localStorage.setItem(KEY_LAST_SECTION, path);
		} catch {
			// Ignore storage errors
		}
	}

	consumeInitialSectionRedirect(pathname: string, search = '', hash = ''): string | null {
		if (typeof window === 'undefined') return null;
		let alreadyLanded = this.sessionLanded;
		try {
			if (window.sessionStorage.getItem(KEY_SESSION_LANDED) === '1') {
				alreadyLanded = true;
			} else {
				window.sessionStorage.setItem(KEY_SESSION_LANDED, '1');
			}
		} catch {
			// Ignore sessionStorage errors
		}
		this.sessionLanded = true;
		if (alreadyLanded) return null;

		const path = normalizeSectionPath(pathname);
		if (path !== '/' || search || hash) return null;

		try {
			const saved = window.localStorage.getItem(KEY_LAST_SECTION);
			if (saved && isRememberableSection(saved)) {
				const target = normalizeSectionPath(saved);
				if (target !== '/') return target;
			}
		} catch {
			// Ignore localStorage errors
		}
		return null;
	}

	setTheme(choice: ThemePreference) {
		const prev = this.themePreference;
		this.themePreference = choice;
		storage.set(KEY_THEME, choice);
		if (prev !== choice) {
			trackEvent('theme_changed', {
				theme_preference: choice,
				resolved_theme: this.resolvedTheme,
				previous_theme: prev
			});
		}
		if (typeof window !== 'undefined') {
			window.dispatchEvent(new CustomEvent('os:vice-event', { detail: { type: 'theme_changed', theme: choice } }));
		}
	}

	setDesktopSidebarCollapsed(collapsed: boolean) {
		this.desktopSidebarCollapsed = collapsed;
		storage.set(KEY_SIDEBAR, collapsed);
		trackEvent('sidebar_toggled', {
			collapsed,
			device_type: 'desktop'
		});
	}

	showToast(msg: string) {
		this.toastMsg = msg;
		this.toastVisible = true;
		clearTimeout(this.toastTimer);
		this.toastTimer = setTimeout(() => {
			this.toastVisible = false;
		}, 2300);
	}

	isChecked(item: Pick<QuestionItem, 'id' | 'slug'> & { pKey?: string }): boolean {
		return Boolean(this.checks[item.pKey || progressKey(item)]);
	}

	recordActivity(pKey: string, completed: boolean) {
		const next = { ...this.activity };
		for (const [date, list] of Object.entries(next)) {
			const filtered = list.filter((k) => k !== pKey);
			if (filtered.length) next[date] = filtered;
			else delete next[date];
		}
		if (completed) {
			const today = localDateKey();
			next[today] = [...(next[today] || []), pKey];
		}
		this.activity = next;
		storage.set(KEY_HISTORY, next);
	}

	setCheck(
		item: Pick<FlattenedQuestion, 'id' | 'slug' | 'pKey' | 'lists'> &
			Partial<Pick<FlattenedQuestion, 'title' | 'category' | 'track' | 'kind' | 'difficulty' | 'priority' | 'stars'>>,
		checked: boolean,
		source: 'workbench' | 'taxonomy' | 'dashboard' | 'question_page' | 'concept_queue' | 'unknown' = 'unknown'
	) {
		const key = item.pKey;
		const next = { ...this.checks };
		if (checked) next[key] = true;
		else delete next[key];
		this.checks = next;
		storage.set(KEY_PROGRESS, next);
		this.recordActivity(key, checked);
		if (checked) {
			const fullItem = itemByProgressKey.get(key);
			if (fullItem) {
				void studyStore.enrollSolvedCard(questionToCardSeed(fullItem), new Date());
			} else if (item.title && item.difficulty && item.category) {
				void studyStore.enrollSolvedCard(
					questionToCardSeed(item as FlattenedQuestion),
					new Date()
				);
			}
		} else {
			void studyStore.removeIfUnreviewed(key);
		}
		if (checked && typeof window !== 'undefined') {
			window.dispatchEvent(new CustomEvent('os:vice-event', { detail: { type: 'question_solved', key } }));
		}
		if (checked && item.lists && item.lists.length > 1) {
			this.showToast(`Synced across ${item.lists.join(' · ')}`);
		}
		trackEvent('question_completion_toggled', {
			question_key: key,
			question_id: item.id,
			question_title: item.title,
			category: item.category,
			track: item.track,
			kind: item.kind,
			difficulty: item.difficulty,
			priority: item.priority,
			stars: item.stars ?? null,
			completed: checked,
			lists_count: item.lists?.length ?? 0,
			source,
			total_completed_count: Object.keys(next).length
		});
	}

	resetAllProgress() {
		const previousCompleted = Object.keys(this.checks).length;
		this.checks = {};
		this.activity = {};
		storage.set(KEY_PROGRESS, this.checks);
		storage.set(KEY_HISTORY, this.activity);
		this.showToast('Progress reset');
		trackEvent('progress_reset_confirmed', {
			previous_completed_count: previousCompleted
		});
	}
}

export const roadmapStore = new RoadmapStore();
