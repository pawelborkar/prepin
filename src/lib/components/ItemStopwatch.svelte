<script lang="ts">
	import { formatFocusDuration, formatStopwatch } from '$lib/focus/protocol';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { stopwatchStore } from '$lib/stores/stopwatch.svelte';

	interface Props {
		pKey: string;
		title: string;
		category?: string;
		moduleId?: string;
		variant?: 'row' | 'button';
	}

	let { pKey, title, category, moduleId, variant = 'row' }: Props = $props();

	const running = $derived(stopwatchStore.isRunning(pKey));
	const stopwatchMs = $derived(stopwatchStore.getStopwatchMs(pKey));
	const pomodoroMs = $derived(focusStore.getQuestionFocusMs(pKey));
	const totalMs = $derived(stopwatchMs + pomodoroMs);
	const hasStopwatch = $derived(stopwatchMs > 0 || running);

	const displayLabel = $derived.by(() => {
		if (running || stopwatchMs > 0) {
			return formatStopwatch(totalMs);
		}
		if (pomodoroMs > 0) {
			return formatFocusDuration(pomodoroMs);
		}
		return '';
	});

	const tooltipText = $derived.by(() => {
		if (stopwatchMs > 0 && pomodoroMs > 0) {
			return `Stopwatch: ${formatStopwatch(stopwatchMs)} · Pomodoro: ${formatFocusDuration(pomodoroMs)}`;
		}
		if (pomodoroMs > 0) {
			return `Pomodoro focus: ${formatFocusDuration(pomodoroMs)} · Click ▶ to time`;
		}
		if (running) {
			return `Stop timer for ${title}`;
		}
		if (stopwatchMs > 0) {
			return `Resume timer for ${title} (${formatStopwatch(stopwatchMs)})`;
		}
		return `Start timer for ${title}`;
	});

	function handleToggle(e: MouseEvent) {
		e.stopPropagation();
		stopwatchStore.toggle(pKey, { category, moduleId });
	}

	function handleReset(e: MouseEvent) {
		e.stopPropagation();
		stopwatchStore.reset(pKey, { category, moduleId });
	}
</script>

<div
	class="cr-item-timer"
	class:cr-item-timer--button={variant === 'button'}
	class:is-running={running}
	class:has-time={totalMs > 0}
>
	{#if displayLabel}
		<span class="cr-item-timer-display" title={tooltipText}>
			{displayLabel}
		</span>
	{/if}
	<button
		type="button"
		class="cr-item-timer-btn"
		class:is-stop={running}
		aria-pressed={running}
		aria-label={running ? `Stop timer for ${title}` : `Start timer for ${title}`}
		title={tooltipText}
		onclick={handleToggle}
	>
		{#if variant === 'button' && !displayLabel && !running}
			<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-timer" /></svg>
			<span>Timer</span>
		{:else}
			<span aria-hidden="true">{running ? '⏹' : '▶'}</span>
			{#if variant === 'button'}
				<span>{running ? 'Stop' : 'Resume'}</span>
			{/if}
		{/if}
	</button>
	{#if hasStopwatch}
		<button
			type="button"
			class="cr-item-timer-btn cr-item-timer-btn--reset"
			aria-label={`Reset timer for ${title}`}
			title="Reset timer"
			onclick={handleReset}
		>
			<span aria-hidden="true">↺</span>
		</button>
	{/if}
</div>
