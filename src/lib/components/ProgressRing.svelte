<script lang="ts">
	interface Props {
		value: number;
		max: number;
		label: string;
		displayValue: string;
		sublabel?: string;
		tone?: 'accent' | 'good' | 'warn';
		size?: number;
	}

	let {
		value,
		max,
		label,
		displayValue,
		sublabel = '',
		tone = 'accent',
		size = 76
	}: Props = $props();

	const safeMax = $derived(Math.max(1, max));
	const clamped = $derived(Math.max(0, Math.min(safeMax, value)));
	const ratio = $derived(clamped / safeMax);
	const isComplete = $derived(ratio >= 1);
	const valueText = $derived(sublabel ? `${displayValue} (${sublabel})` : displayValue);

	const R = 33;
	const C = 2 * Math.PI * R;
	const dashOffset = $derived(C * (1 - ratio));
</script>

<div
	class="cr-ring-wrap"
	class:is-good={tone === 'good' || isComplete}
	class:is-warn={tone === 'warn' && !isComplete}
	style={`--ring-size:${size}px;`}
>
	<progress
		class="os-sr-only"
		value={clamped}
		max={safeMax}
		aria-label={label}
		aria-valuetext={valueText}
	></progress>

	<svg viewBox="0 0 80 80" class="cr-ring-svg" aria-hidden="true">
		<circle cx="40" cy="40" r={R} class="cr-ring-track" />
		<circle
			cx="40"
			cy="40"
			r={R}
			class="cr-ring-arc"
			stroke-dasharray={C}
			stroke-dashoffset={dashOffset}
			transform="rotate(-90 40 40)"
		/>
	</svg>

	<div class="cr-ring-center" aria-hidden="true">
		<strong class="cr-ring-val">{displayValue}</strong>
		{#if sublabel}
			<span class="cr-ring-sub">{sublabel}</span>
		{/if}
	</div>
</div>
