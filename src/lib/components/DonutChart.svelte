<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import type { Chart as ChartInstance } from 'chart.js';
	import {
		Chart,
		ensureChartRegistered,
		prefersReducedMotion,
		readChartTheme
	} from '$lib/analytics/chartSetup';
	import type { DistributionSlice } from '$lib/analytics/dashboard';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';

	interface Props {
		title: string;
		subtitle?: string;
		slices: DistributionSlice[];
		total: number;
		totalLabel: string;
		emptyText?: string;
		headerAction?: Snippet;
	}

	let {
		title,
		subtitle = '',
		slices,
		total,
		totalLabel,
		emptyText = 'No activity recorded in this window.',
		headerAction
	}: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let chart: ChartInstance<'doughnut'> | null = null;
	let mounted = $state(false);
	let activeIndex = $state<number | null>(null);

	const activeSlice = $derived(
		activeIndex !== null && activeIndex >= 0 && activeIndex < slices.length
			? slices[activeIndex]
			: null
	);

	function highlightSlice(idx: number | null) {
		activeIndex = idx;
		if (!chart) return;
		if (idx === null) {
			chart.setActiveElements([]);
		} else {
			chart.setActiveElements([{ datasetIndex: 0, index: idx }]);
		}
		chart.update('none');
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
		if (!mounted) return;
		void slices;
		void total;
		void roadmapStore.resolvedTheme;

		chart?.destroy();
		chart = null;
		activeIndex = null;

		if (!canvasEl || total <= 0 || slices.length === 0) return;

		const theme = readChartTheme(canvasEl, roadmapStore.resolvedTheme);
		const reduced = prefersReducedMotion();

		chart = new Chart(canvasEl, {
			type: 'doughnut',
			data: {
				labels: slices.map((s) => s.label),
				datasets: [
					{
						data: slices.map((s) => s.count),
						backgroundColor: slices.map((s) => s.color),
						borderColor: theme.surface,
						borderWidth: 2,
						borderRadius: 4,
						hoverOffset: 5
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				cutout: '66%',
				animation: reduced ? false : { duration: 240 },
				onHover: (_event, elements) => {
					activeIndex = elements.length > 0 ? elements[0].index : null;
				},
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
							label: (ctx) => {
								const s = slices[ctx.dataIndex];
								if (!s) return '';
								const parts = [`${s.count} (${s.pct}%)`];
								if (s.solves !== undefined && s.reviews !== undefined) {
									parts.push(`${s.solves} solved · ${s.reviews} reviews`);
								}
								return parts.join(' — ');
							}
						}
					}
				}
			}
		});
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
		{#if headerAction}
			{@render headerAction()}
		{/if}
	</header>

	{#if total === 0 || slices.length === 0}
		<div class="cr-donut-layout is-empty">
			<div class="cr-donut-svg-box">
				<svg viewBox="0 0 112 112" class="cr-donut-svg" role="img" aria-label={emptyText}>
					<circle
						cx="56"
						cy="56"
						r="42"
						fill="none"
						stroke="var(--cr-track)"
						stroke-width="14"
						stroke-dasharray="4 4"
					/>
				</svg>
				<div class="cr-donut-center" aria-hidden="true">
					<strong>0</strong>
					<span>events</span>
				</div>
			</div>
			<p class="cr-donut-empty-copy">{emptyText}</p>
		</div>
	{:else}
		<div class="cr-donut-layout">
			<div
				class="cr-donut-svg-box"
				onmouseleave={() => highlightSlice(null)}
				role="presentation"
			>
				<canvas
					bind:this={canvasEl}
					aria-label={`${title}: ${totalLabel}`}
				></canvas>
				<div class="cr-donut-center" aria-hidden="true">
					{#if activeSlice}
						<strong>{activeSlice.pct}%</strong>
						<span>{activeSlice.count} · {activeSlice.label}</span>
					{:else}
						<strong>{total}</strong>
						<span>{totalLabel.replace(/^\d+\s*/, '')}</span>
					{/if}
				</div>
			</div>

			<ul class="cr-donut-legend" aria-label={`${title} breakdown`}>
				{#each slices as slice, idx (slice.id)}
					{@const isActive = activeIndex === idx}
					<li>
						<button
							type="button"
							class="cr-donut-legend-btn"
							class:is-active={isActive}
							onpointerenter={() => highlightSlice(idx)}
							onpointerleave={() => highlightSlice(null)}
							onfocus={() => highlightSlice(idx)}
							onblur={() => highlightSlice(null)}
						>
							<span class="cr-donut-swatch" style={`background:${slice.color};`} aria-hidden="true"></span>
							<span class="cr-donut-lbl">{slice.label}</span>
							<span class="cr-donut-nums">
								<strong>{slice.count}</strong>
								<small>{slice.pct}%</small>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</article>
