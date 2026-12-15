<script lang="ts">
	import { onMount } from 'svelte';
	import type { Chart as ChartInstance, ChartConfiguration } from 'chart.js';
	import {
		Chart,
		ensureChartRegistered,
		prefersReducedMotion,
		readChartTheme
	} from '$lib/analytics/chartSetup';
	import type { TimelineBucketPoint, TimelineMetric } from '$lib/analytics/dashboard';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';

	interface Props {
		mode: 'trajectory' | 'velocity';
		points: TimelineBucketPoint[];
		metric?: TimelineMetric;
		dailyGoal?: number | null;
		showPassRate?: boolean;
		overallTotal?: number;
		title: string;
		subtitle?: string;
	}

	let {
		mode,
		points,
		metric = 'combined',
		dailyGoal = null,
		showPassRate = true,
		overallTotal = 591,
		title,
		subtitle = ''
	}: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let chart: ChartInstance | null = null;
	let mounted = $state(false);

	const hasTargetLine = $derived(
		mode === 'trajectory' && points.filter((p) => p.targetPaceSolved !== null).length >= 2
	);
	const hasPassLine = $derived(
		mode === 'velocity' && showPassRate && points.some((p) => p.passRatePct !== null)
	);

	function buildConfig(): ChartConfiguration {
		const theme = readChartTheme(canvasEl, roadmapStore.resolvedTheme);
		const reduced = prefersReducedMotion();
		const labels = points.map((p) => p.label);

		const tooltipCommon = {
			backgroundColor: theme.tooltipBg,
			titleColor: theme.tooltipText,
			bodyColor: theme.tooltipText,
			borderColor: theme.tooltipBorder,
			borderWidth: 1,
			padding: 10,
			cornerRadius: 10,
			displayColors: true,
			boxWidth: 8,
			boxHeight: 8,
			usePointStyle: true
		};

		if (mode === 'trajectory') {
			const maxCum = Math.max(
				10,
				...points.map((p) => Math.max(p.cumulativeSolved, p.targetPaceSolved ?? 0))
			);
			const yMax = Math.min(overallTotal, Math.ceil(maxCum * 1.15));

			const datasets: ChartConfiguration<'line'>['data']['datasets'] = [
				{
					label: 'Cumulative solved',
					data: points.map((p) => p.cumulativeSolved),
					borderColor: theme.accent,
					backgroundColor: (ctx) => {
						const { chart: c } = ctx;
						const area = c.chartArea;
						if (!area) return theme.accentSoft;
						const grad = c.ctx.createLinearGradient(0, area.top, 0, area.bottom);
						grad.addColorStop(
							0,
							theme.isVice
								? 'rgba(255, 61, 154, 0.34)'
								: theme.isDark
									? 'rgba(96, 165, 250, 0.32)'
									: 'rgba(37, 99, 235, 0.22)'
						);
						grad.addColorStop(
							1,
							theme.isVice ? 'rgba(255, 61, 154, 0.01)' : 'rgba(59, 130, 246, 0.01)'
						);
						return grad;
					},
					fill: true,
					tension: 0.28,
					borderWidth: 2.25,
					pointRadius: points.length <= 20 ? 3 : 0,
					pointHoverRadius: 5,
					pointBackgroundColor: theme.accent,
					pointBorderColor: theme.surface,
					pointBorderWidth: 1.5
				}
			];

			if (hasTargetLine) {
				datasets.push({
					label: 'Target pace',
					data: points.map((p) => p.targetPaceSolved),
					borderColor: theme.secondary,
					borderDash: [5, 4],
					borderWidth: 1.6,
					fill: false,
					tension: 0,
					pointRadius: 0,
					pointHoverRadius: 4
				});
			}

			return {
				type: 'line',
				data: { labels, datasets },
				options: {
					responsive: true,
					maintainAspectRatio: false,
					animation: reduced ? false : { duration: 240 },
					interaction: { mode: 'index', intersect: false },
					plugins: {
						legend: { display: false },
						tooltip: {
							...tooltipCommon,
							callbacks: {
								title: (items) => {
									const idx = items[0]?.dataIndex ?? 0;
									return points[idx]?.tooltipLabel ?? '';
								},
								afterBody: (items) => {
									const idx = items[0]?.dataIndex ?? 0;
									const pt = points[idx];
									if (!pt) return [];
									return [`+${pt.solves} solved in period (${pt.cumulativeSolved}/${overallTotal})`];
								}
							}
						}
					},
					scales: {
						x: {
							grid: { display: false },
							border: { display: false },
							ticks: {
								color: theme.secondary,
								maxRotation: 0,
								autoSkip: true,
								maxTicksLimit: 7,
								font: { size: 11 }
							}
						},
						y: {
							min: 0,
							suggestedMax: yMax,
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
			};
		}

		// Velocity mode: stacked solves + reviews + optional Pass Rate % + optional Daily Goal
		const datasets: ChartConfiguration<'bar' | 'line'>['data']['datasets'] = [];
		if (metric !== 'reviews') {
			datasets.push({
				type: 'bar',
				label: 'Solved',
				data: points.map((p) => p.solves),
				backgroundColor: theme.good,
				borderRadius: 4,
				maxBarThickness: 26,
				stack: 'activity',
				order: 2
			});
		}
		if (metric !== 'solves') {
			datasets.push({
				type: 'bar',
				label: 'FSRS reviews',
				data: points.map((p) => p.reviews),
				backgroundColor: theme.accent,
				borderRadius: 4,
				maxBarThickness: 26,
				stack: 'activity',
				order: 2
			});
		}
		if (dailyGoal && dailyGoal > 0) {
			datasets.push({
				type: 'line',
				label: 'Daily goal',
				data: points.map(() => dailyGoal),
				borderColor: theme.good,
				borderDash: [4, 4],
				borderWidth: 1.4,
				pointRadius: 0,
				pointHoverRadius: 0,
				fill: false,
				order: 1
			});
		}
		if (hasPassLine) {
			datasets.push({
				type: 'line',
				label: 'Pass rate %',
				data: points.map((p) => p.passRatePct),
				yAxisID: 'y1',
				borderColor: theme.warn,
				backgroundColor: theme.warn,
				borderWidth: 2,
				tension: 0.25,
				spanGaps: true,
				pointRadius: points.length <= 20 ? 2.5 : 0,
				pointHoverRadius: 4,
				fill: false,
				order: 0
			});
		}

		return {
			type: 'bar',
			data: { labels, datasets },
			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: reduced ? false : { duration: 240 },
				interaction: { mode: 'index', intersect: false },
				plugins: {
					legend: { display: false },
					tooltip: {
						...tooltipCommon,
						callbacks: {
							title: (items) => {
								const idx = items[0]?.dataIndex ?? 0;
								return points[idx]?.tooltipLabel ?? '';
							},
							label: (item) => {
								if (item.dataset.label === 'Pass rate %') {
									return `Pass rate: ${item.parsed.y}%`;
								}
								return `${item.dataset.label}: ${item.parsed.y}`;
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
							maxTicksLimit: 7,
							font: { size: 11 }
						}
					},
					y: {
						stacked: true,
						min: 0,
						suggestedMax: Math.max(4, dailyGoal ?? 0),
						grid: { color: theme.border },
						border: { display: false },
						ticks: {
							color: theme.secondary,
							precision: 0,
							maxTicksLimit: 5,
							font: { size: 11 }
						}
					},
					...(hasPassLine
						? {
								y1: {
									position: 'right' as const,
									min: 0,
									max: 100,
									grid: { drawOnChartArea: false },
									border: { display: false },
									ticks: {
										color: theme.warn,
										callback: (v: string | number) => `${v}%`,
										maxTicksLimit: 4,
										font: { size: 10.5 }
									}
								}
							}
						: {})
				}
			}
		};
	}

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
		// Track reactive dependencies explicitly
		void points;
		void mode;
		void metric;
		void dailyGoal;
		void showPassRate;
		void overallTotal;
		void roadmapStore.resolvedTheme;

		const config = buildConfig();
		chart?.destroy();
		chart = new Chart(canvasEl, config);
	});
</script>

<article class="cr-dash-card cr-glass">
	<header class="cr-chart-head">
		<div>
			<h3 class="cr-chart-title">{title}</h3>
			{#if subtitle}
				<p class="cr-chart-sub">{subtitle}</p>
			{/if}
		</div>
		<div class="cr-chart-legend" aria-hidden="true">
			{#if mode === 'trajectory'}
				<span class="cr-legend-item"><i class="cr-dot is-accent"></i> Cumulative solved</span>
				{#if hasTargetLine}
					<span class="cr-legend-item"><i class="cr-dot is-dashed"></i> Target pace</span>
				{/if}
			{:else}
				{#if metric !== 'reviews'}
					<span class="cr-legend-item"><i class="cr-dot is-good"></i> Solved</span>
				{/if}
				{#if metric !== 'solves'}
					<span class="cr-legend-item"><i class="cr-dot is-accent"></i> FSRS reviews</span>
				{/if}
				{#if hasPassLine}
					<span class="cr-legend-item"><i class="cr-dot is-warn"></i> Pass %</span>
				{/if}
			{/if}
		</div>
	</header>

	<div class="cr-canvas-wrap">
		{#if points.length === 0}
			<div class="cr-empty-inline">No timeline activity recorded yet.</div>
		{:else}
			<canvas bind:this={canvasEl} aria-label={title}></canvas>
		{/if}
	</div>
</article>
