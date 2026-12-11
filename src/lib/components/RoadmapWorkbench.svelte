<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import EnrollButton from '$lib/components/EnrollButton.svelte';
	import ItemStopwatch from '$lib/components/ItemStopwatch.svelte';
	import NoteEditor from '$lib/components/NoteEditor.svelte';
	import QuestionCardMenu from '$lib/components/QuestionCardMenu.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import TimerModeControls from '$lib/components/TimerModeControls.svelte';
	import { computeHeatmapTooltipCoords } from '$lib/utils/heatmapTooltip';
	import {
		allQuestions,
		itemByProgressKey,
		moduleKind,
		modules,
		progressKey,
		questionToCardSeed
	} from '$lib/data/interviewQuestions';
	import type { FlattenedQuestion, QuestionItem, QuestionModule, Track } from '$lib/data/types';
	import {
		DATA_STRUCTURE_ENTRIES,
		PATTERN_ENTRIES,
		categoryRouteByCategory,
		getCategoryItems,
		getCategoryModules,
		questionSlug,
		type CategoryRouteMeta
	} from '$lib/seo/catalog';
	import { buildCategoryJsonLd } from '$lib/seo/head';
	import { getNoteSnippet } from '$lib/markdown/render';
	import { formatFocusDuration, formatStopwatch } from '$lib/focus/protocol';
	import { QUEUE_KEY, localDateKey, roadmapStore, storage } from '$lib/stores/roadmap.svelte';
	import { gamificationStore } from '$lib/stores/gamification.svelte';
	import { stopwatchStore } from '$lib/stores/stopwatch.svelte';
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
		cat === 'dsa' || cat === 'blind75' || cat === 'neetcode150';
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
	let sortBy = $state<QuestionSortOption>('default');

	let moduleOverrides = $state<Record<string, boolean>>({});
	let openQuestions = $state<Set<string>>(new Set());
	let inlineNoteOpen = $state<Set<string>>(new Set());
	let revealed = $state<Set<string>>(new Set());
	let dueBannerDismissed = $state(false);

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
		loadQueueFromStorage();

		const urlParams = new URLSearchParams(window.location.search);
		const qParam = urlParams.get('q');
		if (qParam) {
			search = qParam;
			openVisibleModules();
		}

		if (hmScrollEl) hmScrollEl.scrollLeft = hmScrollEl.scrollWidth;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && hmTooltip.visible) {
				hmTooltip.visible = false;
			}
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

		// Lightweight integration API preserved
		(window as unknown as { CodingRoadmap: unknown }).CodingRoadmap = {
			mount: () => document.getElementById('cr-app'),
			setTrack: (next: Track) =>
				void goto(next === 'long' ? '/python' : '/'),
			setTheme: (choice: 'light' | 'dark' | 'system') => roadmapStore.setTheme(choice),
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
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('pointerdown', onPointerDown);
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

	const isDsaView = $derived(track === 'short' && isDsaCategory(category));
	const isLong = $derived(track === 'long');
	const hasOutputMod = $derived(
		modules.some(
			(m) => m.track === track && (category === 'all' || m.category === category) && moduleKind(m) === 'output'
		)
	);
	const inQueue = $derived(track === 'short' && format === 'concept' && !isDsaView);

	const statItems = $derived.by(() =>
		isDsaView
			? listStats(category).items
			: category !== 'all'
				? allQuestions.filter((item) => item.track === track && item.category === category)
				: uniqueTrackQuestions(track)
	);
	const statDone = $derived(statItems.filter(isChecked).length);
	const statP0Remaining = $derived(
		statItems.filter((item) => item.priority === 'P0' && !isChecked(item)).length
	);
	const statPct = $derived(pct(statDone, statItems.length));
	const statTimeMs = $derived(stopwatchStore.getItemsTotalMs(statItems));
	const statTimeRunning = $derived(stopwatchStore.hasRunningInItems(statItems));
	const statTimedCount = $derived(stopwatchStore.getTimedItemsCount(statItems));
	const habitLedger = $derived(gamificationStore.ledger);
	const habitContract = $derived(gamificationStore.contract);
	const calSummary = $derived(gamificationStore.calibrationSummary);
	const activeRepairQuests = $derived(gamificationStore.activeRepairQuests);
	const viceSnap = $derived(viceStore.snapshot);

	const statEasy = $derived(statItems.filter((i) => i.difficulty === 'Easy'));
	const statMed = $derived(statItems.filter((i) => i.difficulty === 'Medium'));
	const statHard = $derived(statItems.filter((i) => i.difficulty === 'Hard'));

	const dsaFilterOptions = $derived.by(() => {
		if (!isDsaView) return { techs: [] as [string, number][], dss: [] as [string, number][] };
		const items = listStats(category).items;
		const tc = new Map<string, number>();
		const ds = new Map<string, number>();
		for (const item of items) {
			for (const t of item.tech || []) tc.set(t, (tc.get(t) || 0) + 1);
			for (const d of item.ds || []) ds.set(d, (ds.get(d) || 0) + 1);
		}
		return {
			techs: [...tc.entries()].sort((a, b) => a[0].localeCompare(b[0])),
			dss: [...ds.entries()].sort((a, b) => a[0].localeCompare(b[0]))
		};
	});

	const hasActiveFilters = $derived.by(() => {
		if (search.trim() || status !== 'all' || difficulty !== 'all' || sortBy !== 'default') {
			return true;
		}
		if (isDsaView) {
			return dsaTech !== 'all' || dsaDs !== 'all' || dsaFreq !== 'all';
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
				if (status === 'done' && !isChecked(item)) return false;
				if (status === 'todo' && isChecked(item)) return false;
				if (status === 'notes' && !noteText.trim()) return false;
				if (status === 'due' && !studyStore.isDue(item.pKey)) return false;
				if (status === 'srs' && !studyStore.hasCard(item.pKey)) return false;

				if (!matchesDifficulty(item, difficulty)) return false;

				if (dsaMode) {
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

		return sortByQuestionOrder(matched, sortBy, (item) => item);
	}

	const visibleRows = $derived.by(() =>
		modules
			.filter(
				(mod) =>
					mod.track === track &&
					(category === 'all' ? !isDsaCategory(mod.category) : mod.category === category) &&
					(format === 'all' || moduleKind(mod) === format)
			)
			.map((mod) => ({ mod, items: filteredItemsForModule(mod) }))
			.filter((row) => row.items.length > 0)
	);

	const totalShown = $derived(visibleRows.reduce((n, r) => n + r.items.length, 0));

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
		sortBy = 'default';
		if (trackReset && hadFilters) {
			trackEvent('workbench_filters_reset', { category, track });
		}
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

	async function enrollModule(mod: QuestionModule, items: FlattenedQuestion[]) {
		const added = await studyStore.enrollMany(items.map(questionToCardSeed));
		trackEvent('module_enrolled_to_srs', {
			module_id: mod.id,
			module_name: mod.name,
			category: mod.category,
			visible_count: items.length,
			added_count: added
		});
		if (added > 0) {
			roadmapStore.showToast(
				`Added ${added} card${added === 1 ? '' : 's'} from ${mod.name} to Daily Review`
			);
		} else {
			roadmapStore.showToast(`All shown questions in ${mod.name} are already in Daily Review`);
		}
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
		const rNext = new Set(revealed);
		rNext.delete(next.id);
		revealed = rNext;
		queueMicrotask(() => {
			document
				.getElementById(`cr-q-${next.id}`)
				?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

	const categoryModules = $derived(getCategoryModules(routeMeta.category, routeMeta.track));
	const categoryItems = $derived(getCategoryItems(routeMeta.category, routeMeta.track));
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

	{#snippet children({ openReviewDialog, openAccountabilityDialog, openNotesDrawer, activeNoteKey })}
		<div class="cr-intro">
			<div class="cr-heading-row">
				<div class="cr-title-group">
					<h1 class="cr-h1" id="cr-title" tabindex="-1">{routeMeta.h1}</h1>
					<SectionInfoTip text={routeMeta.intro} label={`About ${routeMeta.navLabel}`} />
				</div>
				{#if !inQueue}
					<button type="button" class="cr-btn cr-btn--primary" onclick={practiceNext}>
						<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-arrow" /></svg> Practice next
					</button>
				{/if}
			</div>
		</div>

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

		<div class="cr-stats" aria-label="Roadmap progress summary">
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-grid" /></svg> Total exercises
				</div>
				<div class="cr-stat-number">{statItems.length}</div>
				{#if statEasy.length || statMed.length || statHard.length}
					<div class="cr-stat-note cr-diff-pills">
						{#if statEasy.length}
							<span class="cr-tag cr-tag--xs cr-diff--easy">
								Easy {statEasy.filter(isChecked).length}/{statEasy.length}
							</span>
						{/if}
						{#if statMed.length}
							<span class="cr-tag cr-tag--xs cr-diff--medium">
								Med {statMed.filter(isChecked).length}/{statMed.length}
							</span>
						{/if}
						{#if statHard.length}
							<span class="cr-tag cr-tag--xs cr-diff--hard">
								Hard {statHard.filter(isChecked).length}/{statHard.length}
							</span>
						{/if}
					</div>
				{:else}
					<div class="cr-stat-note">Curated interview practice</div>
				{/if}
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-check" /></svg> Completed
				</div>
				<div class="cr-stat-number">{statDone}</div>
				<div class="cr-stat-note cr-stat-note--accent">{statPct}% complete</div>
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-target" /></svg> Essential
					remaining
				</div>
				<div class="cr-stat-number">{statP0Remaining}</div>
				<div class="cr-stat-note">
					{isDsaView ? '4–5★ high-frequency left' : 'P0 priority questions'}
				</div>
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-activity" /></svg> Overall
					completion
				</div>
				<div class="cr-stat-number">{statPct}<small>%</small></div>
				<div class="cr-stat-progress cr-progress">
					<span style="width:{statPct}%"></span>
				</div>
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-timer" /></svg> Time
					spent
				</div>
				<div class="cr-stat-number">
					{statTimeRunning ? formatStopwatch(statTimeMs) : formatFocusDuration(statTimeMs)}
				</div>
				<div class="cr-stat-note" class:cr-stat-note--accent={statTimeRunning}>
					{#if statTimeRunning}
						{stopwatchStore.activeKey && stopwatchStore.getCountdownRemainingMs(stopwatchStore.activeKey) !== null
							? 'Countdown running'
							: 'Stopwatch running'}
					{:else if statTimedCount > 0}
						{statTimedCount} item{statTimedCount === 1 ? '' : 's'} timed · {stopwatchStore.defaultMode === 'countdown'
							? `${stopwatchStore.countdownMinutes}m default`
							: 'Stopwatch'}
					{:else}
						Default: {stopwatchStore.defaultMode === 'countdown'
							? `${stopwatchStore.countdownMinutes}m countdown`
							: 'Stopwatch'}
					{/if}
				</div>
			</div>
		</div>

		{#if roadmapStore.resolvedTheme === 'vice' || viceStore.hudEnabled}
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

		<section class="cr-habit-strip cr-glass" aria-label="Habit contract and cognitive calibration">
			<div class="cr-habit-metrics">
				<div class="cr-habit-metric">
					<span class="cr-habit-label">Daily MVP</span>
					<strong class="cr-habit-val" class:is-met={habitLedger.todayMet}>
						{habitLedger.todayReviews}/{habitContract.dailyReviewFloor} cards
						{#if habitLedger.todayMet}· ✓{/if}
					</strong>
					{#if habitContract.implementationIntention.cue || habitContract.implementationIntention.place}
						<span class="cr-habit-sub">
							{[habitContract.implementationIntention.cue, habitContract.implementationIntention.place]
								.filter(Boolean)
								.join(' · ')}
						</span>
					{/if}
				</div>
				<div class="cr-habit-metric">
					<span class="cr-habit-label">Weekly Cadence</span>
					<strong class="cr-habit-val">
						{habitLedger.weeklyHits}/{habitLedger.weeklyTarget} days
					</strong>
					<span class="cr-habit-sub">
						{7 - habitLedger.weeklyTarget} rest day{7 - habitLedger.weeklyTarget === 1 ? '' : 's'}/wk · {habitLedger.effectiveStreakDays}d streak
					</span>
				</div>
				<div class="cr-habit-metric">
					<span class="cr-habit-label">Recovery Shields</span>
					<strong class="cr-habit-val">
						{habitLedger.shields}/{habitLedger.maxShields} 🛡
					</strong>
					<span class="cr-habit-sub">
						{habitLedger.shields >= habitLedger.maxShields
							? 'Max capacity'
							: `${habitLedger.shieldProgress}/100 to next`}
					</span>
				</div>
				<div class="cr-habit-metric">
					<span class="cr-habit-label">Calibration (30d)</span>
					<strong class="cr-habit-val">
						{calSummary.sampleCount > 0 ? `${calSummary.brierScore}/100` : '—'}
					</strong>
					<span class="cr-habit-sub">
						{calSummary.sampleCount > 0
							? `${calSummary.biasLabel} (${calSummary.sampleCount})`
							: 'Bet Q/W/E in Review'}
					</span>
				</div>
			</div>
			<div class="cr-habit-actions">
				{#if activeRepairQuests.length > 0}
					<button
						type="button"
						class="cr-btn cr-btn--sm"
						onclick={() => openReviewDialog('review', activeRepairQuests[0].cardKey)}
						title="Practice your top Weak-Spot Repair Quest"
					>
						Repair ({activeRepairQuests.length})
					</button>
				{/if}
				<button
					type="button"
					class="cr-btn cr-btn--sm"
					onclick={() => openAccountabilityDialog('contract')}
				>
					Contract
				</button>
				<button
					type="button"
					class="cr-btn cr-btn--sm"
					onclick={() => openAccountabilityDialog('peers')}
				>
					Study Pacts
				</button>
				<button
					type="button"
					class="cr-btn cr-btn--sm"
					onclick={() => viceStore.openHub('heist')}
					title="Open Vice City Command Hub"
				>
					★{viceSnap.heatStars} Vice ({viceSnap.weeklyHeist.cutPct}%)
				</button>
			</div>
		</section>

		<section class="cr-heatmap-card cr-glass" aria-label="Daily practice heatmap">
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

		{#if !inQueue}
			<search class="cr-filters">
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
					{#if isDsaView}
						<option value="freq-desc">Frequency (High → Low)</option>
						<option value="freq-asc">Frequency (Low → High)</option>
					{/if}
					<option value="diff-asc">Difficulty (Easy → Hard)</option>
					<option value="diff-desc">Difficulty (Hard → Easy)</option>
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

				{#if hasActiveFilters}
					<button type="button" class="cr-btn cr-btn--sm" onclick={() => resetFilters()}>
						Reset filters
					</button>
				{/if}
				<span class="cr-filter-note" aria-live="polite">
					{totalShown} {totalShown === 1 ? 'exercise' : 'exercises'} shown
				</span>
			</search>

			<div class="cr-timer-toolbar">
				<TimerModeControls />
			</div>

			<div class="cr-module-stack" aria-label="Coding modules">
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
						{@const modItemsWithKeys = mod.items.map((i) => ({
							pKey: progressKey(i)
						}))}
						{@const modTimeMs = stopwatchStore.getItemsTotalMs(modItemsWithKeys)}
						{@const modRunning = stopwatchStore.hasRunningInItems(modItemsWithKeys)}
						{@const expanded = moduleOverrides[mod.id] ?? true}
						{@const modNoteKey = `mod:${mod.id}`}
						{@const modHasNote = studyStore.hasNote(modNoteKey)}
						{@const modNoteSnippet = modHasNote
							? getNoteSnippet(studyStore.getNote(modNoteKey)?.markdown ?? '')
							: ''}
						{@const modInSrsCount = items.filter((i) => studyStore.hasCard(i.pKey)).length}
						{@const modAllInSrs = items.length > 0 && modInSrsCount === items.length}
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
									class:cr-note-btn--filled={modAllInSrs}
									onclick={() => enrollModule(mod, items)}
									title="Add all visible questions in this module to Daily Review"
								>
									{modAllInSrs
										? `✓ Review (${modInSrsCount}/${items.length})`
										: `+ Review (${items.length - modInSrsCount})`}
								</button>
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
									<div class="cr-module-count">
										{#if modTimeMs > 0 || modRunning}
											<span
												class="cr-module-time"
												class:is-running={modRunning}
												title="Time spent on this section"
											>
												⏱ {modRunning ? formatStopwatch(modTimeMs) : formatFocusDuration(modTimeMs)}
											</span>
										{/if}
										<span>{done}/{total} done</span>
									</div>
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
															onchange={(e) => roadmapStore.setCheck(item, e.currentTarget.checked, 'workbench')}
														/>
														<span class="cr-check-ui"
															><svg class="cr-ico" aria-hidden="true"
																><use href="#cr-i-check" /></svg
															></span
														>
													</label>
												{/if}

												{#if isDsa}
													<div class="cr-question-main cr-question-link">
														<span class="cr-q-head">
															<span class="cr-q-title-row">
																<a class="cr-q-title" class:cr-completed={completed} href={qHref}
																	>{item.title}</a
																>
																{#if item.ref}
																	<a
																		class="cr-q-ext-link"
																		href={item.ref}
																		target="_blank"
																		rel="noopener noreferrer"
																		title={`Solve ${item.title} on LeetCode`}
																		aria-label={`Solve ${item.title} on LeetCode`}
																	>
																		<svg class="cr-ico cr-ico--xs" aria-hidden="true"
																			><use href="#cr-i-external" /></svg
																		>
																	</a>
																{/if}
															</span>
															{#if (item.tech?.length || 0) + (item.ds?.length || 0) > 0}
																<span class="cr-q-sub">
																	{[...(item.tech || []), ...(item.ds || [])].join(' · ')}
																</span>
															{/if}
														</span>
													</div>
													<QuestionCardMenu
														menuId={`cr-more-${item.id}`}
														title={item.title}
														href={qHref}
														extHref={item.ref}
														extLabel={`Solve ${item.title} on LeetCode`}
														{hasNote}
														{noteSnippet}
														onOpenNote={() =>
															openNotesDrawer({
																noteKey: itemNoteKey,
																scope: 'item',
																page: 'interview-questions',
																title: item.title,
																href: qHref,
																subtitle: mod.name
															})}
														showDetailsToggle={true}
														detailsOpen={isOpen}
														onToggleDetails={() => toggleQuestion(item.id)}
														metaSummary={[...(item.tech || []), ...(item.ds || [])].join(' · ')}
														listBadges={(item.lists || [])
															.filter((n) => n !== activeListName)
															.map((n) => listDisplayLabel[n] || n)}
														enrolledSeed={questionToCardSeed(item)}
														onOpenReview={(k) => openReviewDialog('review', k)}
														onReviewToggled={(added) =>
															roadmapStore.showToast(
																added ? 'Added to Daily Review' : 'Removed from Daily Review'
															)}
													/>
													<div class="cr-q-foot">
														<span class="cr-q-meta">
															{#each (item.lists || []).filter((n) => n !== activeListName) as name}
																<span class="cr-tag cr-tag--list" title={`Also in ${name}`}>
																	{listDisplayLabel[name] || name}
																</span>
															{/each}
															<span class={`cr-tag ${diffClass(item.difficulty)}`}
																>{item.difficulty}</span
															>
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
														<div class="cr-row-actions">
															<ItemStopwatch
																pKey={item.pKey}
																title={item.title}
																category={item.category}
																moduleId={mod.id}
															/>
															<button
																type="button"
																class="cr-note-btn cr-note-btn--icon cr-action--secondary"
																class:cr-note-btn--filled={hasNote}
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
																<svg class="cr-ico cr-ico--xs" aria-hidden="true"
																	><use href="#cr-i-note" /></svg
																>
															</button>
															<EnrollButton
																seed={questionToCardSeed(item)}
																onOpenReview={(k) => openReviewDialog('review', k)}
																onToggled={(added) =>
																	roadmapStore.showToast(
																		added ? 'Added to Daily Review' : 'Removed from Daily Review'
																	)}
															/>
															<button
																type="button"
																class="cr-note-btn cr-action--secondary"
																aria-expanded={isOpen}
																onclick={() => toggleQuestion(item.id)}
															>
																Details
															</button>
														</div>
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
														<span class="cr-q-chevron">
															<svg class="cr-ico cr-ico--sm" aria-hidden="true"
																><use href="#cr-i-chevron" /></svg
															>
														</span>
													</button>
													<QuestionCardMenu
														menuId={`cr-more-${item.id}`}
														title={item.title}
														href={qHref}
														{hasNote}
														{noteSnippet}
														onOpenNote={() =>
															openNotesDrawer({
																noteKey: itemNoteKey,
																scope: 'item',
																page: 'interview-questions',
																title: item.title,
																href: qHref,
																subtitle: mod.name
															})}
														showDetailsToggle={true}
														detailsOpen={isOpen}
														onToggleDetails={() => toggleQuestion(item.id)}
														enrolledSeed={questionToCardSeed(item)}
														onOpenReview={(k) => openReviewDialog('review', k)}
														onReviewToggled={(added) =>
															roadmapStore.showToast(
																added ? 'Added to Daily Review' : 'Removed from Daily Review'
															)}
													/>
													<div class="cr-q-foot">
														<span class="cr-q-meta">
															<span class="cr-tag" class:cr-tag--p0={item.priority === 'P0'}
																>{item.priority}</span
															>
															<span class={`cr-tag ${diffClass(item.difficulty)}`}
																>{item.difficulty}</span
															>
														</span>
														<div class="cr-row-actions">
															<a
																class="cr-note-btn cr-detail-link cr-action--secondary"
																href={qHref}
																title={`Open full page for ${item.title}`}
															>
																Guide
															</a>
															<EnrollButton
																seed={questionToCardSeed(item)}
																onOpenReview={(k) => openReviewDialog('review', k)}
																onToggled={(added) =>
																	roadmapStore.showToast(
																		added ? 'Added to Daily Review' : 'Removed from Daily Review'
																	)}
															/>
															<ItemStopwatch
																pKey={item.pKey}
																title={item.title}
																category={item.category}
																moduleId={mod.id}
															/>
															<button
																type="button"
																class="cr-note-btn cr-action--secondary"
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
														</div>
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
								<EnrollButton
									seed={questionToCardSeed(activeQueueItem)}
									compact={false}
									onOpenReview={(k) => openReviewDialog('review', k)}
									onToggled={(added) =>
										roadmapStore.showToast(
											added ? 'Added to Daily Review' : 'Removed from Daily Review'
										)}
								/>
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
