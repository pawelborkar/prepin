<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import DonutChart from '$lib/components/DonutChart.svelte';
	import ForecastAndDistributionCharts from '$lib/components/ForecastAndDistributionCharts.svelte';
	import ProgressRing from '$lib/components/ProgressRing.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import StarRating from '$lib/components/StarRating.svelte';
	import TimelineChart from '$lib/components/TimelineChart.svelte';
	import { computeHeatmapTooltipCoords } from '$lib/utils/heatmapTooltip';
	import {
		computeDashboardSnapshot,
		formatFullDate,
		getTimelineSeries,
		getWindowDonutData,
		type DonutDimension,
		type TimelineMetric,
		type TimelineWindow
	} from '$lib/analytics/dashboard';
	import { itemByProgressKey } from '$lib/data/interviewQuestions';
	import { CURATED_PACKS, type StudyPack } from '$lib/srs/packs';
	import { formatFocusDuration, POMODORO_DASHBOARD_URL } from '$lib/focus/protocol';
	import { dashboardGoalsStore } from '$lib/stores/dashboardGoals.svelte';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { stopwatchStore } from '$lib/stores/stopwatch.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import '$lib/styles/dashboard.css';

	const TIMELINE_WINDOWS: Array<{ id: TimelineWindow; label: string }> = [
		{ id: 'this-week', label: 'This Week' },
		{ id: '7d', label: 'Past 7D' },
		{ id: '14d', label: '14D' },
		{ id: 'this-month', label: 'This Month' },
		{ id: '30d', label: '30D' },
		{ id: '90d', label: '90D' },
		{ id: '1y', label: '1Y' },
		{ id: 'all', label: 'All' }
	];

	let timelineWindow = $state<TimelineWindow>('30d');
	let timelineMetric = $state<TimelineMetric>('combined');
	let donutDimension = $state<DonutDimension>('format');
	let heatmapMode = $state<TimelineMetric>('combined');
	let showPassRateLine = $state(true);

	let goalsOpen = $state(false);
	let draftExercises = $state(3);
	let draftReviews = $state(10);
	let draftTargetDate = $state('');

	let taxTab = $state<'patterns' | 'data-structures'>('patterns');
	let taxSearch = $state('');
	let taxSort = $state<'least' | 'most' | 'count' | 'stars'>('least');

	let focusTab = $state<'next' | 'weak' | 'notes'>('next');
	let focusTrack = $state<'all' | 'frontend' | 'dsa' | 'backend' | 'ai-systems'>('all');
	let noteTagFilter = $state<string>('all');

	let hmScrollEl: HTMLElement | undefined = $state();
	let hmTooltipEl: HTMLDivElement | undefined = $state();
	let hmTooltip = $state<{
		visible: boolean;
		dateStr: string;
		solves: number;
		reviews: number;
		solvedKeys: string[];
		x: number;
		y: number;
	}>({
		visible: false,
		dateStr: '',
		solves: 0,
		reviews: 0,
		solvedKeys: [],
		x: 0,
		y: 0
	});

	const snapshot = $derived.by(() =>
		computeDashboardSnapshot({
			checks: roadmapStore.checks,
			activity: roadmapStore.activity,
			cards: [...studyStore.cardsByKey.values()],
			revlogs: studyStore.revlogs,
			notes: [...studyStore.notesByKey.values()],
			itemFocusMsByKey: stopwatchStore.getCombinedMap(),
			conceptProgress: dashboardGoalsStore.conceptProgress,
			goals: dashboardGoalsStore.goals
		})
	);

	const timelineSeries = $derived(getTimelineSeries(snapshot, timelineWindow));
	const topicDonut = $derived(
		getWindowDonutData(snapshot, timelineWindow, timelineMetric, 'topic')
	);
	const problemDonut = $derived(
		getWindowDonutData(snapshot, timelineWindow, timelineMetric, donutDimension)
	);

	const filteredTaxonomy = $derived.by(() => {
		const list =
			taxTab === 'patterns'
				? snapshot.patterns.filter((p) => p.indexable)
				: snapshot.dataStructures;
		const q = taxSearch.trim().toLowerCase();
		const matched = q ? list.filter((t) => t.name.toLowerCase().includes(q)) : [...list];
		if (taxSort === 'least') {
			matched.sort((a, b) => a.pct - b.pct || b.total - a.total);
		} else if (taxSort === 'most') {
			matched.sort((a, b) => b.pct - a.pct || b.done - a.done);
		} else if (taxSort === 'count') {
			matched.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
		} else {
			matched.sort((a, b) => b.avgStars - a.avgStars || b.total - a.total);
		}
		return matched;
	});

	const filteredRecommended = $derived.by(() => {
		const items =
			focusTrack === 'all'
				? snapshot.recommendedNext
				: snapshot.recommendedNext.filter((r) => r.trackGroup === focusTrack);
		return items.slice(0, 14);
	});

	const filteredNotes = $derived.by(() => {
		if (noteTagFilter === 'all') return snapshot.notes.recent.slice(0, 14);
		if (noteTagFilter === 'module') {
			return snapshot.notes.recent.filter((n) => n.scope === 'module').slice(0, 14);
		}
		return snapshot.notes.recent
			.filter((n) => n.tags.some((t) => t.toLowerCase() === noteTagFilter))
			.slice(0, 14);
	});

	const packById = new Map<string, StudyPack>(CURATED_PACKS.map((p) => [p.id, p]));

	const dsaListComparison = $derived.by(() => {
		const map = new Map(snapshot.byCategory.map((c) => [c.category, c]));
		return [
			{ id: 'blind75', label: 'Blind 75', row: map.get('blind75')! },
			{ id: 'neetcode150', label: 'NeetCode 150', row: map.get('neetcode150')! },
			{ id: 'dsa', label: 'MeetAPro FG 300', row: map.get('dsa')! }
		].filter((x) => Boolean(x.row));
	});

	onMount(() => {
		dashboardGoalsStore.init();
		draftExercises = dashboardGoalsStore.goals.dailyExercises;
		draftReviews = dashboardGoalsStore.goals.dailyReviews;
		draftTargetDate = dashboardGoalsStore.goals.targetDate;
		try {
			const tab = new URLSearchParams(window.location.search).get('tab');
			if (tab === 'notes' || tab === 'weak' || tab === 'next') {
				focusTab = tab;
			}
		} catch {
			// Ignore URL parsing issues
		}

		if (hmScrollEl) hmScrollEl.scrollLeft = hmScrollEl.scrollWidth;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && hmTooltip.visible) hmTooltip.visible = false;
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

	function openGoalsEditor() {
		draftExercises = dashboardGoalsStore.goals.dailyExercises;
		draftReviews = dashboardGoalsStore.goals.dailyReviews;
		draftTargetDate = dashboardGoalsStore.goals.targetDate;
		goalsOpen = !goalsOpen;
	}

	function saveGoals(e: Event) {
		e.preventDefault();
		dashboardGoalsStore.updateGoals({
			dailyExercises: draftExercises,
			dailyReviews: draftReviews,
			targetDate: draftTargetDate
		});
		goalsOpen = false;
		roadmapStore.showToast('Study goals updated');
		trackEvent('dashboard_goals_saved', {
			daily_exercises: draftExercises,
			daily_reviews: draftReviews,
			has_target_date: Boolean(draftTargetDate)
		});
	}

	async function handleHeatmapTarget(target: EventTarget | null) {
		const cell = (target as Element | null)?.closest<HTMLElement>('.cr-hm-cell[data-date]');
		const date = cell?.dataset.date;
		if (!cell || !date) return;
		const cellData = snapshot.heatmap53w.cells.find((c) => !c.empty && c.date === date);
		if (!cellData) return;
		trackEvent('heatmap_cell_inspected', {
			surface: 'dashboard',
			date,
			solves: cellData.solves ?? 0,
			reviews: cellData.reviews ?? 0
		});
		const initial = computeHeatmapTooltipCoords(cell.getBoundingClientRect());
		hmTooltip = {
			visible: true,
			dateStr: date,
			solves: cellData.solves ?? 0,
			reviews: cellData.reviews ?? 0,
			solvedKeys: cellData.solvedKeys ?? [],
			x: initial.x,
			y: initial.y
		};
		await tick();
		if (!hmTooltip.visible || hmTooltip.dateStr !== date || !hmTooltipEl || !cell.isConnected) {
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

	async function enrollPackSlice(packId: string, limit?: number) {
		const pack = packById.get(packId);
		if (!pack) return;
		const { added, total } = await studyStore.enrollPack(pack.candidates, limit);
		trackEvent('srs_pack_enrolled', {
			pack_id: pack.id,
			pack_title: pack.title,
			requested_limit: limit ?? total,
			added_count: added,
			pack_total: total,
			source: 'dashboard'
		});
		if (added > 0) {
			roadmapStore.showToast(`Added ${added} card${added === 1 ? '' : 's'} from ${pack.title}`);
		} else {
			roadmapStore.showToast(`All cards in ${pack.title} are already enrolled`);
		}
	}

	function formatRelativeDate(ts: number): string {
		const diffDays = Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000));
		if (diffDays <= 0) return 'Today';
		if (diffDays === 1) return 'Yesterday';
		if (diffDays < 30) return `${diffDays}d ago`;
		return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}

	const diffClass = (d: string) =>
		d === 'Easy' ? 'cr-diff--easy' : d === 'Medium' ? 'cr-diff--medium' : d === 'Hard' ? 'cr-diff--hard' : '';
</script>

<SeoHead
	title="Progress Dashboard | Prepin"
	description="Comprehensive interview prep progress dashboard tracking frontend, DSA patterns, backend, AI, FSRS spaced repetition retention, timeline charts, and notes."
	path="/dashboard"
	noindex={true}
/>

<AppShell
	activePath="/dashboard"
	onRestored={() => dashboardGoalsStore.reload()}
	onScroll={() => {
		if (hmTooltip.visible) hmTooltip.visible = false;
	}}
>
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Progress Dashboard</span>
		</nav>
	{/snippet}

	{#snippet children({ openReviewDialog, openNotesDrawer, openSettingsModal })}
		<div class="cr-dash">
			<!-- 1. HERO & GOALS -->
			<section class="cr-dash-section" aria-labelledby="cr-title">
				<header class="glass-surface wb-header-bar">
					<div class="wb-header-left">
						<div class="wb-header-title-wrap">
							<div class="wb-header-title-row">
								<span class="wb-status-dot" aria-hidden="true"></span>
								<h1 class="wb-header-title" id="cr-title" tabindex="-1">Progress Dashboard</h1>
								<SectionInfoTip
									text={`Unified command center across ${snapshot.overall.total} unique questions, DSA patterns, Concept Queue, FSRS spaced repetition, and personal notes.`}
									label="About Progress Dashboard"
								/>
							</div>
						</div>
					</div>
					<div class="cr-dash-actions">
						<button
							type="button"
							class="cr-btn cr-btn--primary cr-btn--sm"
							onclick={() => openReviewDialog('review')}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-cards" /></svg>
							Daily Review ({snapshot.srs.dueNow} due)
						</button>
						<button
							type="button"
							class="cr-btn cr-btn--sm"
							aria-expanded={goalsOpen}
							onclick={openGoalsEditor}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-target" /></svg>
							{goalsOpen ? 'Close Goals' : 'Edit Goals'}
						</button>
						<a
							href={POMODORO_DASHBOARD_URL}
							target="_blank"
							rel="noopener noreferrer"
							class="cr-btn cr-btn--sm"
							title="Open Pomodoro.in for deep focus analytics, peak hours, and coach insights"
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-timer" /></svg>
							{#if snapshot.overall.focusMs > 0}
								Study Time ({formatFocusDuration(snapshot.overall.focusMs)}) ↗
							{:else if focusStore.totalFocusMs > 0}
								Focus ({formatFocusDuration(focusStore.totalFocusMs)}) ↗
							{:else}
								Pomodoro.in Analytics ↗
							{/if}
						</a>
						<button
							type="button"
							class="wb-appearance-btn"
							onclick={openSettingsModal}
							title="Open Appearance & Settings"
						>
							<svg class="cr-ico cr-ico--sm wb-settings-ico" aria-hidden="true"
								><use href="#cr-i-settings" /></svg
							>
							<span>Appearance</span>
						</button>
					</div>
				</header>

				{#if goalsOpen}
					<form class="cr-goals-panel cr-glass" onsubmit={saveGoals}>
						<div class="cr-goals-grid">
							<label class="cr-goal-field">
								Daily exercises goal
								<input type="number" min="1" max="50" bind:value={draftExercises} required />
							</label>
							<label class="cr-goal-field">
								Daily FSRS reviews goal
								<input type="number" min="1" max="200" bind:value={draftReviews} required />
							</label>
							<label class="cr-goal-field">
								Target interview date (optional)
								<input type="date" bind:value={draftTargetDate} />
							</label>
							<div class="cr-dash-actions">
								<button type="submit" class="cr-btn cr-btn--primary cr-btn--sm">Save Goals</button>
								<button
									type="button"
									class="cr-btn cr-btn--sm"
									onclick={() => {
										dashboardGoalsStore.resetGoals();
										draftExercises = dashboardGoalsStore.goals.dailyExercises;
										draftReviews = dashboardGoalsStore.goals.dailyReviews;
										draftTargetDate = '';
										goalsOpen = false;
										trackEvent('dashboard_goals_reset');
									}}
								>
									Reset
								</button>
							</div>
						</div>
					</form>
				{/if}

				<div class="cr-kpi-grid" aria-label="Key progress metrics">
					<div class="cr-kpi-card cr-glass">
						<ProgressRing
							value={snapshot.overall.done}
							max={snapshot.overall.total}
							label="Overall unique exercises completed"
							displayValue={`${snapshot.overall.pct}%`}
							sublabel={`${snapshot.overall.done}/${snapshot.overall.total}`}
						/>
						<div class="cr-kpi-body">
							<span class="cr-kpi-label">Overall Curriculum</span>
							<strong class="cr-kpi-main">{snapshot.overall.done} completed</strong>
							<span class="cr-kpi-note">
								{snapshot.overall.remaining} unique remaining
							</span>
						</div>
					</div>

					<div class="cr-kpi-card cr-glass">
						<ProgressRing
							value={snapshot.essential.done}
							max={snapshot.essential.total}
							label="Essential P0 and 4 to 5 star readiness"
							displayValue={`${snapshot.essential.pct}%`}
							sublabel={`${snapshot.essential.done}/${snapshot.essential.total}`}
							tone="good"
						/>
						<div class="cr-kpi-body">
							<span class="cr-kpi-label">Essential Readiness</span>
							<strong class="cr-kpi-main">
								{snapshot.essential.p0Done}/{snapshot.essential.p0Total} P0
							</strong>
							<span class="cr-kpi-note">
								{snapshot.essential.dsaHighFreqDone}/{snapshot.essential.dsaHighFreqTotal} high-freq
								4–5★ DSA
							</span>
						</div>
					</div>

					<div class="cr-kpi-card cr-glass">
						<ProgressRing
							value={snapshot.today.solvedToday + snapshot.today.reviewedToday}
							max={snapshot.today.exercisesGoal + snapshot.today.reviewsGoal}
							label="Today's combined exercise and review goal"
							displayValue={`${snapshot.today.solvedToday + snapshot.today.reviewedToday}`}
							sublabel={`of ${snapshot.today.exercisesGoal + snapshot.today.reviewsGoal}`}
							tone="warn"
						/>
						<div class="cr-kpi-body">
							<span class="cr-kpi-label">Today's Pace</span>
							<strong class="cr-kpi-main">
								{snapshot.today.solvedToday}/{snapshot.today.exercisesGoal} solved · {snapshot.today.reviewedToday}/{snapshot.today.reviewsGoal}
								rev
							</strong>
							<span class="cr-kpi-note">
								{#if snapshot.today.daysRemaining !== null && snapshot.today.neededPerDay !== null}
									{snapshot.today.daysRemaining}d to target · ~{snapshot.today.neededPerDay}/day needed
								{:else}
									Combined streak: {snapshot.streaks.currentCombined}d (best {snapshot.streaks.longestCombined}d)
								{/if}
							</span>
						</div>
					</div>

					<div class="cr-kpi-card cr-glass">
						<ProgressRing
							value={snapshot.srs.retention30dPct}
							max={100}
							label="30 day FSRS recall pass rate"
							displayValue={`${snapshot.srs.retention30dPct}%`}
							sublabel="30d pass"
							tone="good"
						/>
						<div class="cr-kpi-body">
							<span class="cr-kpi-label">FSRS Memory Health</span>
							<strong class="cr-kpi-main">
								{snapshot.srs.masteredCount} mastered · {snapshot.srs.dueNow} due
							</strong>
							<span class="cr-kpi-note">
								{snapshot.srs.total} enrolled · {snapshot.srs.avgRetrievabilityPct}% avg recall
							</span>
						</div>
					</div>
				</div>
			</section>

			<!-- 2. TIMELINE, VELOCITY & TOPIC DONUTS -->
			<section class="cr-dash-section" aria-labelledby="dash-timeline-heading">
				<div class="cr-dash-section-head">
					<div>
						<h2 id="dash-timeline-heading">Timeline &amp; Coverage Breakdown</h2>
						<p>
							Explore mastery trajectory, daily/weekly velocity, and exact topic &amp; problem mix
							covered in any timeline window.
						</p>
					</div>
				</div>

				<div class="cr-timeline-toolbar cr-glass">
					<div class="cr-segment cr-timeline-windows" role="group" aria-label="Timeline range">
						{#each TIMELINE_WINDOWS as win (win.id)}
							<button
								type="button"
								aria-pressed={timelineWindow === win.id}
								onclick={() => {
									timelineWindow = win.id;
									trackEvent('dashboard_chart_controls_changed', {
										control: 'timeline_window',
										value: win.id
									});
								}}
							>
								{win.label}
							</button>
						{/each}
					</div>

					<div class="cr-timeline-meta">
						<span class="cr-range-pill">{timelineSeries.rangeNote}</span>
						<div class="cr-segment cr-segment--compact" role="group" aria-label="Timeline metric">
							{#each [
								['combined', 'Combined'],
								['solves', 'Solved'],
								['reviews', 'Reviews']
							] as [id, lbl]}
								<button
									type="button"
									aria-pressed={timelineMetric === id}
									onclick={() => {
										timelineMetric = id as TimelineMetric;
										trackEvent('dashboard_chart_controls_changed', {
											control: 'timeline_metric',
											value: id
										});
									}}
								>
									{lbl}
								</button>
							{/each}
						</div>
					</div>
				</div>

				<div class="cr-dash-grid-2">
					<TimelineChart
						mode="trajectory"
						points={timelineSeries.points}
						overallTotal={snapshot.overall.total}
						title={`Cumulative Mastery (${timelineSeries.windowLabel})`}
						subtitle={`${snapshot.overall.done} total solved · ${timelineSeries.totalSolves} newly solved in window`}
					/>

					<TimelineChart
						mode="velocity"
						points={timelineSeries.points}
						metric={timelineMetric}
						dailyGoal={
							timelineSeries.bucketKind === 'day'
								? timelineMetric === 'solves'
									? snapshot.today.exercisesGoal
									: timelineMetric === 'reviews'
										? snapshot.today.reviewsGoal
										: snapshot.today.exercisesGoal + snapshot.today.reviewsGoal
								: null
						}
						showPassRate={showPassRateLine}
						title={`Study Velocity (${timelineSeries.windowLabel})`}
						subtitle={`${timelineSeries.totalSolves} solves · ${timelineSeries.totalReviews} reviews${timelineSeries.avgPassRatePct !== null ? ` · ${timelineSeries.avgPassRatePct}% pass` : ''}`}
					/>
				</div>

				<div class="cr-dash-grid-2">
					<DonutChart
						title={`Topics Covered (${topicDonut.windowLabel})`}
						subtitle="Deduplicated canonical topics across solves and reviews"
						slices={topicDonut.slices}
						total={topicDonut.total}
						totalLabel={topicDonut.totalLabel}
						emptyText={`No topic activity recorded in ${topicDonut.windowLabel.toLowerCase()}.`}
					/>

					<DonutChart
						title={`Problems Covered (${problemDonut.windowLabel})`}
						subtitle="Slice by problem format, difficulty, or DSA pattern"
						slices={problemDonut.slices}
						total={problemDonut.total}
						totalLabel={problemDonut.totalLabel}
						emptyText={`No ${donutDimension} activity recorded in ${problemDonut.windowLabel.toLowerCase()}.`}
					>
						{#snippet headerAction()}
							<div class="cr-segment cr-segment--compact" role="group" aria-label="Problem donut dimension">
								{#each [
									['format', 'Format'],
									['difficulty', 'Difficulty'],
									['pattern', 'Pattern']
								] as [id, lbl]}
									<button
										type="button"
										aria-pressed={donutDimension === id}
										onclick={() => {
											donutDimension = id as DonutDimension;
											trackEvent('dashboard_chart_controls_changed', {
												control: 'donut_dimension',
												value: id
											});
										}}
									>
										{lbl}
									</button>
								{/each}
							</div>
						{/snippet}
					</DonutChart>
				</div>

				<!-- 53-Week Combined Heatmap -->
				<section class="cr-heatmap-card cr-glass" aria-label="53-week study activity heatmap">
					<div class="cr-hm-head">
						<div class="cr-hm-summary">
							<span>
								<strong>
									{heatmapMode === 'solves'
										? snapshot.heatmap53w.totalYearSolves
										: heatmapMode === 'reviews'
											? snapshot.heatmap53w.totalYearReviews
											: snapshot.heatmap53w.totalYearCombined}
								</strong>
								{heatmapMode === 'solves'
									? 'problems solved in last year'
									: heatmapMode === 'reviews'
										? 'FSRS reviews in last year'
										: 'study actions in last year'}
							</span>
							<span>
								Streak: <strong>{snapshot.streaks.currentCombined}d</strong> (best {snapshot.streaks.longestCombined}d)
							</span>
							<span>Active days (30d): <strong>{snapshot.streaks.activeDays30d}</strong></span>
							{#if snapshot.streaks.velocityDeltaPct !== null}
								<span
									class="cr-hm-delta"
									class:is-down={snapshot.streaks.velocityDeltaPct < 0}
								>
									{snapshot.streaks.velocityDeltaPct >= 0 ? '+' : ''}{snapshot.streaks.velocityDeltaPct}%
									vs prior 7d
								</span>
							{/if}
						</div>

						<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
							<div class="cr-segment cr-segment--compact" role="group" aria-label="Heatmap mode">
								{#each [
									['combined', 'Combined'],
									['solves', 'Solves'],
									['reviews', 'Reviews']
								] as [id, lbl]}
									<button
										type="button"
										aria-pressed={heatmapMode === id}
										onclick={() => {
											heatmapMode = id as TimelineMetric;
											trackEvent('dashboard_chart_controls_changed', {
												control: 'heatmap_mode',
												value: id
											});
										}}
									>
										{lbl}
									</button>
								{/each}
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
							<div class="cr-hm-wrap" style="--hm-cols:{snapshot.heatmap53w.weeks}">
								<div class="cr-hm-months" aria-hidden="true">
									{#each snapshot.heatmap53w.monthLabels as m}
										<span class="cr-hm-month">{m}</span>
									{/each}
								</div>
								<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
								<!-- svelte-ignore a11y_interactive_supports_focus -->
								<!-- svelte-ignore a11y_click_events_have_key_events -->
								<div
									class="cr-hm-grid"
									role="grid"
									aria-label="53-week combined study activity"
									onpointerover={(e) => {
										if (e.pointerType === 'mouse') handleHeatmapTarget(e.target);
									}}
									onfocusin={(e) => handleHeatmapTarget(e.target)}
									onclick={(e) => handleHeatmapTarget(e.target)}
									onmouseleave={() => (hmTooltip.visible = false)}
								>
									{#each snapshot.heatmap53w.cells as cell}
										{#if cell.empty}
											<span class="cr-hm-cell" data-empty="true" aria-hidden="true"></span>
										{:else}
											{@const lvl =
												heatmapMode === 'solves'
													? cell.solveLevel
													: heatmapMode === 'reviews'
														? cell.reviewLevel
														: cell.combinedLevel}
											<button
												type="button"
												class="cr-hm-cell"
												data-date={cell.date}
												data-level={lvl}
												aria-label={`${formatFullDate(cell.date!)}: ${cell.solves} solved, ${cell.reviews} reviews`}
											></button>
										{/if}
									{/each}
								</div>
							</div>
						</div>
					</div>
				</section>
			</section>

			<!-- 3. TRACK & CATEGORY PROGRESS MATRIX -->
			<section class="cr-dash-section" aria-labelledby="dash-tracks-heading">
				<div class="cr-dash-section-head">
					<div>
						<h2 id="dash-tracks-heading">Tracks &amp; Category Mastery</h2>
						<p>Deduplicated completion across tracks plus per-category difficulty, SRS, and notes.</p>
					</div>
					<a class="cr-btn cr-btn--sm" href="/questions">Browse All {snapshot.overall.total} Questions →</a>
				</div>

				<div class="cr-dash-grid-4">
					{#each snapshot.tracks as tr (tr.id)}
						<a class="cr-track-card cr-glass" href={tr.path}>
							<div class="cr-track-top">
								<div>
									<h3>{tr.label}</h3>
									<div class="cr-track-sub">{tr.subtitle}</div>
								</div>
								<span class="cr-tag cr-tag--p0">{tr.pct}%</span>
							</div>
							<div class="cr-track-nums">
								<span><strong>{tr.done}</strong> / {tr.total}</span>
								<span>Essential {tr.essentialDone}/{tr.essentialTotal}</span>
							</div>
							<progress
								class="cr-bar-progress"
								class:is-good={tr.pct >= 75}
								value={tr.done}
								max={Math.max(1, tr.total)}
								aria-label={`${tr.label} completion: ${tr.done} of ${tr.total}`}
							></progress>
							<div class="cr-track-meta">
								<span>Time: {formatFocusDuration(tr.focusMs)}</span>
								<span>·</span>
								<span>SRS: {tr.srsEnrolled} ({tr.srsMastered} mastered)</span>
								<span>·</span>
								<span>Notes: {tr.notesCount}</span>
							</div>
						</a>
					{/each}
				</div>

				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div
					tabindex="0"
					role="region"
					aria-labelledby="dash-cat-caption"
					class="cr-dash-table-wrap cr-glass"
				>
					<table class="cr-dash-table">
						<caption id="dash-cat-caption" class="os-sr-only">
							Completion, essential remaining, difficulty split, FSRS status, and notes by category
						</caption>
						<thead>
							<tr>
								<th>Category</th>
								<th>Progress</th>
								<th>Time Spent</th>
								<th>Essential</th>
								<th>Difficulty Split</th>
								<th>FSRS Deck</th>
								<th>Notes</th>
								<th></th>
							</tr>
						</thead>
						<tbody>
							{#each snapshot.byCategory as row (row.category)}
								<tr>
									<th>
										<a href={row.path}>{row.navLabel}</a>
									</th>
									<td data-label="Progress">
										<div class="cr-table-prog">
											<div class="cr-table-prog-head">
												<strong>{row.done}/{row.total}</strong>
												<span>{row.pct}%</span>
											</div>
											<progress
												class="cr-bar-progress"
												class:is-good={row.pct >= 80}
												value={row.done}
												max={Math.max(1, row.total)}
												aria-label={`${row.navLabel} progress`}
											></progress>
										</div>
									</td>
									<td data-label="Time Spent" class="cr-num-cell">
										{row.focusMs > 0 ? formatFocusDuration(row.focusMs) : '—'}
									</td>
									<td data-label="Essential" class="cr-num-cell">
										{row.essentialDone}/{row.essentialTotal} <small>{row.essentialLabel}</small>
									</td>
									<td data-label="Difficulty">
										<div class="cr-diff-mini">
											<span class="cr-tag cr-tag--xs cr-diff--easy">E {row.easyDone}/{row.easyTotal}</span>
											<span class="cr-tag cr-tag--xs cr-diff--medium">M {row.mediumDone}/{row.mediumTotal}</span>
											<span class="cr-tag cr-tag--xs cr-diff--hard">H {row.hardDone}/{row.hardTotal}</span>
										</div>
									</td>
									<td data-label="FSRS Deck" class="cr-num-cell">
										{row.srsEnrolled} enrolled · {row.srsDue} due · {row.srsMastered} mastered
									</td>
									<td data-label="Notes" class="cr-num-cell">{row.notesCount}</td>
									<td data-label="Action">
										<a class="cr-note-btn cr-detail-link" href={row.path}>Open →</a>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>

				<div class="cr-dash-grid-3">
					<article class="cr-dash-card cr-glass">
						<h3 class="cr-chart-title">Priority Tiers (Non-DSA)</h3>
						<p class="cr-chart-sub">80/20 focus on P0 essentials first</p>
						<div class="cr-breakdown-list">
							{#each snapshot.byPriority as item (item.id)}
								<div class="cr-breakdown-item">
									<div class="cr-breakdown-row">
										<strong>{item.label}</strong>
										<span>{item.done}/{item.total} ({item.pct}%)</span>
									</div>
									<progress
										class="cr-bar-progress"
										class:is-good={item.id === 'P0'}
										value={item.done}
										max={Math.max(1, item.total)}
										aria-label={item.label}
									></progress>
								</div>
							{/each}
						</div>
					</article>

					<article class="cr-dash-card cr-glass">
						<h3 class="cr-chart-title">Difficulty Mix (All Unique)</h3>
						<p class="cr-chart-sub">Across all {snapshot.overall.total} questions</p>
						<div class="cr-breakdown-list">
							{#each snapshot.byDifficulty as item (item.id)}
								<div class="cr-breakdown-item">
									<div class="cr-breakdown-row">
										<strong>{item.label}</strong>
										<span>{item.done}/{item.total} ({item.pct}%)</span>
									</div>
									<progress
										class="cr-bar-progress"
										value={item.done}
										max={Math.max(1, item.total)}
										aria-label={`${item.label} difficulty`}
									></progress>
								</div>
							{/each}
						</div>
					</article>

					<article class="cr-dash-card cr-glass">
						<h3 class="cr-chart-title">Practice Formats &amp; Queue</h3>
						<p class="cr-chart-sub">
							Concept Queue: {snapshot.conceptQueue.submitted}/{snapshot.conceptQueue.total} answered ·
							{snapshot.conceptQueue.drafted} drafts
						</p>
						<div class="cr-breakdown-list">
							{#each snapshot.byFormat as item (item.id)}
								<div class="cr-breakdown-item">
									<div class="cr-breakdown-row">
										<strong>{item.label}</strong>
										<span>{item.done}/{item.total} ({item.pct}%)</span>
									</div>
									<progress
										class="cr-bar-progress"
										value={item.done}
										max={Math.max(1, item.total)}
										aria-label={item.label}
									></progress>
								</div>
							{/each}
						</div>
					</article>
				</div>
			</section>

			<!-- 4. DSA DEEP-DIVE MATRIX -->
			<section class="cr-dash-section" aria-labelledby="dash-dsa-heading">
				<div class="cr-dash-section-head">
					<div>
						<h2 id="dash-dsa-heading">DSA Mastery: Lists, Patterns &amp; Data Structures</h2>
						<p>
							Unique DSA progress ({snapshot.uniqueDsa.done}/{snapshot.uniqueDsa.total}) synced
							automatically across Blind 75, NeetCode 150, and FG 300.
						</p>
					</div>
				</div>

				<div class="cr-dash-grid-2">
					<article class="cr-dash-card cr-glass">
						<h3 class="cr-chart-title">Universal DSA Lists</h3>
						<p class="cr-chart-sub">Shared LeetCode keys sync completion automatically</p>
						<div class="cr-breakdown-list">
							{#each dsaListComparison as entry (entry.id)}
								<div class="cr-breakdown-item">
									<div class="cr-breakdown-row">
										<a href={entry.row.path}><strong>{entry.label}</strong></a>
										<span>{entry.row.done}/{entry.row.total} ({entry.row.pct}%)</span>
									</div>
									<progress
										class="cr-bar-progress"
										class:is-good={entry.row.pct >= 75}
										value={entry.row.done}
										max={Math.max(1, entry.row.total)}
										aria-label={entry.label}
									></progress>
								</div>
							{/each}
							<div class="cr-breakdown-item">
								<div class="cr-breakdown-row">
									<strong>Unique DSA Total</strong>
									<span>{snapshot.uniqueDsa.done}/{snapshot.uniqueDsa.total} ({snapshot.uniqueDsa.pct}%)</span>
								</div>
								<progress
									class="cr-bar-progress is-good"
									value={snapshot.uniqueDsa.done}
									max={Math.max(1, snapshot.uniqueDsa.total)}
									aria-label="Unique DSA total"
								></progress>
							</div>
						</div>
					</article>

					<article class="cr-dash-card cr-glass">
						<h3 class="cr-chart-title">Company Frequency Tiers</h3>
						<p class="cr-chart-sub">Prioritize 4–5★ problems for maximum interview ROI</p>
						<div class="cr-breakdown-list">
							{#each snapshot.uniqueDsa.stars as tier (tier.stars)}
								<div class="cr-breakdown-item">
									<div class="cr-breakdown-row">
										<strong>{tier.label}</strong>
										<span>{tier.done}/{tier.total} ({tier.pct}%)</span>
									</div>
									<progress
										class="cr-bar-progress"
										class:is-good={tier.stars >= 4}
										value={tier.done}
										max={Math.max(1, tier.total)}
										aria-label={`${tier.stars} star problems`}
									></progress>
								</div>
							{/each}
						</div>
					</article>
				</div>

				<div class="cr-tax-controls">
					<div class="cr-segment" role="group" aria-label="DSA taxonomy view">
						<button
							type="button"
							aria-pressed={taxTab === 'patterns'}
							onclick={() => {
								taxTab = 'patterns';
								trackEvent('dashboard_section_tab_changed', {
									section: 'taxonomy',
									tab: 'patterns'
								});
							}}
						>
							Algorithm Patterns ({snapshot.patterns.filter((p) => p.indexable).length})
						</button>
						<button
							type="button"
							aria-pressed={taxTab === 'data-structures'}
							onclick={() => {
								taxTab = 'data-structures';
								trackEvent('dashboard_section_tab_changed', {
									section: 'taxonomy',
									tab: 'data-structures'
								});
							}}
						>
							Data Structures ({snapshot.dataStructures.length})
						</button>
					</div>

					<label class="cr-search">
						<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-search" /></svg>
						<input
							type="search"
							bind:value={taxSearch}
							placeholder={`Filter ${taxTab === 'patterns' ? 'patterns' : 'data structures'}…`}
							aria-label="Filter DSA taxonomy"
						/>
					</label>

					<select class="cr-select" bind:value={taxSort} aria-label="Sort taxonomy">
						<option value="least">Least complete first</option>
						<option value="most">Most complete first</option>
						<option value="count">Most problems</option>
						<option value="stars">Highest avg frequency ★</option>
					</select>
				</div>

				<div class="cr-tax-grid">
					{#each filteredTaxonomy as tax (tax.slug)}
						<a class="cr-tax-card cr-glass" href={tax.path}>
							<div class="cr-tax-top">
								<strong>{tax.name}</strong>
								<span>
									{#if tax.focusMs > 0}
										⏱ {formatFocusDuration(tax.focusMs)} ·
									{/if}
									{tax.done}/{tax.total} ({tax.pct}%)
								</span>
							</div>
							<progress
								class="cr-bar-progress"
								class:is-good={tax.pct >= 80}
								value={tax.done}
								max={Math.max(1, tax.total)}
								aria-label={`${tax.name} completion`}
							></progress>
							<div class="cr-tax-foot">
								<span class="cr-diff-mini">
									<span class="cr-tag cr-tag--xs cr-diff--easy">E {tax.easyDone}/{tax.easyTotal}</span>
									<span class="cr-tag cr-tag--xs cr-diff--medium">M {tax.mediumDone}/{tax.mediumTotal}</span>
									<span class="cr-tag cr-tag--xs cr-diff--hard">H {tax.hardDone}/{tax.hardTotal}</span>
								</span>
								<StarRating rating={tax.avgStars} />
							</div>
						</a>
					{/each}
				</div>
			</section>

			<!-- 5. FSRS SPACED REPETITION & PACKS -->
			<section class="cr-dash-section" aria-labelledby="dash-srs-heading">
				<div class="cr-dash-section-head">
					<div>
						<h2 id="dash-srs-heading">FSRS Spaced Repetition &amp; Topic Packs</h2>
						<p>
							Deck coverage: {snapshot.srs.coveragePct}% of curriculum enrolled · {snapshot.srs.leechCount}
							weak-spot leeches (3+ lapses).
						</p>
					</div>
					<button
						type="button"
						class="cr-btn cr-btn--sm"
						onclick={() => openReviewDialog('deck')}
					>
						Open Deck Manager
					</button>
				</div>

				<ForecastAndDistributionCharts
					forecast30d={snapshot.srs.forecast30d}
					stabilityBuckets={snapshot.srs.stabilityBuckets}
					stateDistribution={snapshot.srs.stateDistribution}
					ratingDistribution30d={snapshot.srs.ratingDistribution30d}
					dailyReviewsGoal={snapshot.today.reviewsGoal}
					nextDueText={snapshot.srs.nextDueText}
					totalCards={snapshot.srs.total}
				/>

				<div class="cr-pack-dash-grid">
					{#each snapshot.srs.packCoverage as pack (pack.id)}
						{@const remaining = pack.total - pack.enrolled}
						<article class="cr-pack-dash-card cr-glass">
							<div class="cr-pack-dash-top">
								<strong>{pack.title}</strong>
								<span>{pack.enrolled}/{pack.total}</span>
							</div>
							<p class="cr-pack-dash-sub">{pack.subtitle}</p>
							<progress
								class="cr-bar-progress"
								class:is-good={pack.pct === 100}
								value={pack.enrolled}
								max={Math.max(1, pack.total)}
								aria-label={`${pack.title} enrollment`}
							></progress>
							<div class="cr-pack-dash-foot">
								<span class="cr-track-sub">
									{pack.due} due · {pack.mastered} mastered
								</span>
								<div class="cr-dash-actions">
									{#if remaining > 10}
										<button
											type="button"
											class="cr-note-btn"
											onclick={() => enrollPackSlice(pack.id, 10)}
										>
											+ Add 10
										</button>
									{/if}
									{#if remaining > 0}
										<button
											type="button"
											class="cr-note-btn cr-note-btn--filled"
											onclick={() => enrollPackSlice(pack.id)}
										>
											+ Add all ({remaining})
										</button>
									{:else}
										<span class="cr-tag cr-tag--p0">✓ Enrolled</span>
									{/if}
								</div>
							</div>
						</article>
					{/each}
				</div>
			</section>

			<!-- 6. ACTIONABLE FOCUS QUEUE & NOTES HUB -->
			<section class="cr-dash-section" aria-labelledby="dash-focus-heading">
				<div class="cr-dash-section-head">
					<div>
						<h2 id="dash-focus-heading">Actionable Focus &amp; Notes Hub</h2>
						<p>
							Tackle unfinished P0 / high-frequency items, rescue weak flashcards, or jump back into
							tagged personal notes.
						</p>
					</div>
				</div>

				<article class="cr-dash-card cr-glass">
					<div class="cr-chart-head">
						<div class="cr-segment" role="tablist" aria-label="Focus queue views">
							<button
								type="button"
								role="tab"
								aria-selected={focusTab === 'next'}
								onclick={() => {
									focusTab = 'next';
									trackEvent('dashboard_section_tab_changed', {
										section: 'focus_area',
										tab: 'next'
									});
								}}
							>
								Next Essential ({snapshot.recommendedNext.length})
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={focusTab === 'weak'}
								onclick={() => {
									focusTab = 'weak';
									trackEvent('dashboard_section_tab_changed', {
										section: 'focus_area',
										tab: 'weak'
									});
								}}
							>
								Weak Spots ({snapshot.srs.weakSpots.length})
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={focusTab === 'notes'}
								onclick={() => {
									focusTab = 'notes';
									trackEvent('dashboard_section_tab_changed', {
										section: 'focus_area',
										tab: 'notes'
									});
								}}
							>
								Notes &amp; Tags ({snapshot.notes.total})
							</button>
						</div>

						{#if focusTab === 'next'}
							<div class="cr-segment cr-segment--compact" role="group" aria-label="Filter next items by track">
								{#each [
									['all', 'All'],
									['frontend', 'Frontend'],
									['dsa', 'DSA'],
									['backend', 'Backend'],
									['ai-systems', 'AI & Systems']
								] as [id, lbl]}
									<button
										type="button"
										aria-pressed={focusTrack === id}
										onclick={() => (focusTrack = id as typeof focusTrack)}
									>
										{lbl}
									</button>
								{/each}
							</div>
						{:else if focusTab === 'notes'}
							<div class="cr-segment cr-segment--compact" role="group" aria-label="Filter notes by tag">
								<button
									type="button"
									aria-pressed={noteTagFilter === 'all'}
									onclick={() => (noteTagFilter = 'all')}
								>
									All
								</button>
								<button
									type="button"
									aria-pressed={noteTagFilter === 'module'}
									onclick={() => (noteTagFilter = 'module')}
								>
									Cheat Sheets ({snapshot.notes.moduleNotes})
								</button>
								{#each snapshot.notes.tagCounts.slice(0, 4) as t (t.tag)}
									<button
										type="button"
										aria-pressed={noteTagFilter === t.tag}
										onclick={() => (noteTagFilter = t.tag)}
									>
										#{t.tag} ({t.count})
									</button>
								{/each}
							</div>
						{/if}
					</div>

					{#if focusTab === 'next'}
						{#if filteredRecommended.length === 0}
							<div class="cr-empty-inline">
								All essential P0 &amp; 4–5★ items in this track are completed!
							</div>
						{:else}
							<div class="cr-focus-list">
								{#each filteredRecommended as row (row.pKey)}
									<div class="cr-focus-row">
										<div class="cr-focus-left">
											<label class="cr-checkbox">
												<input
													type="checkbox"
													checked={roadmapStore.isChecked(row.item)}
													aria-label={`Mark ${row.title} completed`}
													onchange={(e) => roadmapStore.setCheck(row.item, e.currentTarget.checked, 'dashboard')}
												/>
												<span class="cr-check-ui">
													<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-check" /></svg>
												</span>
											</label>
											<div class="cr-focus-text">
												<a class="cr-focus-title" href={row.path}>{row.title}</a>
												<div class="cr-focus-meta">
													<span>{row.categoryLabel}</span>
													<span class="cr-tag cr-tag--p0">
														{row.stars ? `${row.stars}★` : row.priority}
													</span>
													<span class={`cr-tag ${diffClass(row.difficulty)}`}>{row.difficulty}</span>
													{#if row.inSrs}
														<span>· In SRS</span>
													{/if}
													{#if row.hasNote}
														<span>· Has note</span>
													{/if}
												</div>
											</div>
										</div>
										<a class="cr-note-btn cr-detail-link" href={row.path}>Practice →</a>
									</div>
								{/each}
							</div>
						{/if}
					{:else if focusTab === 'weak'}
						{#if snapshot.srs.weakSpots.length === 0}
							<div class="cr-empty-inline">
								No weak-spot cards detected right now. Keep reviewing consistently!
							</div>
						{:else}
							<div class="cr-focus-list">
								{#each snapshot.srs.weakSpots as card (card.key)}
									<div class="cr-focus-row">
										<div class="cr-focus-left">
											<div class="cr-focus-text">
												{#if card.path}
													<a class="cr-focus-title" href={card.path}>{card.title}</a>
												{:else}
													<span class="cr-focus-title">{card.title}</span>
												{/if}
												<div class="cr-focus-meta">
													<span>{card.categoryLabel}</span>
													<span>· {card.retrievabilityPct}% recall</span>
													<span>· {card.lapses} lapses</span>
													{#if card.isLeech}
														<span class="cr-tag cr-diff--hard">Leech</span>
													{/if}
													{#if card.isDue}
														<span class="cr-tag cr-tag--p0">Due now</span>
													{/if}
												</div>
											</div>
										</div>
										<button
											type="button"
											class="cr-note-btn cr-note-btn--filled"
											onclick={() => openReviewDialog('review', card.key)}
										>
											Review now
										</button>
									</div>
								{/each}
							</div>
						{/if}
					{:else if filteredNotes.length === 0}
						<div class="cr-empty-inline">
							No notes match this filter yet. Add Markdown notes on any question or module!
						</div>
					{:else}
						<div class="cr-focus-list">
							{#each filteredNotes as note (note.key)}
								<div class="cr-focus-row">
									<div class="cr-focus-left">
										<div class="cr-focus-text">
											<a class="cr-focus-title" href={note.path}>{note.title}</a>
											{#if note.snippet}
												<p class="cr-note-snippet" style="margin:2px 0 0;">{note.snippet}</p>
											{/if}
											<div class="cr-focus-meta">
												<span>{formatRelativeDate(note.updatedAt)}</span>
												{#if note.scope === 'module'}
													<span class="cr-tag">Cheat Sheet</span>
												{/if}
												{#each note.tags as t}
													<span class="cr-tag cr-tag--p0">#{t}</span>
												{/each}
											</div>
										</div>
									</div>
									<div class="cr-dash-actions">
										<button
											type="button"
											class="cr-note-btn cr-note-btn--filled"
											onclick={() =>
												openNotesDrawer({
													noteKey: note.key,
													scope: note.scope,
													page: note.scope === 'module' ? 'interview-questions' : note.key.startsWith('page:') ? 'custom-notes' : 'interview-questions',
													title: note.title,
													href: note.path !== '/' ? note.path : undefined,
													subtitle: note.scope === 'module' ? 'Cheat Sheet' : undefined
												})}
										>
											Edit
										</button>
										{#if note.path !== '/'}
											<a class="cr-note-btn cr-detail-link" href={note.path}>Open →</a>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</article>
			</section>
		</div>
	{/snippet}

	{#snippet overlay()}
		{#if hmTooltip.visible}
			<div
				bind:this={hmTooltipEl}
				class="cr-hm-tooltip"
				role="tooltip"
				style={`left:${hmTooltip.x}px;top:${hmTooltip.y}px;`}
			>
				<div class="cr-hm-tt-head">
					<span>
						{hmTooltip.solves} {hmTooltip.solves === 1 ? 'problem' : 'problems'} · {hmTooltip.reviews}
						{hmTooltip.reviews === 1 ? 'review' : 'reviews'}
					</span>
					<span class="cr-hm-tt-date">{formatFullDate(hmTooltip.dateStr)}</span>
				</div>
				{#if hmTooltip.solvedKeys.length > 0}
					<ul class="cr-hm-tt-list">
						{#each hmTooltip.solvedKeys.slice(0, 6) as k}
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
						{#if hmTooltip.solvedKeys.length > 6}
							<li class="cr-hm-tt-more">+{hmTooltip.solvedKeys.length - 6} more</li>
						{/if}
					</ul>
				{/if}
			</div>
		{/if}
	{/snippet}
</AppShell>
