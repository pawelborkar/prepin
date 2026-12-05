<script lang="ts">
	import { onMount } from 'svelte';
	import type { Chart as ChartInstance } from 'chart.js';
	import {
		Chart,
		ensureChartRegistered,
		prefersReducedMotion,
		readChartTheme
	} from '$lib/analytics/chartSetup';
	import type {
		DistributionSlice,
		ForecastDayDetail,
		ForecastWindow,
		StabilityBucket
	} from '$lib/analytics/dashboard';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';

	interface Props {
		forecast30d: ForecastDayDetail[];
		stabilityBuckets: StabilityBucket[];
		stateDistribution: DistributionSlice[];
		ratingDistribution30d: DistributionSlice[];
		dailyReviewsGoal: number;
		nextDueText: string;
		totalCards: number;
	}

	let {
		forecast30d,
		stabilityBuckets,
		stateDistribution,
		ratingDistribution30d,
		dailyReviewsGoal,
		nextDueText,
		totalCards
	}: Props = $props();

	let forecastWindow = $state<ForecastWindow>('14d');
	let canvasEl: HTMLCanvasElement | undefined = $state();
	let chart: ChartInstance<'bar' | 'line'> | null = null;
	let mounted = $state(false);

	const visibleForecast = $derived(
		forecastWindow === '7d'
			? forecast30d.slice(0, 7)
			: forecastWindow === '14d'
				? forecast30d.slice(0, 14)
				: forecast30d
	);

	const maxStability = $derived(
		Math.max(1, ...stabilityBuckets.map((b) => b.count))
	);

	const totalRatings30d = $derived(
		ratingDistribution30d.reduce((sum, r) => sum + r.count, 0)
	);

	onMount(() => {
		ensureChartRegistered();
		mounted = true;
		return () => {
			chart?.destroy();
			chart = null;
		};
	});

	$effect(() => {
		if (!mounted || !canvasEl) return;
		void visibleForecast;
		void dailyReviewsGoal;
		void roadmapStore.resolvedTheme;

		const theme = readChartTheme(canvasEl, roadmapStore.resolvedTheme);
		const reduced = prefersReducedMotion();

		chart?.destroy();
		chart = new Chart(canvasEl, {
			type: 'bar',
			data: {
				labels: visibleForecast.map((d) =>
					forecastWindow === '30d' ? d.shortLabel : d.label
				),
				datasets: [
					{
						type: 'bar',
						label: 'Review',
						data: visibleForecast.map((d) => d.reviewDue),
						backgroundColor: theme.accent,
						borderRadius: 4,
						maxBarThickness: 22,
						stack: 'due',
						order: 2
					},
					{
						type: 'bar',
						label: 'Learning / New',
						data: visibleForecast.map((d) => d.learningDue),
						backgroundColor: theme.warn,
						borderRadius: 4,
						maxBarThickness: 22,
						stack: 'due',
						order: 2
					},
					...(dailyReviewsGoal > 0
						? [
								{
									type: 'line' as const,
									label: 'Daily review goal',
									data: visibleForecast.map(() => dailyReviewsGoal),
									borderColor: theme.good,
									borderDash: [4, 4],
									borderWidth: 1.4,
									pointRadius: 0,
									pointHoverRadius: 0,
									fill: false,
									order: 1
								}
							]
						: [])
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: reduced ? false : { duration: 220 },
				interaction: { mode: 'index', intersect: false },
				plugins: {
					legend: { display: false },
					tooltip: {
						backgroundColor: theme.tooltipBg,
						titleColor: theme.tooltipText,
						bodyColor: theme.tooltipText,
						borderColor: theme.tooltipBorder,
						borderWidth: 1,
						padding: 9,
						cornerRadius: 9,
						callbacks: {
							title: (items) => {
								const idx = items[0]?.dataIndex ?? 0;
								const d = visibleForecast[idx];
								return d ? `${d.label} (${d.dateKey})` : '';
							}
						}
					}
				},
				scales: {
					x: {
						stacked: true,
						grid: { display: false },
						border: { display: false },
						ticks: {
							color: theme.secondary,
							maxRotation: 0,
							autoSkip: true,
							maxTicksLimit: forecastWindow === '30d' ? 8 : 14,
							font: { size: 10.5 }
						}
					},
					y: {
						stacked: true,
						min: 0,
						suggestedMax: Math.max(4, dailyReviewsGoal),
						grid: { color: theme.border },
						border: { display: false },
						ticks: {
							color: theme.secondary,
							precision: 0,
							maxTicksLimit: 5,
							font: { size: 11 }
						}
					}
				}
			}
		});
	});
</script>

<div class="cr-dash-grid-2">
	<!-- Future Forecast Chart -->
	<article class="cr-dash-card cr-glass">
		<header class="cr-chart-head">
			<div>
				<h3 class="cr-chart-title">FSRS Review Load Forecast</h3>
				<p class="cr-chart-sub">
					Next scheduled: <strong>{nextDueText}</strong>
				</p>
			</div>
			<div class="cr-segment cr-segment--compact" role="group" aria-label="Forecast horizon">
				{#each [['7d', '7D'], ['14d', '14D'], ['30d', '30D']] as [id, lbl]}
					<button
						type="button"
						aria-pressed={forecastWindow === id}
						onclick={() => (forecastWindow = id as ForecastWindow)}
					>
						{lbl}
					</button>
				{/each}
			</div>
		</header>

		<div class="cr-canvas-wrap cr-canvas-wrap--sm">
			<canvas bind:this={canvasEl} aria-label="Upcoming FSRS due cards per day"></canvas>
		</div>

		<div class="cr-chart-legend cr-chart-legend--foot" aria-hidden="true">
			<span class="cr-legend-item"><i class="cr-dot is-warn"></i> Learning / New</span>
			<span class="cr-legend-item"><i class="cr-dot is-accent"></i> Review</span>
			{#if dailyReviewsGoal > 0}
				<span class="cr-legend-item"><i class="cr-dot is-dashed"></i> Daily goal ({dailyReviewsGoal})</span>
			{/if}
		</div>
	</article>

	<!-- Memory Stability & Rating Distribution -->
	<article class="cr-dash-card cr-glass">
		<header class="cr-chart-head">
			<div>
				<h3 class="cr-chart-title">Memory Stability &amp; Recall Ratings</h3>
				<p class="cr-chart-sub">
					Interval maturity across {totalCards} enrolled cards · {totalRatings30d} reviews in last 30d
				</p>
			</div>
		</header>

		<div class="cr-stab-bars" role="list" aria-label="FSRS card stability distribution">
			{#each stabilityBuckets as bucket (bucket.id)}
				{@const wPct = bucket.count > 0 ? Math.max(4, Math.round((bucket.count / maxStability) * 100)) : 0}
				<div class="cr-stab-row" role="listitem">
					<span class="cr-stab-lbl">{bucket.label}</span>
					<div class="cr-stab-track">
						<div class="cr-stab-fill" style={`width:${wPct}%;`}></div>
					</div>
					<span class="cr-stab-val">{bucket.count}</span>
				</div>
			{/each}
		</div>

		<div class="cr-stacked-section">
			<div class="cr-stacked-head">
				<span>Deck State Mix</span>
				<span>{totalCards} cards</span>
			</div>
			<div class="cr-stacked-bar" aria-label="Deck state proportions">
				{#if totalCards === 0}
					<span class="cr-stacked-empty" style="width:100%"></span>
				{:else}
					{#each stateDistribution.filter((s) => s.count > 0) as s (s.id)}
						<span
							style={`width:${Math.max(3, s.pct)}%;background:${s.color};`}
							title={`${s.label}: ${s.count} (${s.pct}%)`}
						></span>
					{/each}
				{/if}
			</div>
			<div class="cr-stacked-legend">
				{#each stateDistribution as s (s.id)}
					<span class="cr-legend-item">
						<i class="cr-dot" style={`background:${s.color};`}></i>
						{s.label}: <strong>{s.count}</strong>
					</span>
				{/each}
			</div>
		</div>

		<div class="cr-stacked-section">
			<div class="cr-stacked-head">
				<span>30-Day Recall Grades</span>
				<span>{totalRatings30d} reviews</span>
			</div>
			<div class="cr-stacked-bar" aria-label="30-day review rating proportions">
				{#if totalRatings30d === 0}
					<span class="cr-stacked-empty" style="width:100%"></span>
				{:else}
					{#each ratingDistribution30d.filter((r) => r.count > 0) as r (r.id)}
						<span
							style={`width:${Math.max(3, r.pct)}%;background:${r.color};`}
							title={`${r.label}: ${r.count} (${r.pct}%)`}
						></span>
					{/each}
				{/if}
			</div>
			<div class="cr-stacked-legend">
				{#each ratingDistribution30d as r (r.id)}
					<span class="cr-legend-item">
						<i class="cr-dot" style={`background:${r.color};`}></i>
						{r.label}: <strong>{r.count}</strong> ({r.pct}%)
					</span>
				{/each}
			</div>
		</div>
	</article>
</div>
