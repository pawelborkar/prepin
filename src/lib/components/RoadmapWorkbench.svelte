<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import NoteEditor from '$lib/components/NoteEditor.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import { computeHeatmapTooltipCoords } from '$lib/utils/heatmapTooltip';
	import {
		allQuestions,
		itemByProgressKey,
		moduleKind,
		modules,
		progressKey
	} from '$lib/data/interviewQuestions';
	import { buildCustomQuestionGuide, type CustomQuestionGuide } from '$lib/data/questionGuide';
	import type { FlattenedQuestion, QuestionItem, QuestionModule, Track } from '$lib/data/types';
	import {
		DATA_STRUCTURE_ENTRIES,
		PATTERN_ENTRIES,
		categoryRouteByCategory,
		getCategoryItems,
		getCategoryModules,
		patternEntryBySlug,
		questionSlug,
		type CategoryRouteMeta
	} from '$lib/seo/catalog';
	import { buildCategoryJsonLd } from '$lib/seo/head';
	import { getNoteSnippet } from '$lib/markdown/render';
	import { formatFocusDuration } from '$lib/focus/protocol';
	import {
		computeConsistencyInsight,
		computeCoreReadinessInsight,
		computePaceForecastInsight,
		computeTodayTargetInsight,
		formatShortMonthDay,
		getExercisePlatformUrl
	} from '$lib/analytics/kpiInsights';
	import {
		appearanceStore,
		type LinkPlatform
	} from '$lib/stores/appearance.svelte';
	import { dashboardGoalsStore } from '$lib/stores/dashboardGoals.svelte';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { QUEUE_KEY, localDateKey, roadmapStore, storage } from '$lib/stores/roadmap.svelte';
	import { createSolvedSrsCard, getExerciseDueStatus } from '$lib/srs/fsrs';
	import { studyStore } from '$lib/stores/study.svelte';
	import { viceStore } from '$lib/stores/vice.svelte';
	import { COMPANION_ORDER, COMPANIONS } from '$lib/gamification/viceCatalog';
	import {
		matchesDifficulty,
		sortByQuestionOrder,
		type DifficultyFilter,
		type QuestionSortOption
	} from '$lib/utils/questionFilters';

	interface Props {
		routeMeta: CategoryRouteMeta;
	}

	let { routeMeta }: Props = $props();

	const MAX_ANSWER = 8000;
	const isDsaCategory = (cat: string) =>
		cat === 'all-dsa' || cat === 'dsa' || cat === 'blind75' || cat === 'neetcode150';
	const listDisplayLabel: Record<string, string> = {
		'MeetAPro FG 300': 'FG 300',
		'Blind 75': 'Blind 75',
		'NeetCode 150': 'NeetCode 150'
	};
	const categoryListName: Record<string, string> = {
		dsa: 'MeetAPro FG 300',
		blind75: 'Blind 75',
		neetcode150: 'NeetCode 150'
	};
	const listSlugToCategory: Record<string, string> = {
		'MeetAPro FG 300': 'dsa',
		'Blind 75': 'blind75',
		'NeetCode 150': 'neetcode150'
	};

	const track = $derived<Track>(routeMeta.track);
	const category = $derived(routeMeta.category);

	let format = $state<'all' | 'theory' | 'concept' | 'output' | 'coding'>('all');
	let priority = $state('all');
	let status = $state<'all' | 'todo' | 'done' | 'notes' | 'due' | 'srs'>('all');
	let search = $state('');
	let difficulty = $state<DifficultyFilter>('all');
	let dsaTech = $state('all');
	let dsaDs = $state('all');
	let dsaFreq = $state('all');
	let dsaPattern = $state('all');
	let notesFilter = $state<'all' | 'with' | 'without'>('all');
	let sortBy = $state<QuestionSortOption>('default');

	type TableColKey = 'done' | 'problem' | 'pattern' | 'difficulty' | 'frequency' | 'notes' | 'status';
	let openColFilter = $state<TableColKey | null>(null);

	let moduleOverrides = $state<Record<string, boolean>>({});
	let openQuestions = $state<Set<string>>(new Set());
	let inlineNoteOpen = $state<Set<string>>(new Set());
	let revealed = $state<Set<string>>(new Set());
	let dueBannerDismissed = $state(false);

	let readinessScope = $state<'core' | 'all'>('core');
	let slot4Mode = $state<'pace' | 'review'>('pace');
	let targetPopoverOpen = $state(false);
	let interviewPopoverOpen = $state(false);
	let spotlightId = $state<string | null>(null);
	let dsaViewMode = $state<'table' | 'modules'>('table');
	let spotlightTimer: ReturnType<typeof setTimeout> | undefined;

	// Reset filters & module overrides when route changes
	let lastRoutePath = untrack(() => routeMeta.path);
	$effect(() => {
		if (routeMeta.path !== lastRoutePath) {
			lastRoutePath = routeMeta.path;
			resetFilters(false);
			moduleOverrides = {};
		}
	});

	let hmScrollEl: HTMLElement | undefined = $state();
	let hmTooltipEl: HTMLDivElement | undefined = $state();
	let hmTooltip = $state<{
		visible: boolean;
		dateStr: string;
		x: number;
		y: number;
	}>({ visible: false, dateStr: '', x: 0, y: 0 });

	// Concept queue state
	const queueBank = allQuestions.filter((item) => item.kind === 'concept');
	const queueIds = new Set(queueBank.map((item) => item.id));
	let queueDrafts = $state<Record<string, string>>({});
	let queueSubmitted = $state<Record<string, string>>({});
	let queuePositions = $state<Record<string, string>>({});
	let queueSaveNote = $state('Your draft stays in this browser when local storage is available.');
	let queueSaveTimer: ReturnType<typeof setTimeout> | undefined;
	let filterTrackTimer: ReturnType<typeof setTimeout> | undefined;
	let lastFilterSignature = '';

	function scheduleFilterTracking() {
		clearTimeout(filterTrackTimer);
		filterTrackTimer = setTimeout(() => {
			if (!hasActiveFilters) return;
			const sig = JSON.stringify([
				category,
				format,
				priority,
				status,
				difficulty,
				dsaTech,
				dsaDs,
				dsaFreq,
				sortBy,
				search.trim().length > 0
			]);
			if (sig === lastFilterSignature) return;
			lastFilterSignature = sig;
			trackEvent('workbench_filters_changed', {
				category,
				track,
				format,
				has_search: search.trim().length > 0,
				search_length: search.trim().length,
				priority,
				difficulty,
				status,
				sort_by: sortBy,
				dsa_tech: dsaTech,
				dsa_ds: dsaDs,
				dsa_freq: dsaFreq,
				results_count: totalShown
			});
		}, 700);
	}

	function loadQueueFromStorage() {
		const storedQ = storage.get<{
			drafts?: Record<string, string>;
			submitted?: Record<string, string>;
			positions?: Record<string, string>;
		}>(QUEUE_KEY, {});
		const d: Record<string, string> = {};
		const s: Record<string, string> = {};
		const p: Record<string, string> = {};
		for (const item of queueBank) {
			const dr = storedQ?.drafts?.[item.id];
			const sb = storedQ?.submitted?.[item.id];
			if (typeof dr === 'string') d[item.id] = dr.slice(0, MAX_ANSWER);
			if (typeof sb === 'string' && sb.trim()) s[item.id] = sb.slice(0, MAX_ANSWER);
		}
		for (const scope of ['all', 'javascript', 'react']) {
			const id = storedQ?.positions?.[scope];
			if (id === 'summary' || (id && queueIds.has(id))) p[scope] = id;
		}
		queueDrafts = d;
		queueSubmitted = s;
		queuePositions = p;
	}

	onMount(() => {
		dashboardGoalsStore.init();
		loadQueueFromStorage();

		const urlParams = new URLSearchParams(window.location.search);
		const qParam = urlParams.get('q');
		if (qParam) {
			search = qParam;
			openVisibleModules();
		}

		if (hmScrollEl) hmScrollEl.scrollLeft = hmScrollEl.scrollWidth;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				if (hmTooltip.visible) hmTooltip.visible = false;
				targetPopoverOpen = false;
				interviewPopoverOpen = false;
				openColFilter = null;
			}
		};
		const onDocumentClick = () => {
			targetPopoverOpen = false;
			interviewPopoverOpen = false;
			openColFilter = null;
		};
		const onPointerDown = (e: PointerEvent) => {
			if (!hmTooltip.visible) return;
			const target = e.target as Element | null;
			if (!target?.closest('.cr-hm-cell, .cr-hm-tooltip')) {
				hmTooltip.visible = false;
			}
		};
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('click', onDocumentClick);

		// Lightweight integration API preserved
		(window as unknown as { CodingRoadmap: unknown }).CodingRoadmap = {
			mount: () => document.getElementById('cr-app'),
			setTrack: (next: Track) =>
				void goto(next === 'long' ? '/python' : '/'),
			setTheme: (choice: 'light' | 'dark' | 'system' | 'vice') => roadmapStore.setTheme(choice),
			getProgress: () => {
				const uniqueAll = new Set(allQuestions.map((q) => q.pKey));
				const completed = [...uniqueAll].filter((k) => roadmapStore.checks[k]).length;
				return { completed, total: uniqueAll.size };
			},
			getActivity: () => ({ ...roadmapStore.activity }),
			getExercises: () =>
				allQuestions.map((q) => ({
					id: q.id,
					slug: q.slug || null,
					title: q.title,
					track: q.track,
					category: q.category,
					kind: q.kind,
					priority: q.priority,
					difficulty: q.difficulty,
					stars: q.stars || null,
					tech: q.tech || null,
					ds: q.ds || null,
					completed: roadmapStore.isChecked(q)
				}))
		};

		return () => {
			clearTimeout(spotlightTimer);
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('click', onDocumentClick);
		};
	});

	$effect(() => {
		if (!hmTooltip.visible || typeof window === 'undefined') return;
		const dismiss = () => {
			hmTooltip.visible = false;
		};
		window.addEventListener('scroll', dismiss, { passive: true, once: true });
		return () => {
			window.removeEventListener('scroll', dismiss);
		};
	});

	const isChecked = (item: Pick<QuestionItem, 'id' | 'slug'> & { pKey?: string }) =>
		roadmapStore.isChecked(item);

	const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);
	const diffClass = (d: string) =>
		d === 'Easy' ? 'cr-diff--easy' : d === 'Medium' ? 'cr-diff--medium' : d === 'Hard' ? 'cr-diff--hard' : '';

	function uniqueTrackQuestions(targetTrack: Track) {
		const seen = new Set<string>();
		const res: FlattenedQuestion[] = [];
		for (const item of allQuestions) {
			if (item.track !== targetTrack || seen.has(item.pKey)) continue;
			seen.add(item.pKey);
			res.push(item);
		}
		return res;
	}

	function listStats(cat: string, targetTrack: Track = 'short') {
		const items = allQuestions.filter((i) => i.track === targetTrack && i.category === cat);
		const done = items.filter(isChecked).length;
		return { done, total: items.length, items };
	}

	const categoryModules = $derived(getCategoryModules(routeMeta.category, routeMeta.track));
	const categoryItems = $derived(getCategoryItems(routeMeta.category, routeMeta.track));
	const isDsaView = $derived(track === 'short' && isDsaCategory(category));
	const isLong = $derived(track === 'long');
	const hasOutputMod = $derived(categoryModules.some((m) => moduleKind(m) === 'output'));
	const inQueue = $derived(track === 'short' && format === 'concept' && !isDsaView);

	const statItems = $derived(categoryItems);
	const statDone = $derived(statItems.filter(isChecked).length);
	const statP0Remaining = $derived(
		statItems.filter((item) => item.priority === 'P0' && !isChecked(item)).length
	);
	const statPct = $derived(pct(statDone, statItems.length));
	const viceSnap = $derived(viceStore.snapshot);

	const statEasy = $derived(statItems.filter((i) => i.difficulty === 'Easy'));
	const statMed = $derived(statItems.filter((i) => i.difficulty === 'Medium'));
	const statHard = $derived(statItems.filter((i) => i.difficulty === 'Hard'));

	const todayKeyStr = $derived(localDateKey());
	const solvedTodayCount = $derived((roadmapStore.activity[todayKeyStr] || []).length);
	const totalGlobalSolved = $derived(Object.keys(roadmapStore.checks).length);

	const todayInsight = $derived(
		computeTodayTargetInsight({
			solvedToday: solvedTodayCount,
			dailyTarget: dashboardGoalsStore.goals.dailyExercises,
			totalSolved: totalGlobalSolved
		})
	);

	const consistencyInsight = $derived(
		computeConsistencyInsight({
			activity: roadmapStore.activity,
			totalSolved: totalGlobalSolved,
			weeklyGoalDays: 5,
			todayGoalHit: todayInsight.goalHit
		})
	);

	const readinessInsight = $derived(
		computeCoreReadinessInsight({
			items: statItems,
			isChecked: (i) => isChecked(i),
			isDsa: isDsaView,
			scope: readinessScope
		})
	);

	const paceInsight = $derived(
		computePaceForecastInsight({
			activity: roadmapStore.activity,
			dailyTarget: dashboardGoalsStore.goals.dailyExercises,
			essentialsSolved: readinessInsight.essentialsSolved,
			essentialsTotal: readinessInsight.essentialsTotal,
			interviewDate: dashboardGoalsStore.goals.targetDate
		})
	);

	const dueBreakdown = $derived.by(() => {
		const now = Date.now();
		const todayStart = new Date();
		todayStart.setHours(0, 0, 0, 0);
		const todayMs = todayStart.getTime();
		let overdue = 0;
		let dueToday = 0;
		for (const c of studyStore.dueCards) {
			const dueMs = new Date(c.card.due).getTime();
			if (dueMs < todayMs && Number.isFinite(dueMs)) overdue += 1;
			else if (dueMs <= now || !Number.isFinite(dueMs)) dueToday += 1;
		}
		return { overdue, dueToday, total: studyStore.dueCount };
	});

	const essentialsFilterActive = $derived(isDsaView ? dsaFreq === '4+' : priority === 'P0');

	const displayHeaderTitle = $derived(routeMeta.h1);

	const dsaFilterOptions = $derived.by(() => {
		if (!isDsaView) {
			return {
				techs: [] as [string, number][],
				dss: [] as [string, number][],
				patterns: [] as [string, number][]
			};
		}
		const tc = new Map<string, number>();
		const ds = new Map<string, number>();
		const pt = new Map<string, number>();
		const seenPatternKeys = new Set<string>();
		for (const item of categoryItems) {
			for (const t of item.tech || []) tc.set(t, (tc.get(t) || 0) + 1);
			for (const d of item.ds || []) ds.set(d, (ds.get(d) || 0) + 1);
		}
		for (const mod of categoryModules) {
			for (const item of mod.items) {
				const pk = progressKey(item);
				if (seenPatternKeys.has(pk)) continue;
				seenPatternKeys.add(pk);
				const pat = item.pattern || mod.name;
				pt.set(pat, (pt.get(pat) || 0) + 1);
			}
		}
		return {
			techs: [...tc.entries()].sort((a, b) => a[0].localeCompare(b[0])),
			dss: [...ds.entries()].sort((a, b) => a[0].localeCompare(b[0])),
			patterns: [...pt.entries()].sort((a, b) => a[0].localeCompare(b[0]))
		};
	});

	const hasActiveFilters = $derived.by(() => {
		if (
			search.trim() ||
			status !== 'all' ||
			difficulty !== 'all' ||
			notesFilter !== 'all' ||
			sortBy !== 'default'
		) {
			return true;
		}
		if (isDsaView) {
			return dsaTech !== 'all' || dsaDs !== 'all' || dsaFreq !== 'all' || dsaPattern !== 'all';
		}
		return priority !== 'all';
	});

	function matchesFreqFilter(item: QuestionItem): boolean {
		const s = item.stars || 0;
		if (dsaFreq === '5') return s === 5;
		if (dsaFreq === '4+') return s >= 4;
		if (dsaFreq === '3+') return s >= 3;
		if (dsaFreq === '2') return s === 2;
		if (dsaFreq === '1') return s === 1;
		return true;
	}

	function filteredItemsForModule(mod: QuestionModule): FlattenedQuestion[] {
		const dsaMode = isDsaView;
		const s = search.trim().toLowerCase();
		const terms = s ? s.split(/\s+/) : [];

		const matched = mod.items
			.map((item) => ({
				...item,
				moduleId: mod.id,
				track: mod.track,
				category: mod.category,
				kind: moduleKind(mod),
				pKey: progressKey(item)
			}))
			.filter((item) => {
				const noteText = studyStore.getNote(`item:${item.pKey}`)?.markdown ?? '';
				const hasItemNote = noteText.trim().length > 0;
				if (status === 'done' && !isChecked(item)) return false;
				if (status === 'todo' && isChecked(item)) return false;
				if (status === 'notes' && !hasItemNote) return false;
				if (status === 'due' && !studyStore.isDue(item.pKey)) return false;
				if (status === 'srs' && !studyStore.hasCard(item.pKey)) return false;
				if (notesFilter === 'with' && !hasItemNote) return false;
				if (notesFilter === 'without' && hasItemNote) return false;

				if (!matchesDifficulty(item, difficulty)) return false;

				if (dsaMode) {
					if (dsaPattern !== 'all' && (item.pattern || mod.name) !== dsaPattern) return false;
					if (dsaTech !== 'all' && !(item.tech || []).includes(dsaTech)) return false;
					if (dsaDs !== 'all' && !(item.ds || []).includes(dsaDs)) return false;
					if (!matchesFreqFilter(item)) return false;
				} else {
					if (priority !== 'all' && item.priority !== priority) return false;
				}

				if (!terms.length) return true;
				const searchable = [
					item.title,
					item.brief,
					item.code,
					item.difficulty,
					noteText,
					...(item.tech || []),
					...(item.ds || []),
					...(item.lists || []),
					...(item.csvTopics || []),
					mod.name,
					mod.description
				]
					.filter(Boolean)
					.join(' ')
					.toLowerCase();
				return terms.every((term) => searchable.includes(term));
			});

		const todayStart = new Date();
		todayStart.setHours(0, 0, 0, 0);
		const todayStartMs = todayStart.getTime();
		return sortByQuestionOrder(matched, sortBy, (item) => item, {
			getPattern: (item) => item.pattern || mod.name,
			isDone: (item) => isChecked(item),
			hasNote: (item) => studyStore.hasNote(`item:${item.pKey}`),
			getStatusRank: (item) => itemStatusRank(item, todayStartMs)
		});
	}

	const visibleRows = $derived.by(() =>
		categoryModules
			.filter((mod) => format === 'all' || moduleKind(mod) === format)
			.map((mod) => ({ mod, items: filteredItemsForModule(mod) }))
			.filter((row) => row.items.length > 0)
	);

	const totalShown = $derived(visibleRows.reduce((n, r) => n + r.items.length, 0));

	function itemStatusRank(item: FlattenedQuestion, todayStartMs: number): number {
		const cardRec = studyStore.cardsByKey.get(item.pKey);
		const dueStatus = getExerciseDueStatus(cardRec);
		if (dueStatus?.kind === 'overdue') return 0;
		if (dueStatus?.kind === 'due_today') return 1;
		const completed = isChecked(item);
		if (!completed && recommendedNextPKey === item.pKey) return 2;
		if (!dueStatus) return completed ? 5 : 3;
		const dueMs = new Date(cardRec!.card.due).getTime();
		return 4 + Math.min(0.99, Math.max(0, dueMs - todayStartMs) / 1e13);
	}

	const flatTableRows = $derived.by(() => {
		const rows = visibleRows.flatMap(({ mod, items }) => items.map((item) => ({ item, mod })));
		if (sortBy === 'default') return rows;
		const todayStart = new Date();
		todayStart.setHours(0, 0, 0, 0);
		const todayStartMs = todayStart.getTime();
		return sortByQuestionOrder(rows, sortBy, (r) => r.item, {
			getPattern: (r) => r.item.pattern || r.mod.name,
			isDone: (r) => isChecked(r.item),
			hasNote: (r) => studyStore.hasNote(`item:${r.item.pKey}`),
			getStatusRank: (r) => itemStatusRank(r.item, todayStartMs)
		});
	});

	const recommendedNextPKey = $derived.by(() => {
		const unsolved = statItems.filter((i) => !isChecked(i));
		const essential = unsolved.find((i) => (isDsaView ? (i.stars ?? 0) >= 4 : i.priority === 'P0'));
		return (essential ?? unsolved[0])?.pKey ?? null;
	});

	const SORT_LABELS: Record<QuestionSortOption, string> = {
		default: 'Default order',
		'done-desc': 'Done first',
		'done-asc': 'To do first',
		'title-asc': 'Problem A–Z',
		'title-desc': 'Problem Z–A',
		'pattern-asc': 'Pattern A–Z',
		'pattern-desc': 'Pattern Z–A',
		'diff-asc': 'Difficulty Easy → Hard',
		'diff-desc': 'Difficulty Hard → Easy',
		'freq-desc': 'Frequency High → Low',
		'freq-asc': 'Frequency Low → High',
		'notes-desc': 'Notes first',
		'notes-asc': 'No notes first',
		'status-asc': 'Status Priority',
		'status-desc': 'Status Reverse'
	};

	const activeFilterParts = $derived.by(() => {
		const parts: string[] = [];
		if (essentialsFilterActive) parts.push(isDsaView ? '4–5★ Essentials' : 'P0 Essentials');
		else if (isDsaView && dsaFreq !== 'all') parts.push(`${dsaFreq}★`);
		else if (!isDsaView && priority !== 'all') parts.push(priority);
		if (dsaPattern !== 'all') parts.push(dsaPattern);
		if (difficulty !== 'all') parts.push(difficulty === 'Medium' ? 'Med' : difficulty);
		if (dsaTech !== 'all') parts.push(dsaTech);
		if (dsaDs !== 'all') parts.push(dsaDs);
		if (notesFilter === 'with') parts.push('Has notes');
		else if (notesFilter === 'without') parts.push('No notes');
		if (status === 'due') parts.push('Due for review');
		else if (status === 'srs') parts.push('In Daily Review');
		else if (status === 'done') parts.push('Completed');
		else if (status === 'todo') parts.push('To do');
		else if (status !== 'all') parts.push(status);
		if (search.trim()) parts.push(`"${search.trim()}"`);
		if (sortBy !== 'default') parts.push(SORT_LABELS[sortBy]);
		return parts;
	});

	const reviewNote = $derived.by(() => {
		if (isLong && format === 'coding') {
			return 'Solve the practice prompt or design the system first, then reveal the approach.';
		}
		return (
			({
				all: 'Try explaining the rule or predicting the result before revealing the answer.',
				theory: 'Answer aloud, give an example, then compare with the model answer.',
				concept: 'Explain what happens and why. Submit to compare your reasoning. No automatic grading.',
				output: 'Trace the exact log order, error or visible UI before revealing the answer.',
				coding: 'Implement the requirements first, then test edge cases without hints.'
			})[format] || ''
		);
	});

	// Heatmap model (53 weeks)
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	const heatLevel = (count: number) =>
		count <= 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4;

	function formatDateDisplay(dateStr: string): string {
		const [y, m, d] = dateStr.split('-').map(Number);
		const dt = new Date(y, m - 1, d);
		return `${DAYS_SHORT[dt.getDay()]}, ${MONTHS[m - 1]} ${d}, ${y}`;
	}

	const heatmapData = $derived.by(() => {
		const now = new Date();
		const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
		const todayDow = today.getDay();
		const WEEKS = 53;
		const startDate = new Date(
			today.getFullYear(),
			today.getMonth(),
			today.getDate() - ((WEEKS - 1) * 7 + todayDow)
		);

		let totalYear = 0;
		let activeDays = 0;
		const cells: Array<{ empty: boolean; date?: string; level?: number; aria?: string }> = [];
		const monthLabels = new Array<string>(WEEKS).fill('');

		for (let col = 0; col < WEEKS; col++) {
			let colMonthLabel = '';
			for (let row = 0; row < 7; row++) {
				const dt = new Date(
					startDate.getFullYear(),
					startDate.getMonth(),
					startDate.getDate() + col * 7 + row
				);
				if (dt > today) {
					cells.push({ empty: true });
					continue;
				}
				if (dt.getDate() === 1) colMonthLabel = MONTHS[dt.getMonth()];
				else if (col === 0 && row === 0 && dt.getDate() <= 7) colMonthLabel = MONTHS[dt.getMonth()];

				const key = localDateKey(dt);
				const cnt = (roadmapStore.activity[key] || []).length;
				if (cnt > 0) {
					totalYear += cnt;
					activeDays++;
				}
				const lvl = heatLevel(cnt);
				cells.push({
					empty: false,
					date: key,
					level: lvl,
					aria: `${formatDateDisplay(key)}: ${cnt} ${cnt === 1 ? 'problem' : 'problems'} solved`
				});
			}
			monthLabels[col] = colMonthLabel;
		}

		let streak = 0;
		const todayKey = localDateKey(today);
		const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
		let cursor: Date | null =
			(roadmapStore.activity[todayKey]?.length || 0) > 0
				? today
				: (roadmapStore.activity[localDateKey(yesterday)]?.length || 0) > 0
					? yesterday
					: null;
		while (cursor) {
			const k = localDateKey(cursor);
			if ((roadmapStore.activity[k]?.length || 0) > 0) {
				streak++;
				cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
			} else {
				break;
			}
		}

		return { WEEKS, totalYear, activeDays, streak, cells, monthLabels };
	});

	async function showHmTooltip(cell: HTMLElement, dateStr: string) {
		const count = (roadmapStore.activity[dateStr] || []).length;
		trackEvent('heatmap_cell_inspected', {
			surface: 'workbench',
			date: dateStr,
			count
		});
		const initial = computeHeatmapTooltipCoords(cell.getBoundingClientRect());
		hmTooltip = {
			visible: true,
			dateStr,
			x: initial.x,
			y: initial.y
		};
		await tick();
		if (!hmTooltip.visible || hmTooltip.dateStr !== dateStr || !hmTooltipEl || !cell.isConnected) {
			return;
		}
		const measured = computeHeatmapTooltipCoords(
			cell.getBoundingClientRect(),
			hmTooltipEl.getBoundingClientRect()
		);
		if (measured.x !== hmTooltip.x || measured.y !== hmTooltip.y) {
			hmTooltip.x = measured.x;
			hmTooltip.y = measured.y;
		}
	}

	function handleHeatmapTarget(target: EventTarget | null) {
		const cell = (target as Element | null)?.closest<HTMLElement>('.cr-hm-cell[data-date]');
		const date = cell?.dataset.date;
		if (cell && date) {
			showHmTooltip(cell, date);
		}
	}

	function resetFilters(trackReset = true) {
		const hadFilters = hasActiveFilters;
		clearTimeout(filterTrackTimer);
		lastFilterSignature = '';
		priority = 'all';
		status = 'all';
		search = '';
		format = 'all';
		difficulty = 'all';
		dsaTech = 'all';
		dsaDs = 'all';
		dsaFreq = 'all';
		dsaPattern = 'all';
		notesFilter = 'all';
		sortBy = 'default';
		openColFilter = null;
		spotlightId = null;
		if (trackReset && hadFilters) {
			trackEvent('workbench_filters_reset', { category, track });
		}
	}

	function clearFilters() {
		resetFilters(true);
	}

	function closeAllPopovers() {
		targetPopoverOpen = false;
		interviewPopoverOpen = false;
		openColFilter = null;
	}

	const COL_SORT_CYCLE: Record<TableColKey, [QuestionSortOption, QuestionSortOption]> = {
		done: ['done-desc', 'done-asc'],
		problem: ['title-asc', 'title-desc'],
		pattern: ['pattern-asc', 'pattern-desc'],
		difficulty: ['diff-asc', 'diff-desc'],
		frequency: ['freq-desc', 'freq-asc'],
		notes: ['notes-desc', 'notes-asc'],
		status: ['status-asc', 'status-desc']
	};

	function toggleColumnSort(col: TableColKey) {
		const [first, second] = COL_SORT_CYCLE[col];
		if (sortBy === first) sortBy = second;
		else if (sortBy === second) sortBy = 'default';
		else sortBy = first;
		scheduleFilterTracking();
	}

	function colSortDir(col: TableColKey): 'asc' | 'desc' | null {
		const [first, second] = COL_SORT_CYCLE[col];
		if (sortBy === first) {
			return first.endsWith('-asc') ? 'asc' : 'desc';
		}
		if (sortBy === second) {
			return second.endsWith('-asc') ? 'asc' : 'desc';
		}
		return null;
	}

	function toggleColFilter(col: TableColKey, e: MouseEvent) {
		e.stopPropagation();
		const next = openColFilter === col ? null : col;
		targetPopoverOpen = false;
		interviewPopoverOpen = false;
		openColFilter = next;
	}

	function isColFiltered(col: TableColKey): boolean {
		switch (col) {
			case 'done':
				return status === 'done' || status === 'todo';
			case 'problem':
				return search.trim().length > 0;
			case 'pattern':
				return dsaPattern !== 'all';
			case 'difficulty':
				return difficulty !== 'all';
			case 'frequency':
				return dsaFreq !== 'all';
			case 'notes':
				return notesFilter !== 'all' || status === 'notes';
			case 'status':
				return status !== 'all';
		}
	}

	function setLinkPlatform(platform: LinkPlatform) {
		appearanceStore.setLinkPlatform(platform);
		roadmapStore.showToast(
			`Problem titles now link to ${platform === 'leetcode' ? 'LeetCode' : 'NeetCode'}`
		);
	}

	function toggleExercise(item: FlattenedQuestion, checked: boolean) {
		const wasEnrolled = studyStore.hasCard(item.pKey);
		roadmapStore.setCheck(item, checked, 'workbench');
		if (checked && spotlightId === item.pKey) {
			spotlightId = null;
		}
		if (checked) {
			const nextToday = (roadmapStore.activity[localDateKey()] || []).length;
			const target = dashboardGoalsStore.goals.dailyExercises;
			if (nextToday === target) {
				roadmapStore.showToast('Daily target hit! Streak locked in for today.');
			} else if (nextToday > target) {
				roadmapStore.showToast(`+${nextToday - target} bonus problem solved today!`);
			} else if (!wasEnrolled) {
				const preview = createSolvedSrsCard(
					{
						key: item.pKey,
						page: 'interview-questions',
						category: item.category,
						title: item.title,
						front: item.brief,
						back: item.brief
					},
					new Date()
				);
				const dueStatus = getExerciseDueStatus(preview, new Date());
				roadmapStore.showToast(
					dueStatus
						? `Solved · Next repetition ${dueStatus.label}`
						: 'Solved · Scheduled for spaced repetition'
				);
			}
		}
	}

	function jumpToNextRecommended() {
		closeAllPopovers();
		const targetItems = statItems.filter((i) => !isChecked(i));
		const next =
			targetItems.find((i) => (isDsaView ? (i.stars ?? 0) >= 4 : i.priority === 'P0')) ||
			targetItems[0];

		if (!next) {
			roadmapStore.showToast('All exercises in this view are solved!');
			return;
		}

		// Clear conflicting filters so the recommended exercise is visible
		priority = 'all';
		status = 'all';
		search = '';
		difficulty = 'all';
		dsaTech = 'all';
		dsaDs = 'all';
		dsaFreq = 'all';
		dsaPattern = 'all';
		notesFilter = 'all';
		format = 'all';
		moduleOverrides = { ...moduleOverrides, [next.moduleId]: true };
		spotlightId = next.pKey;
		clearTimeout(spotlightTimer);
		spotlightTimer = setTimeout(() => {
			if (spotlightId === next.pKey) spotlightId = null;
		}, 1600);

		roadmapStore.showToast(`Highlighted next up: "${next.title}"`);
		void tick().then(() => {
			const rowEl =
				document.getElementById(`ex-row-${next.id}`) ||
				document.getElementById(`cr-q-${next.id}`);
			rowEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		});
	}

	function toggleEssentialsFilter() {
		closeAllPopovers();
		if (isDsaView) {
			dsaFreq = dsaFreq === '4+' ? 'all' : '4+';
			roadmapStore.showToast(
				dsaFreq === '4+' ? 'Filtered table to 4–5★ Essentials' : 'Cleared Essentials filter'
			);
		} else {
			priority = priority === 'P0' ? 'all' : 'P0';
			roadmapStore.showToast(
				priority === 'P0' ? 'Filtered table to P0 Essentials' : 'Cleared Essentials filter'
			);
		}
		scheduleFilterTracking();
	}

	function toggleDifficultyFilter(diff: 'Easy' | 'Medium' | 'Hard') {
		closeAllPopovers();
		difficulty = difficulty === diff ? 'all' : diff;
		scheduleFilterTracking();
	}

	function setReadinessScope(scope: 'core' | 'all') {
		readinessScope = scope;
	}

	function toggleTargetPopover(e: MouseEvent) {
		e.stopPropagation();
		const next = !targetPopoverOpen;
		closeAllPopovers();
		targetPopoverOpen = next;
	}

	function setDailyTarget(num: number) {
		dashboardGoalsStore.updateGoals({ dailyExercises: num });
		closeAllPopovers();
		roadmapStore.showToast(`Daily target set to ${num} problem${num > 1 ? 's' : ''}/day`);
	}

	function setSlot4Mode(mode: 'pace' | 'review') {
		closeAllPopovers();
		slot4Mode = mode;
		if (mode === 'pace' && status === 'due') {
			status = 'all';
		}
	}

	function handleSlot4Click() {
		if (slot4Mode === 'review') {
			status = status === 'due' ? 'all' : 'due';
			roadmapStore.showToast(
				status === 'due' ? 'Showing exercises due for review' : 'Cleared review filter'
			);
		} else {
			const next = !interviewPopoverOpen;
			closeAllPopovers();
			interviewPopoverOpen = next;
		}
	}

	function handleSlot4Action(e: MouseEvent) {
		e.stopPropagation();
		handleSlot4Click();
	}

	function setInterviewInDays(days: number) {
		const d = new Date();
		d.setDate(d.getDate() + days);
		const iso = localDateKey(d);
		dashboardGoalsStore.updateGoals({ targetDate: iso });
		roadmapStore.showToast(`Interview target set for ${formatShortMonthDay(d)}`);
	}

	function setCustomInterviewDate(val: string) {
		if (!val) return;
		dashboardGoalsStore.updateGoals({ targetDate: val });
	}

	function clearInterviewDate() {
		dashboardGoalsStore.updateGoals({ targetDate: '' });
		closeAllPopovers();
	}

	function syncTargetToInterview() {
		const rec = paceInsight.recommendedDailyGoal;
		dashboardGoalsStore.updateGoals({ dailyExercises: rec });
		closeAllPopovers();
		roadmapStore.showToast(`Daily target synced to ${rec}/day`);
	}

	function selectFormat(nextFormat: 'all' | 'theory' | 'concept' | 'output' | 'coding') {
		if (format !== nextFormat) {
			trackEvent('workbench_format_changed', {
				category,
				track,
				format: nextFormat
			});
		}
		format = nextFormat;
		if (nextFormat !== 'concept' && (nextFormat !== 'all' || search.trim())) {
			openVisibleModules();
		}
	}

	function openVisibleModules() {
		const next = { ...moduleOverrides };
		for (const { mod } of visibleRows) next[mod.id] = true;
		moduleOverrides = next;
	}

	function toggleModule(id: string) {
		const current = moduleOverrides[id] ?? true;
		const expanded = !current;
		moduleOverrides = { ...moduleOverrides, [id]: expanded };
		trackEvent('module_toggled', {
			module_id: id,
			category,
			expanded
		});
	}

	function toggleQuestion(id: string) {
		const next = new Set(openQuestions);
		const expanded = !next.has(id);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		openQuestions = next;
		trackEvent('question_details_toggled', {
			question_id: id,
			category,
			expanded
		});
	}

	function openInlineNote(id: string) {
		const next = new Set(inlineNoteOpen);
		next.add(id);
		inlineNoteOpen = next;
		trackEvent('inline_note_opened', { question_id: id, category });
	}

	function practiceNext() {
		const nextItems = visibleRows.flatMap(({ mod, items }) =>
			items.filter((i) => !isChecked(i)).map((i) => ({ ...i, moduleId: mod.id }))
		);
		const next = nextItems.find((i) => i.priority === 'P0') || nextItems[0];
		trackEvent('practice_next_clicked', {
			category,
			track,
			found: Boolean(next),
			target_question_id: next?.id ?? null,
			target_priority: next?.priority ?? null,
			target_kind: next?.kind ?? null
		});
		if (!next) {
			roadmapStore.showToast('No unfinished exercises in this view.');
			return;
		}
		if (queueIds.has(next.id)) {
			openQuestionInQueue(next.id);
			return;
		}
		moduleOverrides = { ...moduleOverrides, [next.moduleId]: true };
		openQuestions = new Set([...openQuestions, next.id]);
		spotlightId = next.pKey;
		clearTimeout(spotlightTimer);
		spotlightTimer = setTimeout(() => {
			if (spotlightId === next.pKey) spotlightId = null;
		}, 1600);
		const rNext = new Set(revealed);
		rNext.delete(next.id);
		revealed = rNext;
		queueMicrotask(() => {
			(
				document.getElementById(`ex-row-${next.id}`) ||
				document.getElementById(`cr-q-${next.id}`)
			)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		});
	}

	// Concept Queue helpers
	const queueItems = $derived(
		queueBank.filter((item) => category === 'all' || item.category === category)
	);
	const activeQueueItem = $derived.by(() => {
		if (queuePositions[category] === 'summary') return null;
		return (
			queueItems.find((i) => i.id === queuePositions[category]) ||
			queueItems.find((i) => !queueSubmitted[i.id]) ||
			queueItems[0] ||
			null
		);
	});
	const queueAnsweredCount = $derived(queueItems.filter((i) => Boolean(queueSubmitted[i.id])).length);
	const queueReviewedCount = $derived(queueItems.filter(isChecked).length);

	function storeQueue() {
		return storage.set(QUEUE_KEY, {
			drafts: queueDrafts,
			submitted: queueSubmitted,
			positions: queuePositions
		});
	}

	function openQuestionInQueue(id: string) {
		if (!queueIds.has(id)) return;
		format = 'concept';
		queuePositions = { ...queuePositions, [category]: id };
		storeQueue();
	}

	function updateQueueDraft(id: string, val: string) {
		queueDrafts = { ...queueDrafts, [id]: val.slice(0, MAX_ANSWER) };
		const saved = storeQueue();
		clearTimeout(queueSaveTimer);
		queueSaveTimer = setTimeout(() => {
			queueSaveNote = saved
				? queueSubmitted[id]
					? 'Revision saved as a draft.'
					: 'Draft saved.'
				: 'Draft kept for this session only.';
		}, 350);
	}

	function submitQueueAnswer(e: Event) {
		e.preventDefault();
		if (!activeQueueItem) return;
		const val = (queueDrafts[activeQueueItem.id] ?? queueSubmitted[activeQueueItem.id] ?? '').trim();
		if (!val) {
			queueSaveNote = 'Write an answer before submitting, or skip this question.';
			return;
		}
		const isRevision = Boolean(queueSubmitted[activeQueueItem.id]);
		const trimmed = val.slice(0, MAX_ANSWER);
		queueSubmitted = { ...queueSubmitted, [activeQueueItem.id]: trimmed };
		queueDrafts = { ...queueDrafts, [activeQueueItem.id]: trimmed };
		queuePositions = { ...queuePositions, [category]: activeQueueItem.id };
		storeQueue();
		queueSaveNote = 'Submitted for self-review. You can edit your answer.';
		trackEvent('concept_queue_answer_submitted', {
			question_id: activeQueueItem.id,
			question_key: activeQueueItem.pKey,
			category: activeQueueItem.category,
			answer_length: trimmed.length,
			is_revision: isRevision
		});
	}

	function runNoteForCategory(cat: string): string {
		return (
			({
				react: 'React · JSX with createRoot and no React Compiler. Follow the stated actions.',
				python: 'Python 3 · Trace execution, output, or bug before revealing.',
				database: 'PostgreSQL · Trace the SQL query result or behavior before revealing.',
				ai: 'Applied AI · Analyze the snippet before revealing.',
				systems: 'System Design · Analyze the scenario before revealing.'
			})[cat] || 'JavaScript · Evaluate as a fresh script in a modern browser.'
		);
	}

	function catIconName(cat: string): string {
		return (
			({
				javascript: 'code',
				react: 'layers',
				machine: 'terminal',
				dsa: 'book',
				blind75: 'target',
				neetcode150: 'layers',
				python: 'code',
				database: 'grid',
				ai: 'activity',
				systems: 'layers'
			})[cat] || 'grid'
		);
	}

	function hostnameOf(urlStr: string, fallback: string): string {
		try {
			return new URL(urlStr).hostname;
		} catch {
			return fallback;
		}
	}

	const jsonLd = $derived(buildCategoryJsonLd(routeMeta, categoryModules, categoryItems));
	const topPatterns = PATTERN_ENTRIES.filter((p) => p.indexable).slice(0, 10);
	const topDataStructures = DATA_STRUCTURE_ENTRIES.slice(0, 8);
</script>

<SeoHead
	title={routeMeta.title}
	description={routeMeta.description}
	path={routeMeta.path}
	ogTitle={routeMeta.title}
	ogDescription={routeMeta.ogDescription}
	keywords={routeMeta.keywords}
	{jsonLd}
/>

<AppShell
	activePath={routeMeta.path}
	onRestored={loadQueueFromStorage}
>
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			{#if routeMeta.path === '/'}
				<span>{track === 'short' ? 'Short-Term' : 'Long-Term (80/20)'} /</span>
				<span>{routeMeta.h1}</span>
			{:else}
				<a href="/">Home</a>
				<span aria-hidden="true">/</span>
				<span>{track === 'short' ? 'Short-Term' : 'Long-Term (80/20)'}</span>
				<span aria-hidden="true">/</span>
				<span aria-current="page">{routeMeta.h1}</span>
			{/if}
		</nav>
	{/snippet}

	{#snippet children({ openReviewDialog, openNotesDrawer, openSettingsModal, activeNoteKey })}
		<!-- TOP HEADER BAR (.glass-surface) -->
		<header class="glass-surface wb-header-bar">
			<div class="wb-header-left">
				<div class="wb-header-title-wrap">
					<div class="wb-header-title-row">
						<span class="wb-status-dot" aria-hidden="true"></span>
						<h1 class="wb-header-title" id="cr-title" tabindex="-1">{displayHeaderTitle}</h1>
						<SectionInfoTip text={routeMeta.intro} label={`About ${routeMeta.navLabel}`} />
					</div>
				</div>
			</div>

			<div class="wb-header-right">
				{#if !inQueue}
					<button type="button" class="cr-btn cr-btn--primary cr-btn--sm" onclick={practiceNext}>
						<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-arrow" /></svg>
						<span>Practice next</span>
					</button>
				{/if}
				<button
					type="button"
					class="wb-appearance-btn"
					onclick={openSettingsModal}
					title="Open Appearance & Settings"
				>
					<svg
						width="14"
						height="14"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#93c5fd"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<circle cx="12" cy="12" r="3"></circle>
						<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
					</svg>
					<span>Appearance</span>
				</button>
			</div>
		</header>

		{#if studyStore.dueCount > 0 && !dueBannerDismissed}
			<section class="cr-review-banner cr-glass" aria-label="Daily Review reminder">
				<div class="cr-review-banner-copy">
					<strong>
						{studyStore.dueCount} flashcard{studyStore.dueCount === 1 ? '' : 's'} due for Daily Review
					</strong>
					<span>
						~{Math.max(1, Math.ceil(studyStore.dueCount * 0.4))} min · FSRS spaces reviews right
						before you forget
					</span>
				</div>
				<div class="cr-review-banner-actions">
					<button
						type="button"
						class="cr-btn cr-btn--sm cr-btn--primary"
						onclick={() => openReviewDialog('review')}
					>
						Start Daily Review →
					</button>
					<button
						type="button"
						class="cr-btn cr-btn--sm"
						onclick={() => openReviewDialog('deck')}
					>
						Deck &amp; Packs
					</button>
					<button
						type="button"
						class="cr-icon-btn"
						aria-label="Dismiss Daily Review banner"
						onclick={() => (dueBannerDismissed = true)}
					>
						<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-close" /></svg>
					</button>
				</div>
			</section>
		{/if}

		<!-- REDESIGNED 4-CARD MOTIVATIONAL KPI STRIP -->
		<section class="kpi-strip" aria-label="Motivational Insights KPI Row">
			<!-- CARD 1: TODAY'S TARGET -->
			<div
				id="cardToday"
				role="button"
				tabindex="0"
				class="kpi-card kpi-card--interactive"
				onclick={jumpToNextRecommended}
				onkeydown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						jumpToNextRecommended();
					}
				}}
			>
				<div class="kpi-top-row">
					<div class="kpi-eyebrow">
						<svg
							width="16"
							height="16"
							viewBox="0 0 24 24"
							fill="none"
							stroke="#60a5fa"
							stroke-width="1.9"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<circle cx="12" cy="12" r="9"></circle>
							<circle cx="12" cy="12" r="5"></circle>
							<circle cx="12" cy="12" r="1.5" fill="#60a5fa"></circle>
						</svg>
						<span>Today’s target</span>
					</div>
					<button
						type="button"
						class="kpi-micro-btn"
						title="Adjust daily goal"
						onclick={toggleTargetPopover}
					>
						<svg
							width="12"
							height="12"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M12 20h9"></path>
							<path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
						</svg>
						<span>Goal</span>
					</button>
				</div>

				<div class="kpi-middle-row">
					<div class="kpi-hero-group">
						<span class="kpi-hero-val" class:is-good={todayInsight.goalHit}>
							{todayInsight.displayCount} / {todayInsight.dailyTarget}
						</span>
						<span class="kpi-hero-unit">{todayInsight.unitLabel}</span>
					</div>
					{#if todayInsight.bonus > 0}
						<span class="kpi-pill kpi-pill--emerald">+{todayInsight.bonus} bonus</span>
					{/if}
				</div>

				<div class="kpi-footer">
					<div class="kpi-seg-bar" aria-hidden="true">
						{#each Array.from({ length: Math.min(10, todayInsight.dailyTarget) }) as _, idx (idx)}
							{@const threshold =
								todayInsight.dailyTarget <= 10
									? idx + 1
									: Math.ceil(((idx + 1) / 10) * todayInsight.dailyTarget)}
							{@const filled = todayInsight.solvedToday >= threshold}
							<div
								class="kpi-seg-block"
								class:is-blue={filled && !todayInsight.goalHit}
								class:is-emerald={filled && todayInsight.goalHit}
							></div>
						{/each}
					</div>
					<div class="kpi-sub-row">
						<span class="kpi-subtext" class:is-good={todayInsight.goalHit}>
							{todayInsight.subtext}
						</span>
						<span class="kpi-cta">Next →</span>
					</div>
				</div>

				{#if targetPopoverOpen}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div class="kpi-popover glass-elevated" onclick={(e) => e.stopPropagation()}>
						<div class="kpi-popover-head">
							<span>Daily target</span>
							<button
								type="button"
								style="border:0; background:transparent; color:#94a3b8; font-size:12px;"
								aria-label="Close daily target popover"
								onclick={() => closeAllPopovers()}
							>
								✕
							</button>
						</div>
						<p class="kpi-popover-copy">Pick a sustainable daily pace:</p>
						<div class="kpi-target-grid">
							{#each [1, 2, 3, 4, 5] as num (num)}
								<button
									type="button"
									class="kpi-target-opt"
									class:is-active={todayInsight.dailyTarget === num}
									onclick={() => setDailyTarget(num)}
								>
									{num}
								</button>
							{/each}
						</div>
					</div>
				{/if}
			</div>

			<!-- CARD 2: CONSISTENCY -->
			<div
				id="cardConsistency"
				role="button"
				tabindex="0"
				class="kpi-card kpi-card--interactive"
				title="Jump to 53-week practice activity heatmap"
				onclick={() =>
					document
						.getElementById('practiceHeatmap')
						?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
				onkeydown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						document
							.getElementById('practiceHeatmap')
							?.scrollIntoView({ behavior: 'smooth', block: 'center' });
					}
				}}
			>
				<div class="kpi-top-row">
					<div class="kpi-eyebrow">
						<svg
							width="16"
							height="16"
							viewBox="0 0 24 24"
							fill="none"
							stroke={consistencyInsight.flameActive ? '#fbbf24' : '#60a5fa'}
							stroke-width="1.9"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M12 2c.5 3.5-2.5 5.5-2.5 8.5 0 1.8 1.2 3 2.5 3s2.5-1.2 2.5-3c0-1.2-.5-2.4-1.2-3.5 2.4 1.5 4.2 4 4.2 7A6.5 6.5 0 0 1 11 20.5 6.5 6.5 0 0 1 5.5 14c0-3.2 2-6 4.2-8.2"></path>
						</svg>
						<span>Consistency</span>
					</div>
					<span class="kpi-secondary-meta">
						{consistencyInsight.bestStreak > 0
							? `Best: ${consistencyInsight.bestStreak}d`
							: 'New journey'}
					</span>
				</div>

				<div class="kpi-middle-row">
					<div class="kpi-hero-group">
						<span class="kpi-hero-val">{consistencyInsight.heroPrimary}</span>
						<span class="kpi-hero-unit">{consistencyInsight.heroUnit}</span>
					</div>
				</div>

				<div class="kpi-footer">
					<div class="kpi-week-strip" aria-label="Weekly activity strip">
						{#each consistencyInsight.weekDays as dayState, idx (idx)}
							{@const dayLetter = ['M', 'T', 'W', 'T', 'F', 'S', 'S'][idx]}
							<div class="kpi-week-col">
								<span
									class="kpi-week-dot"
									class:is-done={dayState === 'done'}
									class:is-today-done={dayState === 'today_done'}
									class:is-today-pending={dayState === 'today_pending'}
									class:pulse-today={dayState === 'today_pending'}
									class:is-missed={dayState === 'missed'}
									class:is-future={dayState === 'future'}
								></span>
								<span class="kpi-week-lbl" class:is-today={dayState.startsWith('today')}>
									{dayLetter}
								</span>
							</div>
						{/each}
					</div>
					<div class="kpi-sub-row">
						<span class="kpi-subtext">{consistencyInsight.subtext}</span>
						<span
							style={`flex-shrink:0; font-weight:500; color:${
								consistencyInsight.rightTone === 'emerald'
									? '#6ee7b7'
									: consistencyInsight.rightTone === 'amber'
										? '#fcd34d'
										: consistencyInsight.rightTone === 'blue'
											? '#93c5fd'
											: '#cbd5e1'
							};`}
						>
							{consistencyInsight.rightBadge}
						</span>
					</div>
				</div>
			</div>

			<!-- CARD 3: CORE READINESS -->
			<div
				id="cardReadiness"
				role="button"
				tabindex="0"
				class="kpi-card kpi-card--interactive"
				class:kpi-card-active={essentialsFilterActive}
				onclick={toggleEssentialsFilter}
				onkeydown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						toggleEssentialsFilter();
					}
				}}
			>
				<div class="kpi-top-row">
					<div class="kpi-eyebrow">
						<svg
							width="16"
							height="16"
							viewBox="0 0 24 24"
							fill="none"
							stroke="#34d399"
							stroke-width="1.9"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
							<path d="m9 12 2 2 4-4"></path>
						</svg>
						<span>Core readiness</span>
					</div>

					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div class="kpi-mini-seg" onclick={(e) => e.stopPropagation()}>
						<button
							type="button"
							class:is-active={readinessScope === 'core'}
							onclick={() => setReadinessScope('core')}
						>
							{isDsaView ? '4–5★' : 'P0'}
						</button>
						<button
							type="button"
							class:is-active={readinessScope === 'all'}
							onclick={() => setReadinessScope('all')}
						>
							All
						</button>
					</div>
				</div>

				<div class="kpi-middle-row">
					<div class="kpi-hero-group">
						<span class="kpi-hero-val">{readinessInsight.pct}%</span>
						<span class="kpi-hero-unit">
							{readinessScope === 'core'
								? `${readinessInsight.essentialsSolved} / ${readinessInsight.essentialsTotal} essentials`
								: `${readinessInsight.totalSolved} / ${readinessInsight.totalExercises} total`}
						</span>
					</div>
					<span class="kpi-secondary-meta">
						{readinessScope === 'core'
							? `${readinessInsight.totalSolved} / ${readinessInsight.totalExercises} all`
							: `${readinessInsight.essentialsSolved} / ${readinessInsight.essentialsTotal} core`}
					</span>
				</div>

				<div class="kpi-footer">
					<div class="kpi-stacked-track" aria-hidden="true">
						<div
							style={`width:${readinessInsight.easyBarPct}%; height:100%; background:#34d399; transition:width 450ms ease;`}
						></div>
						<div
							style={`width:${readinessInsight.medBarPct}%; height:100%; background:#fbbf24; transition:width 450ms ease;`}
						></div>
						<div
							style={`width:${readinessInsight.hardBarPct}%; height:100%; background:#fb7185; transition:width 450ms ease;`}
						></div>
					</div>

					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div class="kpi-diff-pills" onclick={(e) => e.stopPropagation()}>
						<button
							type="button"
							class="kpi-diff-pill kpi-diff-pill--easy"
							class:is-active={difficulty === 'Easy'}
							onclick={() => toggleDifficultyFilter('Easy')}
						>
							E {readinessInsight.easySolved}/{readinessInsight.easyTotal}
						</button>
						<button
							type="button"
							class="kpi-diff-pill kpi-diff-pill--med"
							class:is-active={difficulty === 'Medium'}
							onclick={() => toggleDifficultyFilter('Medium')}
						>
							M {readinessInsight.medSolved}/{readinessInsight.medTotal}
						</button>
						<button
							type="button"
							class="kpi-diff-pill kpi-diff-pill--hard"
							class:is-active={difficulty === 'Hard'}
							onclick={() => toggleDifficultyFilter('Hard')}
						>
							H {readinessInsight.hardSolved}/{readinessInsight.hardTotal}
						</button>
					</div>
				</div>
			</div>

			<!-- CARD 4: PROJECTED FINISH / INTERVIEW COUNTDOWN (OR REVIEW QUEUE) -->
			<div
				id="cardSlot4"
				role="button"
				tabindex="0"
				class="kpi-card kpi-card--interactive"
				class:kpi-card-active={slot4Mode === 'review' && status === 'due'}
				onclick={handleSlot4Click}
				onkeydown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						handleSlot4Click();
					}
				}}
			>
				<div class="kpi-top-row">
					<div class="kpi-eyebrow">
						{#if slot4Mode === 'pace'}
							<svg
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="#a5b4fc"
								stroke-width="1.9"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
								<line x1="16" y1="2" x2="16" y2="6"></line>
								<line x1="8" y1="2" x2="8" y2="6"></line>
								<line x1="3" y1="10" x2="21" y2="10"></line>
							</svg>
							<span>{paceInsight.hasInterviewDate ? 'Interview ETA' : 'Projected finish'}</span>
						{:else}
							<svg
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="#fcd34d"
								stroke-width="1.9"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<polyline points="1 4 1 10 7 10"></polyline>
								<path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
							</svg>
							<span>Due for review</span>
						{/if}
					</div>

					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div class="kpi-top-right" onclick={(e) => e.stopPropagation()}>
						{#if studyStore.enrolledCount > 0}
							<div class="kpi-mini-seg" title="Switch card mode">
								<button
									type="button"
									class:is-active={slot4Mode === 'pace'}
									onclick={() => setSlot4Mode('pace')}
								>
									ETA
								</button>
								<button
									type="button"
									class:is-active={slot4Mode === 'review'}
									onclick={() => setSlot4Mode('review')}
								>
									SRS
								</button>
							</div>
						{/if}
						<button
							type="button"
							class="kpi-micro-btn"
							title={slot4Mode === 'pace'
								? paceInsight.hasInterviewDate
									? 'Edit target interview date'
									: 'Set target interview date'
								: 'Filter table to due review cards'}
							onclick={handleSlot4Action}
						>
							{#if slot4Mode === 'pace'}
								{paceInsight.hasInterviewDate ? 'Edit' : 'Date'}
							{:else}
								{status === 'due' ? 'Due' : 'Filter'}
							{/if}
						</button>
					</div>
				</div>

				{#if slot4Mode === 'pace'}
					<div class="kpi-middle-row">
						<div class="kpi-hero-group">
							{#if paceInsight.hasInterviewDate}
								<span class="kpi-hero-val">{paceInsight.daysLeft}d left</span>
								<span class="kpi-hero-unit">to {paceInsight.targetDateShort}</span>
							{:else}
								<span class="kpi-hero-val">{paceInsight.projectedDateShort}</span>
								<span class="kpi-hero-unit">essentials</span>
							{/if}
						</div>
						<span
							class="kpi-pill"
							class:kpi-pill--emerald={paceInsight.hasInterviewDate && paceInsight.onTrack}
							class:kpi-pill--amber={paceInsight.hasInterviewDate && !paceInsight.onTrack}
							class:kpi-pill--indigo={!paceInsight.hasInterviewDate}
						>
							{paceInsight.badgeText}
						</span>
					</div>

					<div class="kpi-footer">
						<div class="kpi-stacked-track" aria-hidden="true">
							<div
								style={`width:${paceInsight.fillPct}%; height:100%; border-radius:9999px; transition:width 450ms ease; background:${
									paceInsight.hasInterviewDate
										? paceInsight.onTrack
											? '#34d399'
											: '#fbbf24'
										: 'linear-gradient(90deg, #818cf8, #60a5fa)'
								};`}
							></div>
						</div>
						<div class="kpi-sub-row">
							<span class="kpi-subtext">{paceInsight.subtext}</span>
						</div>
					</div>
				{:else}
					<div class="kpi-middle-row">
						<div class="kpi-hero-group">
							<span class="kpi-hero-val">
								{dueBreakdown.total === 0 ? 'All clear' : `${dueBreakdown.total} due`}
							</span>
							<span class="kpi-hero-unit">
								{dueBreakdown.total === 0 ? 'memory fresh' : 'today'}
							</span>
						</div>
						<span
							class="kpi-pill"
							class:kpi-pill--emerald={dueBreakdown.total === 0}
							class:kpi-pill--amber={dueBreakdown.overdue > 0}
							class:kpi-pill--blue={dueBreakdown.total > 0 && dueBreakdown.overdue === 0}
						>
							{dueBreakdown.total === 0
								? '0 overdue'
								: dueBreakdown.overdue > 0
									? `${dueBreakdown.overdue} overdue`
									: 'On schedule'}
						</span>
					</div>

					<div class="kpi-footer">
						<div class="kpi-stacked-track" style="gap:2px;" aria-hidden="true">
							{#if dueBreakdown.total === 0}
								<div style="width:100%; height:100%; background:rgba(52,211,153,0.5);"></div>
							{:else}
								{@const overduePct = Math.round((dueBreakdown.overdue / dueBreakdown.total) * 100)}
								<div style={`width:${overduePct}%; height:100%; background:#fbbf24;`}></div>
								<div style={`width:${100 - overduePct}%; height:100%; background:#60a5fa;`}></div>
							{/if}
						</div>
						<div class="kpi-sub-row">
							<span class="kpi-subtext">
								{dueBreakdown.total === 0
									? 'Solved problems return here for retention'
									: `${dueBreakdown.overdue} overdue · ${dueBreakdown.dueToday} due today`}
							</span>
							{#if dueBreakdown.total > 0}
								<span class="kpi-cta">Review →</span>
							{/if}
						</div>
					</div>
				{/if}

				{#if interviewPopoverOpen}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<div class="kpi-popover kpi-popover--wide glass-elevated" onclick={(e) => e.stopPropagation()}>
						<div class="kpi-popover-head">
							<span>Target interview date</span>
							<button
								type="button"
								style="border:0; background:transparent; color:#94a3b8; font-size:12px;"
								aria-label="Close interview date popover"
								onclick={() => closeAllPopovers()}
							>
								✕
							</button>
						</div>
						<p class="kpi-popover-copy">
							We’ll compute the daily pace needed to finish all {isDsaView ? '4–5★' : 'P0'} essentials on time.
						</p>
						<div class="kpi-quick-days">
							<button type="button" class="kpi-quick-day-btn" onclick={() => setInterviewInDays(30)}>
								In 30d
							</button>
							<button type="button" class="kpi-quick-day-btn" onclick={() => setInterviewInDays(45)}>
								In 45d
							</button>
							<button type="button" class="kpi-quick-day-btn" onclick={() => setInterviewInDays(60)}>
								In 60d
							</button>
						</div>
						<input
							type="date"
							class="kpi-date-input"
							aria-label="Interview date"
							value={dashboardGoalsStore.goals.targetDate}
							onchange={(e) => setCustomInterviewDate(e.currentTarget.value)}
						/>
						<div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
							<button
								type="button"
								style="border:0; background:transparent; color:#cbd5e1; font-size:11px; cursor:pointer;"
								onclick={clearInterviewDate}
							>
								Clear date
							</button>
							{#if paceInsight.hasInterviewDate && !paceInsight.onTrack}
								<button
									type="button"
									class="cr-btn cr-btn--primary cr-btn--sm"
									onclick={syncTargetToInterview}
								>
									Set goal to {paceInsight.recommendedDailyGoal}/day
								</button>
							{/if}
						</div>
					</div>
				{/if}
			</div>
		</section>

		{#if roadmapStore.resolvedTheme === 'vice'}
			<section class="vice-workbench-hero" aria-label="Vice City Crew and Heist Status">
				<div class="vice-wb-left">
					<div class="vice-wb-kicker">LEONIDA // OCEAN DRIVE · {viceSnap.weekKey}</div>
					<div class="vice-wb-title-row">
						<h2 class="vice-wb-title">{viceSnap.rank.title}</h2>
						<span class="vice-wb-cash">${viceSnap.cash.toLocaleString()}</span>
						<span class="vice-wb-stars" aria-label={`${viceSnap.heatStars} of 5 heat stars`}>
							{'★'.repeat(viceSnap.heatStars)}{'☆'.repeat(5 - viceSnap.heatStars)}
						</span>
					</div>
					<div class="vice-wb-sub">
						Heist Cut <strong>{viceSnap.weeklyHeist.cutPct}%</strong> ({viceSnap.weeklyHeist.completedStages}/5)
						· {viceSnap.respect.toLocaleString()} RP
						· {viceSnap.unlockedTrophiesCount}/{viceSnap.trophies.length} Trophies
					</div>
					<div class="vice-wb-actions">
						<button type="button" class="vice-wb-btn vice-wb-btn--primary" onclick={() => viceStore.openHub('heist')}>
							Command Hub
						</button>
						<button type="button" class="vice-wb-btn" onclick={() => viceStore.toggleCompanion()}>
							{viceStore.companionEnabled ? 'Hide Companion (Alt+V)' : 'Show Companion (Alt+V)'}
						</button>
						<button
							type="button"
							class="vice-wb-btn"
							onclick={() => {
								viceStore.setSquadMode(viceStore.squadMode === 'duo' ? 'solo' : 'duo');
								if (!viceStore.companionEnabled) viceStore.setCompanionEnabled(true);
							}}
						>
							{viceStore.squadMode === 'duo' ? 'Squad: Duo' : 'Squad: Solo'}
						</button>
					</div>
				</div>

				<div class="vice-wb-crew" role="group" aria-label="Choose from 8 regional companions">
					{#each COMPANION_ORDER as cid (cid)}
						{@const prof = COMPANIONS[cid]}
						{@const isActive = viceStore.activeCompanionId === cid}
						{@const isSecondary = viceStore.squadMode === 'duo' && viceStore.secondaryCompanion.id === cid}
						<button
							type="button"
							class="vice-wb-av-card"
							class:is-active={isActive}
							class:is-secondary={isSecondary}
							style="--av-accent: {prof.accentHex};"
							onclick={() => {
								viceStore.setActiveCompanion(cid);
								if (!viceStore.companionEnabled) viceStore.setCompanionEnabled(true);
							}}
							title={`${prof.name} · ${prof.specialty}`}
						>
							<img src={prof.sprites.avatar} alt={prof.codename} width="46" height="46" />
							<span class="vice-wb-av-name">{prof.codename}</span>
							<span class="vice-wb-av-origin">{prof.originLabel}</span>
						</button>
					{/each}
				</div>
			</section>
		{/if}

		<section id="practiceHeatmap" class="cr-heatmap-card cr-glass" aria-label="Daily practice heatmap">
			<div class="cr-hm-head">
				<div class="cr-hm-summary">
					<span><strong>{heatmapData.totalYear}</strong> solved in the last year</span>
					<span>Streak: <strong>{heatmapData.streak}d</strong></span>
					<span>Active days: <strong>{heatmapData.activeDays}</strong></span>
				</div>
				<div class="cr-hm-legend" aria-hidden="true">
					<span>Less</span>
					<span class="cr-hm-legend-sq" data-level="0"></span>
					<span class="cr-hm-legend-sq" data-level="1"></span>
					<span class="cr-hm-legend-sq" data-level="2"></span>
					<span class="cr-hm-legend-sq" data-level="3"></span>
					<span class="cr-hm-legend-sq" data-level="4"></span>
					<span>More</span>
				</div>
			</div>
			<div class="cr-hm-layout">
				<div class="cr-hm-days" aria-hidden="true">
					<span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span
					><span></span>
				</div>
				<div
					class="cr-hm-scroll"
					bind:this={hmScrollEl}
					onscroll={() => (hmTooltip.visible = false)}
				>
					<div class="cr-hm-wrap" style="--hm-cols:{heatmapData.WEEKS}">
						<div class="cr-hm-months" aria-hidden="true">
							{#each heatmapData.monthLabels as m}
								<span class="cr-hm-month">{m}</span>
							{/each}
						</div>
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
						<!-- svelte-ignore a11y_interactive_supports_focus -->
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<div
							class="cr-hm-grid"
							role="grid"
							aria-label="53-week solve activity"
							onpointerover={(e) => {
								if (e.pointerType === 'mouse') handleHeatmapTarget(e.target);
							}}
							onfocusin={(e) => handleHeatmapTarget(e.target)}
							onclick={(e) => handleHeatmapTarget(e.target)}
							onmouseleave={() => (hmTooltip.visible = false)}
						>
							{#each heatmapData.cells as cell}
								{#if cell.empty}
									<span class="cr-hm-cell" data-empty="true" aria-hidden="true"></span>
								{:else}
									<button
										type="button"
										class="cr-hm-cell"
										data-date={cell.date}
										data-level={cell.level}
										aria-label={cell.aria}
									></button>
								{/if}
							{/each}
						</div>
					</div>
				</div>
			</div>
		</section>

		{#if isDsaView}
			<section class="cr-taxonomy-strip cr-glass" aria-label="Browse DSA patterns and data structures">
				<div class="cr-taxonomy-strip-row">
					<span class="cr-taxonomy-strip-label">Top Patterns:</span>
					{#each topPatterns as p}
						<a class="cr-tag cr-tag--link" href={p.path}>{p.name} ({p.problems.length})</a>
					{/each}
					<a class="cr-tag cr-tag--link cr-tag--p0" href="/patterns">All patterns →</a>
				</div>
				<div class="cr-taxonomy-strip-row">
					<span class="cr-taxonomy-strip-label">Data Structures:</span>
					{#each topDataStructures as d}
						<a class="cr-tag cr-tag--link" href={d.path}>{d.name} ({d.problems.length})</a>
					{/each}
					<a class="cr-tag cr-tag--link cr-tag--p0" href="/data-structures">All structures →</a>
				</div>
			</section>
		{/if}

		{#if !isDsaView}
			<div class="cr-format-bar" style="margin-top:20px">
				<div class="cr-segment" role="group" aria-label="Practice format">
					<button
						type="button"
						aria-pressed={format === 'all'}
						onclick={() => selectFormat('all')}
					>
						All
					</button>
					<button
						type="button"
						aria-pressed={format === 'theory'}
						onclick={() => selectFormat('theory')}
					>
						Theory
					</button>
					{#if !isLong}
						<button
							type="button"
							aria-pressed={format === 'concept'}
							onclick={() => selectFormat('concept')}
						>
							Concept queue
						</button>
					{/if}
					{#if !isLong || hasOutputMod}
						<button
							type="button"
							aria-pressed={format === 'output'}
							onclick={() => selectFormat('output')}
						>
							Predict output
						</button>
					{/if}
					<button
						type="button"
						aria-pressed={format === 'coding'}
						onclick={() => selectFormat('coding')}
					>
						{isLong ? 'Practice' : 'Coding'}
					</button>
				</div>
				<div class="cr-review-note">{reviewNote}</div>
			</div>
		{/if}

		{#snippet customGuideGrid(guide: CustomQuestionGuide, item: FlattenedQuestion, showTags: boolean)}
			<div class="eq-guide-grid">
				<div class="eq-guide-card">
					<div class="eq-guide-kicker">
						<span>Question Gameplan · {item.title}</span>
						<span>{item.difficulty}{item.stars ? ` · ${item.stars}★` : ''}</span>
					</div>
					<p class="eq-guide-sub">{guide.questionFocus}</p>
					<ul class="eq-guide-list">
						{#each guide.strategySteps as step}
							<li>{step}</li>
						{/each}
					</ul>
					<div class="eq-guide-meta-line">
						<strong>Edge cases:</strong>
						{guide.edgeCases.join(' · ')}
					</div>
					{#if showTags && (item.tech?.length || 0) + (item.ds?.length || 0) > 0}
						<div class="eq-guide-tags">
							{#each item.tech || [] as t}
								<span class="cr-tag">{t}</span>
							{/each}
							{#each item.ds || [] as d}
								<span class="cr-tag cr-tag--topic">{d}</span>
							{/each}
						</div>
					{/if}
				</div>

				<div class="eq-guide-card">
					<div class="eq-guide-kicker eq-guide-kicker--pattern">
						<span>Pattern Playbook · {guide.patternPlaybook.name}</span>
					</div>
					<div class="eq-guide-meta-line">
						<strong>When to spot it:</strong>
						{guide.patternPlaybook.recognition}
					</div>
					<div class="eq-guide-meta-line">
						<strong>Mental model:</strong>
						{guide.patternPlaybook.mentalModel}
					</div>
					<div class="eq-guide-meta-line">
						<strong>Target complexity:</strong>
						{guide.patternPlaybook.complexityHint}
					</div>
					<div class="eq-guide-meta-line">
						<strong>Watch out for:</strong>
						{guide.patternPlaybook.pitfall}
					</div>
				</div>
			</div>
		{/snippet}

		{#if !inQueue}
			<section class="glass-surface eq-container" aria-label="Exercise Queue">
				<!-- Table Toolbar -->
				<div class="eq-toolbar">
					<div class="eq-toolbar-left">
						<h2 class="eq-title">Exercise Queue</h2>
						<span class="eq-hint-badge">
							Click titles to practice · Click pencil for notes
						</span>
						{#if isDsaView}
							<div class="kpi-mini-seg" role="group" aria-label="Queue layout">
								<button
									type="button"
									class:is-active={dsaViewMode === 'table'}
									onclick={() => (dsaViewMode = 'table')}
								>
									Table
								</button>
								<button
									type="button"
									class:is-active={dsaViewMode === 'modules'}
									onclick={() => (dsaViewMode = 'modules')}
								>
									Modules
								</button>
							</div>
						{/if}
					</div>

					<!-- Right Cluster: Active Filters + Reset + Divider + LeetCode / NeetCode Switcher -->
					<div class="eq-toolbar-right">
						<div class="eq-filter-cluster">
							<span class="eq-filter-summary" aria-live="polite">
								{#if activeFilterParts.length > 0}
									Filtered by: <strong>{activeFilterParts.join(' + ')}</strong> ({totalShown})
								{:else}
									Showing {totalShown} {totalShown === 1 ? 'exercise' : 'exercises'}
								{/if}
							</span>
							{#if hasActiveFilters}
								<button type="button" class="eq-reset-btn" onclick={clearFilters}>
									Reset filter ✕
								</button>
							{/if}
						</div>

						{#if isDsaView}
							<span class="eq-divider" aria-hidden="true">|</span>
							<div class="eq-platform-wrap" title="Choose where exercise title links open">
								<span class="eq-platform-lbl">Open on:</span>
								<div class="eq-platform-pill" role="group" aria-label="External problem platform">
									<button
										type="button"
										class="eq-platform-btn"
										class:is-leetcode={appearanceStore.linkPlatform === 'leetcode'}
										aria-pressed={appearanceStore.linkPlatform === 'leetcode'}
										onclick={() => setLinkPlatform('leetcode')}
									>
										<span class="eq-dot eq-dot--amber" aria-hidden="true"></span>
										<span>LeetCode</span>
									</button>
									<button
										type="button"
										class="eq-platform-btn"
										class:is-neetcode={appearanceStore.linkPlatform === 'neetcode'}
										aria-pressed={appearanceStore.linkPlatform === 'neetcode'}
										onclick={() => setLinkPlatform('neetcode')}
									>
										<span class="eq-dot eq-dot--emerald" aria-hidden="true"></span>
										<span>NeetCode</span>
									</button>
								</div>
							</div>
						{/if}
					</div>
				</div>

				<!-- Search & Granular Filters -->
				<search class="eq-filter-bar">
					<label class="cr-search">
						<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-search" /></svg>
						<input
							type="search"
							bind:value={search}
							placeholder="Search questions, topics, and your notes…"
							aria-label="Search exercises and notes"
							autocomplete="off"
							oninput={() => {
								if (search.trim()) openVisibleModules();
								scheduleFilterTracking();
							}}
						/>
					</label>

					{#if !isDsaView}
						<select
							class="cr-select"
							bind:value={priority}
							aria-label="Filter priority"
							onchange={() => scheduleFilterTracking()}
						>
							<option value="all">All priorities</option>
							<option value="P0">P0 · Essential</option>
							<option value="P1">P1 · Important</option>
							<option value="P2">P2 · Advanced</option>
						</select>
					{/if}

					<select
						class="cr-select"
						bind:value={difficulty}
						aria-label="Filter difficulty"
						onchange={() => {
							if (difficulty !== 'all') openVisibleModules();
							scheduleFilterTracking();
						}}
					>
						<option value="all">All difficulties</option>
						<option value="Easy">Easy</option>
						<option value="Medium">Medium</option>
						<option value="Hard">Hard</option>
					</select>

					{#if isDsaView}
						<select
							class="cr-select"
							bind:value={dsaTech}
							aria-label="Filter technique or algorithm"
							onchange={() => {
								if (dsaTech !== 'all') openVisibleModules();
								scheduleFilterTracking();
							}}
						>
							<option value="all">All techniques / algos</option>
							{#each dsaFilterOptions.techs as [name, count]}
								<option value={name}>{name} ({count})</option>
							{/each}
						</select>
						<select
							class="cr-select"
							bind:value={dsaDs}
							aria-label="Filter data structure"
							onchange={() => {
								if (dsaDs !== 'all') openVisibleModules();
								scheduleFilterTracking();
							}}
						>
							<option value="all">All data structures</option>
							{#each dsaFilterOptions.dss as [name, count]}
								<option value={name}>{name} ({count})</option>
							{/each}
						</select>
						<select
							class="cr-select"
							bind:value={dsaFreq}
							aria-label="Filter interview frequency"
							onchange={() => {
								if (dsaFreq !== 'all') openVisibleModules();
								scheduleFilterTracking();
							}}
						>
							<option value="all">All frequencies</option>
							<option value="5">★★★★★ (5★ Very high)</option>
							<option value="4+">★★★★+ (4–5★ High)</option>
							<option value="3+">★★★+ (3–5★ Medium+)</option>
							<option value="2">★★ (2★ Low-Med)</option>
							<option value="1">★ (1★ Niche)</option>
						</select>
					{/if}

					<select
						class="cr-select"
						bind:value={sortBy}
						aria-label="Sort problems"
						onchange={() => scheduleFilterTracking()}
					>
						<option value="default">Default order</option>
						<option value="done-desc">Done (Completed first)</option>
						<option value="done-asc">Done (To do first)</option>
						<option value="title-asc">Problem (A → Z)</option>
						<option value="title-desc">Problem (Z → A)</option>
						{#if isDsaView}
							<option value="pattern-asc">Pattern (A → Z)</option>
							<option value="pattern-desc">Pattern (Z → A)</option>
							<option value="freq-desc">Frequency (High → Low)</option>
							<option value="freq-asc">Frequency (Low → High)</option>
						{/if}
						<option value="diff-asc">Difficulty (Easy → Hard)</option>
						<option value="diff-desc">Difficulty (Hard → Easy)</option>
						<option value="notes-desc">Notes (Has notes first)</option>
						<option value="notes-asc">Notes (No notes first)</option>
						<option value="status-asc">Status (Due → Solved)</option>
						<option value="status-desc">Status (Solved → Due)</option>
					</select>

					<select
						class="cr-select"
						bind:value={status}
						aria-label="Filter completion status"
						onchange={() => scheduleFilterTracking()}
					>
						<option value="all">All status</option>
						<option value="todo">To do</option>
						<option value="done">Completed</option>
						<option value="notes">Has notes</option>
						<option value="due">Due for review</option>
						<option value="srs">In Daily Review</option>
					</select>
				</search>

				{#if isDsaView && dsaViewMode === 'table'}
					<!-- EXERCISE QUEUE TABLE -->
					<div class="eq-table-scroll">
						<table class="eq-table">
							<thead>
								<tr>
									<th>
										<div class="eq-th-inner">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('done'))}
												onclick={() => toggleColumnSort('done')}
												title="Sort by completion"
											>
												<span>Done</span>
												{#if colSortDir('done') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else if colSortDir('done') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('done') || openColFilter === 'done'}
												aria-label="Filter Done column"
												aria-expanded={openColFilter === 'done'}
												onclick={(e) => toggleColFilter('done', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'done'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover" onclick={(e) => e.stopPropagation()}>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={status !== 'done' && status !== 'todo'}
													onclick={() => {
														if (status === 'done' || status === 'todo') status = 'all';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>All exercises</button>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={status === 'todo'}
													onclick={() => {
														status = status === 'todo' ? 'all' : 'todo';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>To do only</button>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={status === 'done'}
													onclick={() => {
														status = status === 'done' ? 'all' : 'done';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>Completed only</button>
											</div>
										{/if}
									</th>

									<th>
										<div class="eq-th-inner">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('problem'))}
												onclick={() => toggleColumnSort('problem')}
												title="Sort by Problem title (A–Z / Z–A)"
											>
												<span>Problem</span>
												{#if colSortDir('problem') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else if colSortDir('problem') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('problem') || openColFilter === 'problem'}
												aria-label="Filter Problem column"
												aria-expanded={openColFilter === 'problem'}
												onclick={(e) => toggleColFilter('problem', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'problem'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover eq-col-popover--wide" onclick={(e) => e.stopPropagation()}>
												<input
													type="search"
													class="eq-col-search"
													bind:value={search}
													placeholder="Filter problem title or topic…"
													aria-label="Filter problem text"
													oninput={() => scheduleFilterTracking()}
												/>
												{#if search.trim()}
													<button
														type="button"
														class="eq-col-opt"
														onclick={() => {
															search = '';
															openColFilter = null;
															scheduleFilterTracking();
														}}
													>Clear text filter</button>
												{/if}
											</div>
										{/if}
									</th>

									<th>
										<div class="eq-th-inner">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('pattern'))}
												onclick={() => toggleColumnSort('pattern')}
												title="Sort by Pattern (A–Z / Z–A)"
											>
												<span>Pattern</span>
												{#if colSortDir('pattern') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else if colSortDir('pattern') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('pattern') || openColFilter === 'pattern'}
												aria-label="Filter Pattern column"
												aria-expanded={openColFilter === 'pattern'}
												onclick={(e) => toggleColFilter('pattern', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'pattern'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover eq-col-popover--scroll" onclick={(e) => e.stopPropagation()}>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={dsaPattern === 'all'}
													onclick={() => {
														dsaPattern = 'all';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>All patterns</button>
												{#each dsaFilterOptions.patterns as [pat, count]}
													<button
														type="button"
														class="eq-col-opt"
														class:is-selected={dsaPattern === pat}
														onclick={() => {
															dsaPattern = dsaPattern === pat ? 'all' : pat;
															openColFilter = null;
															scheduleFilterTracking();
														}}
													>
														<span>{pat}</span>
														<span class="eq-col-count">{count}</span>
													</button>
												{/each}
											</div>
										{/if}
									</th>

									<th>
										<div class="eq-th-inner">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('difficulty'))}
												onclick={() => toggleColumnSort('difficulty')}
												title="Sort by Difficulty (Easy → Hard / Hard → Easy)"
											>
												<span>Difficulty</span>
												{#if colSortDir('difficulty') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else if colSortDir('difficulty') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('difficulty') || openColFilter === 'difficulty'}
												aria-label="Filter Difficulty column"
												aria-expanded={openColFilter === 'difficulty'}
												onclick={(e) => toggleColFilter('difficulty', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'difficulty'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover" onclick={(e) => e.stopPropagation()}>
												{#each ['all', 'Easy', 'Medium', 'Hard'] as opt}
													<button
														type="button"
														class="eq-col-opt"
														class:is-selected={difficulty === opt}
														onclick={() => {
															difficulty = opt as DifficultyFilter;
															openColFilter = null;
															scheduleFilterTracking();
														}}
													>{opt === 'all' ? 'All difficulties' : opt}</button>
												{/each}
											</div>
										{/if}
									</th>

									<th>
										<div class="eq-th-inner">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('frequency'))}
												onclick={() => toggleColumnSort('frequency')}
												title="Sort by Frequency (stars)"
											>
												<span>Frequency</span>
												{#if colSortDir('frequency') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else if colSortDir('frequency') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('frequency') || openColFilter === 'frequency'}
												aria-label="Filter Frequency column"
												aria-expanded={openColFilter === 'frequency'}
												onclick={(e) => toggleColFilter('frequency', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'frequency'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover" onclick={(e) => e.stopPropagation()}>
												{#each [
													['all', 'All frequencies'],
													['5', '5★ Very high'],
													['4+', '4–5★ Essentials'],
													['3+', '3–5★ Medium+'],
													['2', '2★ Low-Med'],
													['1', '1★ Niche']
												] as [val, label]}
													<button
														type="button"
														class="eq-col-opt"
														class:is-selected={dsaFreq === val}
														onclick={() => {
															dsaFreq = val;
															openColFilter = null;
															scheduleFilterTracking();
														}}
													>{label}</button>
												{/each}
											</div>
										{/if}
									</th>

									<th style="text-align:center; width:92px;">
										<div class="eq-th-inner eq-th-inner--center">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('notes'))}
												onclick={() => toggleColumnSort('notes')}
												title="Sort by Notes"
											>
												<span>Notes</span>
												{#if colSortDir('notes') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else if colSortDir('notes') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('notes') || openColFilter === 'notes'}
												aria-label="Filter Notes column"
												aria-expanded={openColFilter === 'notes'}
												onclick={(e) => toggleColFilter('notes', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'notes'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover eq-col-popover--right" onclick={(e) => e.stopPropagation()}>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={notesFilter === 'all'}
													onclick={() => {
														notesFilter = 'all';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>All notes</button>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={notesFilter === 'with'}
													onclick={() => {
														notesFilter = notesFilter === 'with' ? 'all' : 'with';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>Has notes</button>
												<button
													type="button"
													class="eq-col-opt"
													class:is-selected={notesFilter === 'without'}
													onclick={() => {
														notesFilter = notesFilter === 'without' ? 'all' : 'without';
														openColFilter = null;
														scheduleFilterTracking();
													}}
												>No notes</button>
											</div>
										{/if}
									</th>

									<th>
										<div class="eq-th-inner">
											<button
												type="button"
												class="eq-th-sort"
												class:is-sorted={Boolean(colSortDir('status'))}
												onclick={() => toggleColumnSort('status')}
												title="Sort by Review & Status"
											>
												<span>Status</span>
												{#if colSortDir('status') === 'asc'}
													<span class="eq-sort-arrow" aria-hidden="true">↑</span>
												{:else if colSortDir('status') === 'desc'}
													<span class="eq-sort-arrow" aria-hidden="true">↓</span>
												{:else}
													<span class="eq-sort-arrow is-idle" aria-hidden="true">↕</span>
												{/if}
											</button>
											<button
												type="button"
												class="eq-th-filter"
												class:is-active={isColFiltered('status') || openColFilter === 'status'}
												aria-label="Filter Status column"
												aria-expanded={openColFilter === 'status'}
												onclick={(e) => toggleColFilter('status', e)}
											>
												▽
											</button>
										</div>
										{#if openColFilter === 'status'}
											<!-- svelte-ignore a11y_click_events_have_key_events -->
											<!-- svelte-ignore a11y_no_static_element_interactions -->
											<div class="glass-elevated eq-col-popover eq-col-popover--right" onclick={(e) => e.stopPropagation()}>
												{#each [
													['all', 'All status'],
													['due', 'Due for review'],
													['srs', 'In Daily Review'],
													['todo', 'To do'],
													['done', 'Completed'],
													['notes', 'Has notes']
												] as [val, label]}
													<button
														type="button"
														class="eq-col-opt"
														class:is-selected={status === val}
														onclick={() => {
															status = val as typeof status;
															openColFilter = null;
															scheduleFilterTracking();
														}}
													>{label}</button>
												{/each}
											</div>
										{/if}
									</th>
								</tr>
							</thead>
							<tbody>
								{#if flatTableRows.length === 0}
									<tr>
										<td colspan="7" style="padding:36px 20px; text-align:center; font-size:13px; color:#cbd5e1;">
											No exercises match this filter right now.
											<button
												type="button"
												style="margin-left:6px; border:0; background:transparent; color:#93c5fd; font-weight:600; text-decoration:underline; cursor:pointer;"
												onclick={clearFilters}
											>
												Reset filters
											</button>
										</td>
									</tr>
								{:else}
									{#each flatTableRows as { item, mod } (item.id)}
										{@const completed = isChecked(item)}
										{@const itemNoteKey = `item:${item.pKey}`}
										{@const hasNote = studyStore.hasNote(itemNoteKey)}
										{@const noteSnippet = hasNote
											? getNoteSnippet(studyStore.getNote(itemNoteKey)?.markdown ?? '', 80)
											: ''}
										{@const qHref = `/questions/${questionSlug(item)}`}
										{@const problemUrl =
											getExercisePlatformUrl(item, appearanceStore.linkPlatform) || qHref}
										{@const platformLabel =
											appearanceStore.linkPlatform === 'leetcode' ? 'LeetCode' : 'NeetCode'}
										{@const isEssential = (item.stars ?? 0) >= 4}
										{@const isSpotlight = spotlightId === item.pKey}
										{@const cardRec = studyStore.cardsByKey.get(item.pKey)}
										{@const dueStatus = getExerciseDueStatus(cardRec)}
										{@const isRecommended = !completed && recommendedNextPKey === item.pKey}
										{@const isGuideOpen = openQuestions.has(item.id)}

										<tr id={`ex-row-${item.id}`} class:spotlight-row={isSpotlight}>
											<td>
												<button
													type="button"
													role="checkbox"
													aria-checked={completed}
													class="eq-check-btn"
													class:is-solved={completed}
													aria-label={`Mark ${item.title} ${completed ? 'unsolved' : 'completed'}`}
													onclick={() => toggleExercise(item, !completed)}
												>
													<svg
														width="13"
														height="13"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="3"
														stroke-linecap="round"
														stroke-linejoin="round"
														aria-hidden="true"
													>
														<polyline points="20 6 9 17 4 12"></polyline>
													</svg>
												</button>
											</td>

											<td>
												<div class="eq-problem-cell">
													<div class="eq-problem-top">
														<a
															href={problemUrl}
															target="_blank"
															rel="noopener noreferrer"
															title={`Open ${item.title} on ${platformLabel}`}
															class="eq-problem-link"
															class:is-solved={completed}
														>
															<span>{item.title}</span>
															<svg
																class="eq-ext-ico"
																viewBox="0 0 24 24"
																fill="none"
																stroke="currentColor"
																stroke-width="2"
																stroke-linecap="round"
																stroke-linejoin="round"
																aria-hidden="true"
															>
																<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
																<polyline points="15 3 21 3 21 9"></polyline>
																<line x1="10" y1="14" x2="21" y2="3"></line>
															</svg>
														</a>
													</div>
												</div>
											</td>

											<td style="font-size:12px; color:var(--cr-secondary, #cbd5e1);">
												{item.pattern || mod.name}
											</td>

											<td>
												<span class={`cr-tag ${diffClass(item.difficulty)}`}>
													{item.difficulty === 'Medium' ? 'Med' : item.difficulty}
												</span>
											</td>

											<td
												style={`font-size:12px; white-space:nowrap; color:${isEssential ? '#fcd34d' : '#64748b'};`}
												title={item.freqSummary || `Frequency ${item.stars ?? 0}/5`}
											>
												{'★'.repeat(item.stars ?? 0)}{'☆'.repeat(Math.max(0, 5 - (item.stars ?? 0)))}
											</td>

											<td style="text-align:center;">
												<button
													type="button"
													class="eq-pencil-btn"
													class:has-note={hasNote}
													aria-pressed={activeNoteKey === itemNoteKey}
													title={noteSnippet || `Add notes for ${item.title}`}
													aria-label={hasNote ? `Edit notes for ${item.title}` : `Add notes for ${item.title}`}
													onclick={(e) => {
														e.stopPropagation();
														openNotesDrawer({
															noteKey: itemNoteKey,
															scope: 'item',
															page: 'interview-questions',
															title: item.title,
															href: qHref,
															subtitle: item.pattern || mod.name
														});
													}}
												>
													<svg
														width="14"
														height="14"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="2"
														stroke-linecap="round"
														stroke-linejoin="round"
														aria-hidden="true"
													>
														<path d="M12 20h9"></path>
														<path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
													</svg>
													{#if hasNote}
														<span class="eq-pencil-dot" aria-hidden="true"></span>
													{/if}
												</button>
											</td>

											<td>
												<div class="eq-status-cell">
													{#if dueStatus?.kind === 'overdue'}
														<button
															type="button"
															class="eq-status-pill eq-status-pill--overdue eq-status-pill-btn"
															onclick={() => openReviewDialog('review', item.pKey)}
															title={dueStatus.tooltip}
														>
															{dueStatus.label}
														</button>
													{:else if dueStatus?.kind === 'due_today'}
														<button
															type="button"
															class="eq-status-pill eq-status-pill--due eq-status-pill-btn"
															onclick={() => openReviewDialog('review', item.pKey)}
															title={dueStatus.tooltip}
														>
															{dueStatus.label}
														</button>
													{:else if dueStatus?.kind === 'scheduled'}
														<button
															type="button"
															class="eq-status-pill eq-status-pill--scheduled eq-status-pill-btn"
															onclick={() => openReviewDialog('review', item.pKey)}
															title={dueStatus.tooltip}
														>
															{dueStatus.label}
														</button>
													{:else if isRecommended}
														<span class="eq-status-pill eq-status-pill--rec">Recommended next</span>
													{:else if completed}
														<span class="eq-status-text--done">Completed</span>
													{:else}
														<span class="eq-status-text--todo">Unsolved</span>
													{/if}

													<button
														type="button"
														class="eq-guide-btn"
														class:is-open={isGuideOpen}
														aria-expanded={isGuideOpen}
														aria-controls={`eq-guide-${item.id}`}
														title={isGuideOpen
															? `Hide guide for ${item.title}`
															: `Show guide & pattern playbook for ${item.title}`}
														aria-label={isGuideOpen
															? `Hide guide for ${item.title}`
															: `Show guide & pattern playbook for ${item.title}`}
														onclick={(e) => {
															e.stopPropagation();
															toggleQuestion(item.id);
														}}
													>
														<svg
															width="14"
															height="14"
															viewBox="0 0 24 24"
															fill="none"
															stroke="currentColor"
															stroke-width="2"
															stroke-linecap="round"
															stroke-linejoin="round"
															aria-hidden="true"
														>
															<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
															<path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
														</svg>
													</button>
												</div>
											</td>
										</tr>
										{#if isGuideOpen}
											{@const guide = buildCustomQuestionGuide(item, item.pattern || mod.name)}
											{@const patHub = guide.patternPlaybook.patternHubSlug
												? patternEntryBySlug(guide.patternPlaybook.patternHubSlug)
												: undefined}
											<tr class="eq-accordion-row" id={`eq-guide-${item.id}`}>
												<td colspan="7" class="eq-accordion-cell">
													<div class="eq-accordion-panel">
														{@render customGuideGrid(guide, item, true)}

														<div class="eq-guide-foot">
															<div class="eq-guide-actions">
																<a class="cr-ref-link" href={qHref}>Full guide page →</a>
																{#if patHub}
																	<a class="cr-ref-link" href={patHub.path}>
																		{patHub.name} hub ({patHub.problems.length}) →
																	</a>
																{/if}
																<a
																	class="cr-ref-link"
																	href={problemUrl}
																	target="_blank"
																	rel="noopener noreferrer"
																>
																	Practice on {platformLabel} ↗
																</a>
															</div>
															<button
																type="button"
																class="cr-note-btn"
																class:cr-note-btn--filled={hasNote}
																onclick={() =>
																	openNotesDrawer({
																		noteKey: itemNoteKey,
																		scope: 'item',
																		page: 'interview-questions',
																		title: item.title,
																		href: qHref,
																		subtitle: item.pattern || mod.name
																	})}
															>
																{hasNote ? 'Edit personal notes' : '+ Add personal notes'}
															</button>
														</div>
													</div>
												</td>
											</tr>
										{/if}
									{/each}
								{/if}
							</tbody>
						</table>
					</div>
				{:else}
					<div class="cr-module-stack" style="padding:16px;" aria-label="Coding modules">
				{#if visibleRows.length === 0}
					<div class="cr-empty cr-glass">
						<div class="cr-empty-icon">
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-search" /></svg>
						</div>
						<h3>No exercises found</h3>
						<p>Try a different keyword, technique, data structure, difficulty, or status filter.</p>
						<button type="button" class="cr-btn" onclick={() => resetFilters()}>Clear filters</button>
					</div>
				{:else}
					{#each visibleRows as { mod, items }}
						{@const total = mod.items.length}
						{@const done = mod.items.filter(isChecked).length}
						{@const expanded = moduleOverrides[mod.id] ?? true}
						{@const modNoteKey = `mod:${mod.id}`}
						{@const modHasNote = studyStore.hasNote(modNoteKey)}
						{@const modNoteSnippet = modHasNote
							? getNoteSnippet(studyStore.getNote(modNoteKey)?.markdown ?? '')
							: ''}
						{@const activeListName = categoryListName[mod.category]}
						<article class="cr-module">
							<div class="cr-module-header">
								<div class="cr-module-icon">
									<svg class="cr-ico" aria-hidden="true"
										><use href={`#cr-i-${catIconName(mod.category)}`} /></svg
									>
								</div>
								<div class="cr-module-labels">
									<h2 class="cr-module-name">{mod.name}</h2>
									<div class="cr-module-desc">{mod.description}</div>
								</div>
								<button
									type="button"
									class="cr-note-btn"
									class:cr-note-btn--filled={modHasNote}
									aria-pressed={activeNoteKey === modNoteKey}
									title={modNoteSnippet
										? `Topic Cheat Sheet: ${modNoteSnippet}`
										: `Open Topic Cheat Sheet for ${mod.name}`}
									onclick={() =>
										openNotesDrawer({
											noteKey: modNoteKey,
											scope: 'module',
											page: 'interview-questions',
											title: `${mod.name} — Topic Cheat Sheet`,
											subtitle: 'Module Notes'
										})}
								>
									<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-note" /></svg>
									<span>{modHasNote ? 'Topic Notes •' : 'Topic Notes'}</span>
								</button>
								<div class="cr-module-progress">
									<div class="cr-module-count">{done}/{total} done</div>
									<div class="cr-progress">
										<span style="width:{pct(done, total)}%"></span>
									</div>
								</div>
								<button
									type="button"
									class="cr-icon-btn"
									aria-expanded={expanded}
									aria-label={`${expanded ? 'Collapse' : 'Expand'} ${mod.name}`}
									onclick={() => toggleModule(mod.id)}
								>
									<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-chevron" /></svg>
								</button>
							</div>

							{#if expanded}
								<div class="cr-question-list">
									{#each items as item (item.id)}
										{@const completed = isChecked(item)}
										{@const isDsa = Boolean(item.slug)}
										{@const isOpen = openQuestions.has(item.id)}
										{@const itemNoteKey = `item:${item.pKey}`}
										{@const hasNote = studyStore.hasNote(itemNoteKey)}
										{@const noteSnippet = hasNote
											? getNoteSnippet(studyStore.getNote(itemNoteKey)?.markdown ?? '')
											: ''}
										{@const qHref = `/questions/${questionSlug(item)}`}
										{@const qFocusMs = focusStore.getQuestionFocusMs(item.pKey)}

										<div class="cr-question" id={`cr-q-${item.id}`} data-open={isOpen}>
											<div class="cr-question-row">
												{#if mod.kind === 'concept'}
													<span
														class="cr-checkbox"
														role="img"
														aria-label={completed ? 'Reviewed' : 'Concept question'}
													>
														<svg class="cr-ico cr-ico--sm" aria-hidden="true"
															><use href={`#cr-i-${completed ? 'check' : 'book'}`} /></svg
														>
													</span>
												{:else}
													<label class="cr-checkbox">
														<input
															type="checkbox"
															checked={completed}
															aria-label={`Mark ${item.title} completed`}
															onchange={(e) => toggleExercise(item, e.currentTarget.checked)}
														/>
														<span class="cr-check-ui"
															><svg class="cr-ico" aria-hidden="true"
																><use href="#cr-i-check" /></svg
															></span
														>
													</label>
												{/if}

												{#if isDsa}
													{@const modPlatformUrl =
														getExercisePlatformUrl(item, appearanceStore.linkPlatform) || item.ref}
													{@const modPlatformLabel =
														appearanceStore.linkPlatform === 'leetcode' ? 'LeetCode' : 'NeetCode'}
													<div class="cr-question-main cr-question-link">
														<span class="cr-q-head">
															<span class="cr-q-title-row">
																<a
																	class="cr-q-title"
																	class:cr-completed={completed}
																	href={modPlatformUrl || qHref}
																	target={modPlatformUrl ? '_blank' : undefined}
																	rel={modPlatformUrl ? 'noopener noreferrer' : undefined}
																	title={modPlatformUrl ? `Open on ${modPlatformLabel}` : item.title}
																>
																	{item.title}
																</a>
																{#if modPlatformUrl}
																	<a
																		class="cr-q-ext-link"
																		href={modPlatformUrl}
																		target="_blank"
																		rel="noopener noreferrer"
																		title={`Solve ${item.title} on ${modPlatformLabel}`}
																		aria-label={`Solve ${item.title} on ${modPlatformLabel}`}
																	>
																		<svg class="cr-ico cr-ico--xs" aria-hidden="true"
																			><use href="#cr-i-external" /></svg
																		>
																	</a>
																{/if}
															</span>
														</span>
														<span class="cr-q-meta">
															{#each (item.lists || []).filter((n) => n !== activeListName) as name}
																<span class="cr-tag cr-tag--list" title={`Also in ${name}`}>
																	{listDisplayLabel[name] || name}
																</span>
															{/each}
															<span class={`cr-tag ${diffClass(item.difficulty)}`}
																>{item.difficulty}</span
															>
															{#if qFocusMs > 0}
																<span class="cr-tag cr-tag--focus" title="Focus time spent on this question">
																	⏱ {formatFocusDuration(qFocusMs)}
																</span>
															{/if}
															{#if item.stars}
																<span
																	class="cr-stars"
																	title={`Frequency ${item.stars}/5 · ${item.freqSummary || ''}`}
																>
																	<span class="cr-stars-on">{'★'.repeat(item.stars)}</span>
																	<span class="cr-stars-off">{'★'.repeat(5 - item.stars)}</span>
																</span>
															{/if}
														</span>
													</div>
													<div class="cr-row-actions">
														<button
															type="button"
															class="eq-pencil-btn"
															class:has-note={hasNote}
															aria-pressed={activeNoteKey === itemNoteKey}
															title={noteSnippet
																? `Note: ${noteSnippet}`
																: `Add personal note for ${item.title}`}
															aria-label={hasNote
																? `Edit personal note for ${item.title}`
																: `Add personal note for ${item.title}`}
															onclick={() =>
																openNotesDrawer({
																	noteKey: itemNoteKey,
																	scope: 'item',
																	page: 'interview-questions',
																	title: item.title,
																	href: qHref,
																	subtitle: mod.name
																})}
														>
															<svg
																width="14"
																height="14"
																viewBox="0 0 24 24"
																fill="none"
																stroke="currentColor"
																stroke-width="2"
																stroke-linecap="round"
																stroke-linejoin="round"
																aria-hidden="true"
															>
																<path d="M12 20h9"></path>
																<path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
															</svg>
															{#if hasNote}
																<span class="eq-pencil-dot" aria-hidden="true"></span>
															{/if}
														</button>
														<button
															type="button"
															class="eq-guide-btn"
															class:is-open={isOpen}
															aria-expanded={isOpen}
															title={isOpen ? `Hide guide for ${item.title}` : `Show guide for ${item.title}`}
															aria-label={isOpen ? `Hide guide for ${item.title}` : `Show guide for ${item.title}`}
															onclick={() => toggleQuestion(item.id)}
														>
															<svg
																width="14"
																height="14"
																viewBox="0 0 24 24"
																fill="none"
																stroke="currentColor"
																stroke-width="2"
																stroke-linecap="round"
																stroke-linejoin="round"
																aria-hidden="true"
															>
																<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
																<path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
															</svg>
														</button>
													</div>
												{:else}
													<button
														type="button"
														class="cr-question-main"
														aria-expanded={isOpen}
														aria-controls={`cr-detail-${item.id}`}
														onclick={() => toggleQuestion(item.id)}
													>
														<span class="cr-q-title" class:cr-completed={completed}
															>{item.title}</span
														>
														<span class="cr-q-meta">
															<span class="cr-tag" class:cr-tag--p0={item.priority === 'P0'}
																>{item.priority}</span
															>
															<span class={`cr-tag ${diffClass(item.difficulty)}`}
																>{item.difficulty}</span
															>
															{#if qFocusMs > 0}
																<span class="cr-tag cr-tag--focus" title="Focus time spent on this question">
																	⏱ {formatFocusDuration(qFocusMs)}
																</span>
															{/if}
														</span>
														<span class="cr-q-chevron">
															<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																><use href="#cr-i-chevron" /></svg
															>
														</span>
													</button>
													<div class="cr-row-actions">
														<button
															type="button"
															class="cr-note-btn"
															class:cr-note-btn--filled={hasNote}
															aria-pressed={activeNoteKey === itemNoteKey}
															title={noteSnippet
																? `Note: ${noteSnippet}`
																: `Add personal note for ${item.title}`}
															onclick={() =>
																openNotesDrawer({
																	noteKey: itemNoteKey,
																	scope: 'item',
																	page: 'interview-questions',
																	title: item.title,
																	href: qHref,
																	subtitle: mod.name
																})}
														>
															<svg class="cr-ico cr-ico--xs" aria-hidden="true"
																><use href="#cr-i-note" /></svg
															>
															<span>{hasNote ? 'Note •' : 'Note'}</span>
														</button>
														<a
															class="eq-guide-btn"
															href={qHref}
															title={`Open full guide page for ${item.title}`}
															aria-label={`Open full guide page for ${item.title}`}
														>
															<svg
																width="14"
																height="14"
																viewBox="0 0 24 24"
																fill="none"
																stroke="currentColor"
																stroke-width="2"
																stroke-linecap="round"
																stroke-linejoin="round"
																aria-hidden="true"
															>
																<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
																<path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
															</svg>
														</a>
													</div>
												{/if}
											</div>

											{#if isOpen}
												<div class="cr-q-details" id={`cr-detail-${item.id}`}>
													{#if mod.kind === 'concept'}
														<p>{item.brief}</p>
														<div class="cr-q-details-bottom">
															<button
																type="button"
																class="cr-btn"
																onclick={() => openQuestionInQueue(item.id)}
															>
																Answer in queue
															</button>
															<a class="cr-ref-link" href={qHref}>Full guide page →</a>
														</div>
													{:else if isDsa}
														{@const modGuide = buildCustomQuestionGuide(item, item.pattern || mod.name)}
														<div style="margin-bottom:12px;">
															{@render customGuideGrid(modGuide, item, false)}
														</div>
														<div class="cr-dsa-meta-grid">
															<div class="cr-dsa-meta-row">
																<span class="cr-dsa-meta-label">Technique / Algo</span>
																{#each item.tech || [] as t}
																	<span class="cr-tag">{t}</span>
																{/each}
															</div>
															<div class="cr-dsa-meta-row">
																<span class="cr-dsa-meta-label">Data Structure</span>
																{#if item.ds && item.ds.length}
																	{#each item.ds as d}
																		<span class="cr-tag">{d}</span>
																	{/each}
																{:else}
																	<span class="cr-tag cr-tag--topic">Scalar / Bits</span>
																{/if}
															</div>
															<div class="cr-dsa-meta-row">
																<span class="cr-dsa-meta-label"
																	>Frequency ({item.stars}/5★)</span
																>
																<span>{item.freqSummary}</span>
															</div>
															{#if item.csvTopics}
																<div class="cr-dsa-meta-row">
																	<span class="cr-dsa-meta-label">FG 300 Topics</span>
																	<span>{item.csvTopics.join(', ')}</span>
																</div>
															{/if}
															<div class="cr-dsa-meta-row">
																<span class="cr-dsa-meta-label">Universal Lists</span>
																{#each item.lists || [] as name}
																	{@const targetRoute = categoryRouteByCategory(
																		listSlugToCategory[name] || 'dsa'
																	)}
																	<a class="cr-list-pill" href={targetRoute.path}>
																		{name}
																		<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																			><use href="#cr-i-arrow" /></svg
																		>
																	</a>
																{/each}
															</div>
														</div>
														<div class="cr-q-details-bottom">
															<a class="cr-ref-link" href={qHref}>Problem guide &amp; notes →</a>
															{#if item.ref}
																<a
																	class="cr-ref-link"
																	href={item.ref}
																	target="_blank"
																	rel="noopener noreferrer"
																>
																	Solve on LeetCode
																	<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																		><use href="#cr-i-external" /></svg
																	>
																</a>
															{/if}
														</div>
													{:else}
														<p>{item.brief}</p>
														{#if item.code}
															<p class="cr-ref-caption">{runNoteForCategory(mod.category)}</p>
															<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
															<pre
																class="cr-source-code"
																tabindex="0"
																role="region"
																aria-label="Quiz code"><code>{item.code}</code></pre>
														{/if}
														{#if item.answer}
															<details
																class="cr-answer"
																open={revealed.has(item.id)}
																ontoggle={(e) => {
																	const isOpenNow = e.currentTarget.open;
																	const next = new Set(revealed);
																	if (isOpenNow) next.add(item.id);
																	else next.delete(item.id);
																	revealed = next;
																	if (isOpenNow) {
																		trackEvent('question_answer_revealed', {
																			question_id: item.id,
																			question_key: item.pKey,
																			category: item.category,
																			has_code: Boolean(item.code),
																			has_output: Boolean(item.output)
																		});
																	}
																}}
															>
																<summary
																	>{item.code && item.output
																		? 'Reveal output and explanation'
																		: 'Reveal model answer'}</summary
																>
																<div class="cr-answer-body">
																	{#if item.output}
																		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
																		<pre
																			class="cr-source-code"
																			tabindex="0"
																			role="region"
																			aria-label="Expected output or reference snippet"><code
																				>{item.output}</code
																			></pre>
																	{/if}
																	<p>{item.answer}</p>
																	{#if item.follow}
																		<p class="cr-follow">
																			<strong>Follow-up</strong> · {item.follow}
																		</p>
																	{/if}
																</div>
															</details>
														{/if}
														<div class="cr-q-details-bottom">
															<a class="cr-ref-link" href={qHref}>Permalink &amp; full guide →</a>
															<span class="cr-ref-caption">Suggested reference</span>
															<a
																class="cr-ref-link"
																href={item.ref || mod.ref}
																target="_blank"
																rel="noopener noreferrer"
															>
																{item.ref ? hostnameOf(item.ref, mod.refLabel) : mod.refLabel}
																<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																	><use href="#cr-i-external" /></svg
																>
															</a>
															{#if item.related}
																<a
																	class="cr-ref-link"
																	href={item.related}
																	target="_blank"
																	rel="noopener noreferrer"
																>
																	Related BFE.dev quiz
																	<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																		><use href="#cr-i-external" /></svg
																	>
																</a>
															{/if}
														</div>
													{/if}

													{#if hasNote || inlineNoteOpen.has(item.id)}
														<div style="margin-top:12px">
															<NoteEditor
																noteKey={itemNoteKey}
																scope="item"
																page="interview-questions"
																title={item.title}
																variant="integrated"
																compact={true}
																autoFocus={!hasNote && inlineNoteOpen.has(item.id)}
																onPopOut={() =>
																	openNotesDrawer({
																		noteKey: itemNoteKey,
																		scope: 'item',
																		page: 'interview-questions',
																		title: item.title,
																		href: qHref,
																		subtitle: mod.name
																	})}
															/>
														</div>
													{:else}
														<div class="cr-note-prompt-bar">
															<span class="cr-note-prompt-label">
																<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																	><use href="#cr-i-note" /></svg
																>
																Personal notes
															</span>
															<div class="cr-note-prompt-actions">
																<button
																	type="button"
																	class="cr-note-btn"
																	onclick={() => openInlineNote(item.id)}
																>
																	+ Write inline
																</button>
																<button
																	type="button"
																	class="cr-note-btn"
																	onclick={() =>
																		openNotesDrawer({
																			noteKey: itemNoteKey,
																			scope: 'item',
																			page: 'interview-questions',
																			title: item.title,
																			href: qHref,
																			subtitle: mod.name
																		})}
																>
																	Open drawer
																</button>
															</div>
														</div>
													{/if}
												</div>
											{/if}
										</div>
									{/each}
								</div>
								<div class="cr-module-footer">
									<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-book" /></svg>
									<span>Reference:</span>
									<a href={mod.ref} target="_blank" rel="noopener noreferrer">{mod.refLabel}</a>
									<svg class="cr-ico cr-ico--sm" aria-hidden="true"
										><use href="#cr-i-external" /></svg
									>
								</div>
							{/if}
						</article>
					{/each}
				{/if}
			</div>
				{/if}
			</section>
		{:else}
			<section class="cr-queue cr-glass" aria-label="Concept practice queue">
				<div class="cr-queue-header">
					<p class="cr-queue-count">
						{queueAnsweredCount} of {queueItems.length} answered · {queueReviewedCount} reviewed
					</p>
				</div>
				<div
					class="cr-progress"
					role="progressbar"
					aria-label="Concept questions answered"
					aria-valuemin={0}
					aria-valuemax={queueItems.length}
					aria-valuenow={queueAnsweredCount}
				>
					<span style="width:{pct(queueAnsweredCount, queueItems.length)}%"></span>
				</div>

				{#if !activeQueueItem}
					<h2 tabindex="-1">
						{queueAnsweredCount === queueItems.length ? 'Round complete' : 'End of the queue'}
					</h2>
					<p class="cr-queue-prompt">
						{queueAnsweredCount === queueItems.length
							? 'You answered every question in this queue. You can still review or revise any answer.'
							: 'Skipped questions are still unanswered. Go back to them or revisit your earlier answers.'}
					</p>
					<div class="cr-queue-actions">
						{#if queueAnsweredCount < queueItems.length}
							<button
								type="button"
								class="cr-btn cr-btn--primary"
								onclick={() => {
									const first = queueItems.find((i) => !queueSubmitted[i.id]);
									if (first) {
										queuePositions = { ...queuePositions, [category]: first.id };
										storeQueue();
									}
								}}
							>
								Go to first unanswered
							</button>
						{/if}
						<button
							type="button"
							class="cr-btn"
							onclick={() => {
								if (queueItems[0]) {
									queuePositions = { ...queuePositions, [category]: queueItems[0].id };
									storeQueue();
								}
							}}
						>
							Back to first question
						</button>
					</div>
				{:else}
					{@const qIdx = queueItems.indexOf(activeQueueItem)}
					{@const submitted = Boolean(queueSubmitted[activeQueueItem.id])}
					{@const draft =
						queueDrafts[activeQueueItem.id] ?? queueSubmitted[activeQueueItem.id] ?? ''}
					{@const activeNoteKeyForQueue = `item:${activeQueueItem.pKey}`}
					{@const queueHasNote = studyStore.hasNote(activeNoteKeyForQueue)}
					<div class="cr-queue-meta">
						<span class="cr-tag"
							>{activeQueueItem.category === 'react' ? 'React' : 'JavaScript'}</span
						>
						<span class="cr-tag" class:cr-tag--p0={activeQueueItem.priority === 'P0'}
							>{activeQueueItem.priority}</span
						>
						<span class={`cr-tag ${diffClass(activeQueueItem.difficulty)}`}
							>{activeQueueItem.difficulty}</span
						>
						<button
							type="button"
							class="cr-note-btn"
							class:cr-note-btn--filled={queueHasNote}
							aria-pressed={activeNoteKey === activeNoteKeyForQueue}
							onclick={() =>
								openNotesDrawer({
									noteKey: activeNoteKeyForQueue,
									scope: 'item',
									page: 'interview-questions',
									title: activeQueueItem.title,
									href: `/questions/${questionSlug(activeQueueItem)}`,
									subtitle: 'Concept Queue'
								})}
						>
							<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-note" /></svg>
							<span>{queueHasNote ? 'Notes •' : 'Notes'}</span>
						</button>
						<span class="cr-queue-count">Question {qIdx + 1} of {queueItems.length}</span>
					</div>
					<h2 tabindex="-1">{activeQueueItem.title}</h2>
					<p class="cr-queue-prompt">{activeQueueItem.brief}</p>
					<form onsubmit={submitQueueAnswer}>
						<label for="cr-queue-answer">Your answer</label>
						<textarea
							id="cr-queue-answer"
							rows="5"
							maxlength={MAX_ANSWER}
							value={draft}
							placeholder="Explain what happens, why it happens, and how you would fix it."
							oninput={(e) => updateQueueDraft(activeQueueItem.id, e.currentTarget.value)}
						></textarea>
						<p class="cr-queue-save-status" role="status">{queueSaveNote}</p>
						<div class="cr-queue-actions">
							<button type="submit" class="cr-btn cr-btn--primary">
								{submitted ? 'Save revised answer' : 'Submit & compare'}
							</button>
						</div>
					</form>

					{#if submitted}
						<section class="cr-queue-feedback">
							<h3>Compare with a model answer</h3>
							<p>{activeQueueItem.answer}</p>
							{#if activeQueueItem.points?.length}
								<strong>What a strong answer covers</strong>
								<ul>
									{#each activeQueueItem.points as point}
										<li>{point}</li>
									{/each}
								</ul>
							{/if}
							{#if activeQueueItem.follow}
								<p><strong>Follow-up</strong> · {activeQueueItem.follow}</p>
							{/if}
							<div class="cr-queue-actions">
								{#if activeQueueItem.ref}
									<a
										class="cr-ref-link"
										href={activeQueueItem.ref}
										rel="noopener noreferrer"
										target="_blank"
									>
										Read the reference
										<svg class="cr-ico cr-ico--sm" aria-hidden="true"
											><use href="#cr-i-external" /></svg
										>
									</a>
								{/if}
								<button
									type="button"
									class="cr-btn"
									aria-pressed={isChecked(activeQueueItem)}
									onclick={() => roadmapStore.setCheck(activeQueueItem, !isChecked(activeQueueItem), 'concept_queue')}
								>
									{isChecked(activeQueueItem) ? 'Reviewed · undo' : 'Mark reviewed'}
								</button>
							</div>
							<div style="margin-top:14px">
								<NoteEditor
									noteKey={activeNoteKeyForQueue}
									scope="item"
									page="interview-questions"
									title={activeQueueItem.title}
									variant="integrated"
									compact={true}
									onPopOut={() =>
										openNotesDrawer({
											noteKey: activeNoteKeyForQueue,
											scope: 'item',
											page: 'interview-questions',
											title: activeQueueItem.title,
											href: `/questions/${questionSlug(activeQueueItem)}`,
											subtitle: 'Concept Queue'
										})}
								/>
							</div>
						</section>
					{/if}

					<div class="cr-queue-actions cr-queue-nav">
						<button
							type="button"
							class="cr-btn"
							disabled={qIdx === 0}
							onclick={() => {
								const prev = queueItems[qIdx - 1];
								if (prev) {
									queuePositions = { ...queuePositions, [category]: prev.id };
									storeQueue();
								}
							}}
						>
							Previous
						</button>
						<button
							type="button"
							class="cr-btn"
							onclick={() => {
								const nextId = queueItems[qIdx + 1]?.id || 'summary';
								queuePositions = { ...queuePositions, [category]: nextId };
								storeQueue();
							}}
						>
							{submitted
								? qIdx === queueItems.length - 1
									? 'View summary'
									: 'Next question'
								: qIdx === queueItems.length - 1
									? 'Skip to summary'
									: 'Skip for now'}
						</button>
					</div>
				{/if}
			</section>
		{/if}
	{/snippet}

	{#snippet overlay()}
		{#if hmTooltip.visible}
			{@const keys = roadmapStore.activity[hmTooltip.dateStr] || []}
			<div
				bind:this={hmTooltipEl}
				class="cr-hm-tooltip"
				role="tooltip"
				style={`left:${hmTooltip.x}px;top:${hmTooltip.y}px;`}
			>
				<div class="cr-hm-tt-head">
					<span>
						{keys.length === 0
							? 'No problems solved'
							: `${keys.length} ${keys.length === 1 ? 'problem' : 'problems'} solved`}
					</span>
					<span class="cr-hm-tt-date">{formatDateDisplay(hmTooltip.dateStr)}</span>
				</div>
				{#if keys.length > 0}
					<ul class="cr-hm-tt-list">
						{#each keys.slice(0, 8) as k}
							{@const it = itemByProgressKey.get(k)}
							<li class="cr-hm-tt-item">
								<span class="cr-hm-tt-name">{it ? it.title : k}</span>
								{#if it}
									<span class="cr-hm-tt-meta">
										<span class={`cr-tag cr-tag--xs ${diffClass(it.difficulty)}`}>{it.difficulty}</span>
										{#if it.stars}<span>{it.stars}★</span>{/if}
									</span>
								{/if}
							</li>
						{/each}
						{#if keys.length > 8}
							<li class="cr-hm-tt-more">+{keys.length - 8} more</li>
						{/if}
					</ul>
				{/if}
			</div>
		{/if}
	{/snippet}
</AppShell>
