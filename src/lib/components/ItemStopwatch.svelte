<script lang="ts">
	import TimerModeControls from '$lib/components/TimerModeControls.svelte';
	import { formatCountdownClock, formatFocusDuration, formatStopwatch } from '$lib/focus/protocol';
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
	const remainingMs = $derived(stopwatchStore.getCountdownRemainingMs(pKey));
	const hasPausedCountdown = $derived(!running && remainingMs !== null && remainingMs > 0);
	const isCountdownActive = $derived((running && remainingMs !== null) || hasPausedCountdown);
	const hasTimerState = $derived(stopwatchMs > 0 || running || hasPausedCountdown);
	const activeMode = $derived(stopwatchStore.getMode(pKey));

	const displayLabel = $derived.by(() => {
		if (isCountdownActive && remainingMs !== null) {
			return formatCountdownClock(remainingMs);
		}
		if (stopwatchMs > 0 || running) {
			return formatStopwatch(totalMs);
		}
		if (pomodoroMs > 0) {
			return formatFocusDuration(pomodoroMs);
		}
		return '';
	});

	const tooltipText = $derived.by(() => {
		const parts: string[] = [];
		if (isCountdownActive && remainingMs !== null) {
			parts.push(`Countdown: ${formatCountdownClock(remainingMs)} left`);
		}
		if (stopwatchMs > 0) {
			parts.push(`Logged: ${formatStopwatch(stopwatchMs)}`);
		}
		if (pomodoroMs > 0) {
			parts.push(`Pomodoro: ${formatFocusDuration(pomodoroMs)}`);
		}
		if (parts.length > 0) {
			return parts.join(' · ');
		}
		if (activeMode === 'countdown') {
			return `Start ${stopwatchStore.countdownMinutes}m countdown for ${title}`;
		}
		return `Start stopwatch for ${title}`;
	});

	function handleToggle(e: MouseEvent) {
		e.stopPropagation();
		stopwatchStore.toggle(pKey, { category, moduleId, title });
	}

	function handleReset(e: MouseEvent) {
		e.stopPropagation();
		stopwatchStore.reset(pKey, { category, moduleId });
	}
</script>

<div class="cr-item-timer-wrap" class:cr-item-timer-wrap--button={variant === 'button'}>
	<div
		class="cr-item-timer"
		class:cr-item-timer--button={variant === 'button'}
		class:is-running={running}
		class:is-countdown={isCountdownActive}
		class:has-time={Boolean(displayLabel)}
	>
		{#if displayLabel}
			<span class="cr-item-timer-display" title={tooltipText}>
				{#if isCountdownActive}
					<span class="cr-item-timer-dir" aria-hidden="true">↓</span>
				{/if}
				{displayLabel}
			</span>
		{/if}
		<button
			type="button"
			class="cr-item-timer-btn"
			class:is-stop={running}
			aria-pressed={running}
			aria-label={running
				? `Stop timer for ${title}`
				: activeMode === 'countdown'
					? `Start ${stopwatchStore.countdownMinutes}m countdown for ${title}`
					: `Start stopwatch for ${title}`}
			title={tooltipText}
			onclick={handleToggle}
		>
			{#if variant === 'button' && !displayLabel && !running}
				<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-timer" /></svg>
				<span>
					{activeMode === 'countdown' ? `${stopwatchStore.countdownMinutes}m Timer` : 'Stopwatch'}
				</span>
			{:else}
				<span aria-hidden="true">{running ? '⏹' : '▶'}</span>
				{#if variant === 'button'}
					<span>{running ? 'Stop' : hasPausedCountdown ? 'Resume' : 'Start'}</span>
				{/if}
			{/if}
		</button>
		{#if hasTimerState}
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
	{#if variant === 'button' && !running}
		<TimerModeControls compact={true} />
	{/if}
</div>
