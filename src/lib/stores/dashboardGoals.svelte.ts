import {
	DEFAULT_DASHBOARD_GOALS,
	type ConceptQueueProgress,
	type DashboardGoals
} from '$lib/analytics/dashboard';
import { QUEUE_KEY } from '$lib/stores/roadmap.svelte';

export const KEY_DASHBOARD_GOALS = 'cr-dashboard-goals-v1';

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
	const num = Number(value);
	if (!Number.isFinite(num)) return fallback;
	return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeGoals(raw: unknown): DashboardGoals {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { ...DEFAULT_DASHBOARD_GOALS };
	}
	const obj = raw as Partial<DashboardGoals>;
	const targetDate =
		typeof obj.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.targetDate)
			? obj.targetDate
			: '';
	return {
		dailyExercises: clampInt(obj.dailyExercises, 1, 50, DEFAULT_DASHBOARD_GOALS.dailyExercises),
		dailyReviews: clampInt(obj.dailyReviews, 1, 200, DEFAULT_DASHBOARD_GOALS.dailyReviews),
		targetDate
	};
}

export function readConceptQueueProgress(): ConceptQueueProgress {
	const draftedIds = new Set<string>();
	const submittedIds = new Set<string>();
	if (typeof window === 'undefined') return { draftedIds, submittedIds };

	try {
		const raw = window.localStorage.getItem(QUEUE_KEY);
		if (!raw) return { draftedIds, submittedIds };
		const parsed = JSON.parse(raw) as {
			drafts?: Record<string, unknown>;
			submitted?: Record<string, unknown>;
		};
		if (parsed?.drafts && typeof parsed.drafts === 'object') {
			for (const [id, val] of Object.entries(parsed.drafts)) {
				if (typeof val === 'string' && val.trim().length > 0) draftedIds.add(id);
			}
		}
		if (parsed?.submitted && typeof parsed.submitted === 'object') {
			for (const [id, val] of Object.entries(parsed.submitted)) {
				if (typeof val === 'string' && val.trim().length > 0) submittedIds.add(id);
			}
		}
	} catch {
		// Ignore malformed storage
	}
	return { draftedIds, submittedIds };
}

class DashboardGoalsStore {
	goals = $state<DashboardGoals>({ ...DEFAULT_DASHBOARD_GOALS });
	conceptProgress = $state<ConceptQueueProgress>({
		draftedIds: new Set(),
		submittedIds: new Set()
	});
	private initialized = false;

	init() {
		if (typeof window === 'undefined') return;
		this.reload();
		if (this.initialized) return;
		this.initialized = true;

		window.addEventListener('storage', (e) => {
			if (e.key === KEY_DASHBOARD_GOALS || e.key === QUEUE_KEY) {
				this.reload();
			}
		});
		window.addEventListener('os:sync-restored', () => {
			this.reload();
		});
	}

	reload() {
		if (typeof window === 'undefined') return;
		try {
			const raw = window.localStorage.getItem(KEY_DASHBOARD_GOALS);
			this.goals = raw ? sanitizeGoals(JSON.parse(raw)) : { ...DEFAULT_DASHBOARD_GOALS };
		} catch {
			this.goals = { ...DEFAULT_DASHBOARD_GOALS };
		}
		this.conceptProgress = readConceptQueueProgress();
	}

	updateGoals(next: Partial<DashboardGoals>) {
		const sanitized = sanitizeGoals({ ...this.goals, ...next });
		this.goals = sanitized;
		if (typeof window === 'undefined') return;
		try {
			window.localStorage.setItem(KEY_DASHBOARD_GOALS, JSON.stringify(sanitized));
		} catch {
			// Ignore quota / restricted storage errors
		}
	}

	resetGoals() {
		this.updateGoals({ ...DEFAULT_DASHBOARD_GOALS });
	}
}

export const dashboardGoalsStore = new DashboardGoalsStore();
