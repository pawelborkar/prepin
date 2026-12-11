<script lang="ts">
	import { COUNTDOWN_PRESET_MINUTES } from '$lib/focus/protocol';
	import { stopwatchStore } from '$lib/stores/stopwatch.svelte';

	interface Props {
		compact?: boolean;
	}

	let { compact = false }: Props = $props();
</script>

<div class="cr-timer-controls" class:cr-timer-controls--compact={compact} role="group" aria-label="Item timer mode and duration">
	{#if !compact}
		<span class="cr-timer-controls-label">
			<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-timer" /></svg>
			Timer
		</span>
	{/if}
	<div class="cr-timer-mode-seg" role="group" aria-label="Timer mode">
		<button
			type="button"
			class="cr-timer-seg-btn"
			aria-pressed={stopwatchStore.defaultMode === 'countdown'}
			title="Countdown timer (auto-stops when finished so forgotten timers never over-count)"
			onclick={() => stopwatchStore.setDefaultMode('countdown')}
		>
			Countdown
		</button>
		<button
			type="button"
			class="cr-timer-seg-btn"
			aria-pressed={stopwatchStore.defaultMode === 'stopwatch'}
			title="Count-up stopwatch (runs until you press stop)"
			onclick={() => stopwatchStore.setDefaultMode('stopwatch')}
		>
			Stopwatch
		</button>
	</div>
	{#if stopwatchStore.defaultMode === 'countdown'}
		<div class="cr-timer-presets" role="group" aria-label="Countdown duration presets">
			{#each COUNTDOWN_PRESET_MINUTES as mins (mins)}
				<button
					type="button"
					class="cr-timer-preset-btn"
					aria-pressed={stopwatchStore.countdownMinutes === mins}
					onclick={() => stopwatchStore.setCountdownMinutes(mins)}
				>
					{mins}m
				</button>
			{/each}
		</div>
	{/if}
</div>
