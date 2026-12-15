<script lang="ts">
	import { onMount } from 'svelte';
	import {
		formatFocusDuration,
		MAX_BREAK_MINUTES,
		MAX_FOCUS_MINUTES,
		MIN_BREAK_MINUTES,
		MIN_FOCUS_MINUTES,
		POMODORO_ACCENT_HEX,
		POMODORO_DASHBOARD_URL,
		type PomodoroAccent,
		type PomodoroSurface
	} from '$lib/focus/protocol';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';

	const ACCENT_OPTIONS: Array<{ id: PomodoroAccent; label: string; hex: string }> = [
		{ id: 'rose', label: 'Rose', hex: POMODORO_ACCENT_HEX.rose },
		{ id: 'blue', label: 'Blue', hex: POMODORO_ACCENT_HEX.blue },
		{ id: 'emerald', label: 'Emerald', hex: POMODORO_ACCENT_HEX.emerald },
		{ id: 'amber', label: 'Amber', hex: POMODORO_ACCENT_HEX.amber }
	];

	const SURFACE_OPTIONS: Array<{ id: PomodoroSurface; label: string }> = [
		{ id: 'transparent', label: 'Transparent' },
		{ id: 'glass', label: 'Glass' },
		{ id: 'solid', label: 'Solid' }
	];

	let iframeEl = $state<HTMLIFrameElement | undefined>(undefined);
	let conflictDialogEl = $state<HTMLDialogElement | undefined>(undefined);
	let keepBtnEl = $state<HTMLButtonElement | undefined>(undefined);
	let customizerOpen = $state(false);

	const active = $derived(focusStore.activeContext);
	const pending = $derived(focusStore.pendingContext);
	const elapsedLabel = $derived(formatFocusDuration(focusStore.elapsedMs));
	const theme = $derived(roadmapStore.resolvedTheme);
	const accentHex = $derived(POMODORO_ACCENT_HEX[focusStore.accent]);

	onMount(() => {
		focusStore.registerIframe(iframeEl ?? null);
		return () => focusStore.registerIframe(null);
	});

	$effect(() => {
		focusStore.registerIframe(iframeEl ?? null);
	});

	$effect(() => {
		// Push theme changes live over postMessage without reloading the iframe.
		const currentTheme = theme;
		if (focusStore.embedReady) {
			focusStore.syncConfigToEmbed(currentTheme);
		}
	});

	$effect(() => {
		const dialog = conflictDialogEl;
		if (!dialog) return;
		if (focusStore.conflictModalOpen && !dialog.open) {
			dialog.returnValue = '';
			dialog.showModal();
			keepBtnEl?.focus();
		} else if (!focusStore.conflictModalOpen && dialog.open) {
			dialog.close();
		}
	});

	function handleConflictClose() {
		const dialog = conflictDialogEl;
		if (!dialog) return;
		const val = dialog.returnValue;
		dialog.returnValue = '';
		if (val === 'save-and-switch' || val === 'discard-and-switch') {
			void focusStore.resolveConflict(val);
		} else {
			void focusStore.resolveConflict('keep');
		}
	}

	function handleConflictCancel(e: Event) {
		e.preventDefault();
		void focusStore.resolveConflict('keep');
	}
</script>

{#if focusStore.dockVisible}
	<aside
		class="pf-dock"
		class:pf-dock--expanded={focusStore.dockExpanded}
		data-theme={theme}
		data-surface={focusStore.surface}
		style={`--pf-accent:${accentHex};`}
		aria-label="Universal Focus Timer"
	>
		{#if !focusStore.dockExpanded}
			<div class="pf-pill">
				<button
					type="button"
					class="pf-pill-main"
					onclick={() => focusStore.toggleDockExpanded()}
					title="Expand Pomodoro.in focus timer"
				>
					<span
						class="pf-status-dot"
						class:is-running={focusStore.isActive}
						class:is-break={focusStore.mode !== 'focus'}
						aria-hidden="true"
					></span>
					<span class="pf-pill-time">{focusStore.formattedRemaining}</span>
					<span class="pf-pill-label">
						{#if active}
							{active.topicLabel} · {active.taskLabel}
						{:else}
							Focus Timer
						{/if}
					</span>
				</button>
				<button
					type="button"
					class="pf-pill-action"
					onclick={() => focusStore.togglePlayPause()}
					aria-label={focusStore.isActive ? 'Pause focus timer' : 'Start focus timer'}
					title={focusStore.isActive ? 'Pause' : 'Start'}
				>
					{focusStore.isActive ? '❚❚' : '▶'}
				</button>
				<button
					type="button"
					class="pf-pill-action"
					onclick={() => focusStore.toggleDockExpanded()}
					aria-label="Expand focus timer panel"
					title="Expand"
				>
					⤢
				</button>
			</div>
		{/if}

		<div class="pf-panel" class:pf-panel--hidden={!focusStore.dockExpanded}>
			<header class="pf-panel-head">
				<div class="pf-panel-context">
					<div class="pf-panel-kicker">
						<span
							class="pf-status-dot"
							class:is-running={focusStore.isActive}
							class:is-break={focusStore.mode !== 'focus'}
							aria-hidden="true"
						></span>
						<span>{active ? active.topicLabel : 'Pomodoro.in Focus'}</span>
						{#if focusStore.embedReady}
							<span class="pf-bridge-tag" title="Live-synced with pomodoro.in/embed">Synced</span>
						{/if}
					</div>
					<div class="pf-panel-title" title={active?.taskLabel ?? 'Select a question or task'}>
						{active ? active.taskLabel : 'General study session'}
					</div>
				</div>
				<div class="pf-panel-head-btns">
					{#if focusStore.hasActiveOrPausedWork}
						<button
							type="button"
							class="pf-btn pf-btn--good pf-btn--xs"
							onclick={() => void focusStore.saveAndFinishCurrent()}
							title="Save elapsed focus time and reset"
						>
							Save
						</button>
						<button
							type="button"
							class="pf-btn pf-btn--danger pf-btn--xs"
							onclick={() => focusStore.discardCurrentSession({ notifyEmbed: true })}
							title="Discard current session without saving"
						>
							Discard
						</button>
					{/if}
					<button
						type="button"
						class="pf-icon-btn"
						class:is-active={customizerOpen}
						aria-expanded={customizerOpen}
						onclick={() => (customizerOpen = !customizerOpen)}
						aria-label="Customize focus timer"
						title="Customize timer & appearance"
					>
						⚙
					</button>
					<button
						type="button"
						class="pf-icon-btn"
						onclick={() => focusStore.toggleDockExpanded()}
						aria-label="Minimize focus timer"
						title="Minimize"
					>
						–
					</button>
					<button
						type="button"
						class="pf-icon-btn"
						onclick={() => focusStore.hideDock()}
						aria-label="Hide focus timer"
						title="Hide"
					>
						×
					</button>
				</div>
			</header>

			{#if customizerOpen}
				<section class="pf-customizer" aria-label="Embed timer customization">
					<div class="pf-custom-row">
						<span class="pf-custom-label">Focus</span>
						<div class="pf-custom-controls">
							{#each [15, 25, 50] as mins}
								<button
									type="button"
									class="pf-preset-btn"
									class:is-selected={focusStore.focusMinutes === mins}
									onclick={() => focusStore.setDurationMinutes('focus', mins)}
								>
									{mins}m
								</button>
							{/each}
							<input
								type="number"
								class="pf-num-input"
								min={MIN_FOCUS_MINUTES}
								max={MAX_FOCUS_MINUTES}
								aria-label="Focus minutes"
								value={focusStore.focusMinutes}
								onchange={(e) =>
									focusStore.setDurationMinutes('focus', Number(e.currentTarget.value))}
							/>
						</div>
					</div>

					<div class="pf-custom-row">
						<span class="pf-custom-label">Breaks</span>
						<div class="pf-custom-controls">
							<label class="pf-inline-field">
								<span>Short</span>
								<input
									type="number"
									class="pf-num-input"
									min={MIN_BREAK_MINUTES}
									max={MAX_BREAK_MINUTES}
									value={focusStore.shortBreakMinutes}
									onchange={(e) =>
										focusStore.setDurationMinutes('shortBreak', Number(e.currentTarget.value))}
								/>
							</label>
							<label class="pf-inline-field">
								<span>Long</span>
								<input
									type="number"
									class="pf-num-input"
									min={MIN_BREAK_MINUTES}
									max={MAX_BREAK_MINUTES}
									value={focusStore.longBreakMinutes}
									onchange={(e) =>
										focusStore.setDurationMinutes('longBreak', Number(e.currentTarget.value))}
								/>
							</label>
						</div>
					</div>

					<div class="pf-custom-row">
						<span class="pf-custom-label">Accent</span>
						<div class="pf-custom-controls">
							{#each ACCENT_OPTIONS as opt}
								<button
									type="button"
									class="pf-swatch"
									class:is-selected={focusStore.accent === opt.id}
									style={`--swatch:${opt.hex};`}
									aria-label={`Accent ${opt.label}`}
									aria-pressed={focusStore.accent === opt.id}
									title={opt.label}
									onclick={() => focusStore.setAccent(opt.id)}
								></button>
							{/each}
						</div>
					</div>

					<div class="pf-custom-row">
						<span class="pf-custom-label">Surface</span>
						<div class="pf-custom-controls">
							{#each SURFACE_OPTIONS as sOpt}
								<button
									type="button"
									class="pf-preset-btn"
									class:is-selected={focusStore.surface === sOpt.id}
									onclick={() => focusStore.setSurface(sOpt.id)}
								>
									{sOpt.label}
								</button>
							{/each}
						</div>
					</div>

					<div class="pf-custom-row pf-custom-row--toggles">
						<label class="pf-toggle-check">
							<input
								type="checkbox"
								checked={focusStore.showTasks}
								onchange={(e) => focusStore.setShowTasks(e.currentTarget.checked)}
							/>
							<span>Tasks</span>
						</label>
						<label class="pf-toggle-check">
							<input
								type="checkbox"
								checked={focusStore.enableSounds}
								onchange={(e) => focusStore.setEnableSounds(e.currentTarget.checked)}
							/>
							<span>Sounds</span>
						</label>
						<button
							type="button"
							class="pf-reset-link"
							onclick={() => focusStore.resetConfigDefaults()}
						>
							Reset defaults
						</button>
					</div>
				</section>
			{/if}

			{#if focusStore.embedLoadFailed}
				<div class="pf-controls-bar">
					<div class="pf-countdown-group">
						<span class="pf-countdown">{focusStore.formattedRemaining}</span>
						<div class="pf-mode-pills" role="group" aria-label="Timer duration presets">
							{#each [15, 25, 50] as mins}
								<button
									type="button"
									class="pf-preset-btn"
									class:is-selected={focusStore.focusMinutes === mins && focusStore.mode === 'focus'}
									disabled={focusStore.isActive}
									onclick={() => {
										focusStore.switchMode('focus');
										focusStore.setDurationMinutes('focus', mins);
									}}
								>
									{mins}m
								</button>
							{/each}
						</div>
					</div>

					<div class="pf-control-actions">
						<button
							type="button"
							class="pf-btn pf-btn--primary"
							onclick={() => focusStore.togglePlayPause()}
						>
							{focusStore.isActive ? 'Pause' : 'Start'}
						</button>
						<button
							type="button"
							class="pf-btn"
							onclick={() => focusStore.logDistraction()}
							title="Log a distraction for session quality score"
						>
							+1 Distraction ({focusStore.distractions})
						</button>
					</div>
				</div>
			{:else}
				<div class="pf-embed-frame-wrap">
					<iframe
						bind:this={iframeEl}
						src={focusStore.bootEmbedUrl ?? focusStore.buildCurrentEmbedUrl(theme)}
						title="Pomodoro.in Embedded Timer"
						class="pf-embed-iframe"
						allow="autoplay"
						loading="lazy"
						onload={() => focusStore.markEmbedLoaded()}
						onerror={() => focusStore.markEmbedFailed()}
					></iframe>
				</div>
			{/if}

			<footer class="pf-panel-foot">
				<span class="pf-foot-note">
					Analytics &amp; insights live on Pomodoro.in
				</span>
				<a
					class="pf-analytics-link"
					href={POMODORO_DASHBOARD_URL}
					target="_blank"
					rel="noopener noreferrer"
				>
					Open Analytics ↗
				</a>
			</footer>
		</div>
	</aside>
{/if}

<dialog
	bind:this={conflictDialogEl}
	class="pf-conflict-dialog"
	data-theme={theme}
	style={`--pf-accent:${accentHex};`}
	aria-labelledby="pf-conflict-title"
	onclose={handleConflictClose}
	oncancel={handleConflictCancel}
>
	<div class="pf-conflict-body">
		<h2 id="pf-conflict-title" class="pf-conflict-title">A focus timer is already running</h2>
		<p class="pf-conflict-desc">
			You have an active session on
			<strong>{active?.taskLabel ?? 'the current item'}</strong>
			({elapsedLabel} elapsed, {focusStore.formattedRemaining} remaining).
			Switch to <strong>{pending?.taskLabel ?? 'the selected item'}</strong>?
		</p>
		<form method="dialog" class="pf-conflict-actions">
			<button
				bind:this={keepBtnEl}
				type="submit"
				value="keep"
				class="pf-btn pf-btn--keep"
			>
				Keep running
			</button>
			<button
				type="submit"
				value="discard-and-switch"
				class="pf-btn pf-btn--danger"
			>
				Discard &amp; switch
			</button>
			<button
				type="submit"
				value="save-and-switch"
				class="pf-btn pf-btn--primary"
			>
				Save &amp; switch
			</button>
		</form>
	</div>
</dialog>

<style>
	.pf-dock {
		--pf-bg: #12151f;
		--pf-text: #f4f5f7;
		--pf-muted: #94a3b8;
		--pf-border: rgba(255, 255, 255, 0.14);
		--pf-subtle: rgba(255, 255, 255, 0.05);
		position: fixed;
		right: 1rem;
		bottom: 1rem;
		z-index: 9990;
		font-family: var(--os-font-sans, system-ui, sans-serif);
	}

	.pf-dock[data-theme='dark'] {
		--pf-bg: rgba(16, 21, 34, 0.88);
		--pf-text: #eef2f7;
		--pf-muted: #94a3b8;
		--pf-border: rgba(255, 255, 255, 0.16);
		--pf-subtle: rgba(255, 255, 255, 0.06);
	}

	.pf-dock[data-theme='light'] {
		--pf-bg: #ffffff;
		--pf-text: #0f172a;
		--pf-muted: #475569;
		--pf-border: rgba(15, 23, 42, 0.14);
		--pf-subtle: rgba(15, 23, 42, 0.05);
	}

	.pf-dock[data-theme='vice'] {
		--pf-bg: rgba(18, 12, 34, 0.94);
		--pf-text: #fbf7ff;
		--pf-muted: #cbbfe8;
		--pf-border: rgba(255, 61, 154, 0.36);
		--pf-subtle: rgba(255, 61, 154, 0.1);
	}

	.pf-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.32rem 0.4rem 0.32rem 0.65rem;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--pf-accent, #fb7185) 55%, transparent);
		background: var(--pf-bg);
		color: var(--pf-text);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36);
		backdrop-filter: blur(14px);
		max-width: min(22rem, calc(100vw - 2rem));
	}

	.pf-pill-main {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
		padding: 0.2rem 0.25rem;
	}

	.pf-pill-time {
		font-family: var(--os-font-mono, ui-monospace, monospace);
		font-size: 0.85rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.pf-pill-label {
		font-size: 0.78rem;
		color: var(--pf-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 11rem;
	}

	.pf-pill-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.85rem;
		height: 1.85rem;
		border-radius: 999px;
		border: 1px solid var(--pf-border);
		background: var(--pf-subtle);
		color: var(--pf-text);
		font-size: 0.72rem;
		cursor: pointer;
	}

	.pf-pill-action:hover {
		filter: brightness(1.15);
	}

	.pf-status-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 999px;
		background: #94a3b8;
		flex-shrink: 0;
	}

	.pf-status-dot.is-running {
		background: var(--pf-accent, #fb7185);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--pf-accent, #fb7185) 26%, transparent);
	}

	.pf-status-dot.is-running.is-break {
		background: #34d399;
		box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.24);
	}

	.pf-panel {
		width: min(24.5rem, calc(100vw - 1.5rem));
		border-radius: 18px;
		border: 1px solid var(--pf-border);
		background: var(--pf-bg);
		color: var(--pf-text);
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.52);
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	.pf-dock[data-theme='light'] .pf-panel {
		box-shadow: 0 20px 52px rgba(15, 23, 42, 0.18);
	}

	.pf-dock[data-surface='glass'] .pf-panel {
		background: color-mix(in srgb, var(--pf-bg) 82%, transparent);
		backdrop-filter: blur(20px) saturate(1.4);
		-webkit-backdrop-filter: blur(20px) saturate(1.4);
	}

	.pf-panel--hidden {
		display: none;
	}

	.pf-panel-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.75rem 0.9rem;
		border-bottom: 1px solid var(--pf-border);
	}

	.pf-panel-context {
		min-width: 0;
	}

	.pf-panel-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--pf-muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.pf-bridge-tag {
		padding: 0.05rem 0.35rem;
		border-radius: 999px;
		background: rgba(52, 211, 153, 0.15);
		color: #34d399;
		font-size: 0.65rem;
		text-transform: none;
		letter-spacing: 0;
	}

	.pf-panel-title {
		margin-top: 0.2rem;
		font-size: 0.88rem;
		font-weight: 600;
		color: var(--pf-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.pf-panel-head-btns {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		flex-shrink: 0;
	}

	.pf-icon-btn {
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 8px;
		border: 1px solid var(--pf-border);
		background: var(--pf-subtle);
		color: var(--pf-muted);
		cursor: pointer;
		font-size: 0.9rem;
		line-height: 1;
	}

	.pf-icon-btn:hover,
	.pf-icon-btn.is-active {
		border-color: var(--pf-accent, #fb7185);
		color: var(--pf-text);
	}

	.pf-customizer {
		padding: 0.7rem 0.9rem;
		border-bottom: 1px solid var(--pf-border);
		background: var(--pf-subtle);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.pf-custom-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.75rem;
	}

	.pf-custom-row--toggles {
		padding-top: 0.15rem;
		border-top: 1px solid var(--pf-border);
	}

	.pf-custom-label {
		color: var(--pf-muted);
		font-weight: 600;
	}

	.pf-custom-controls {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex-wrap: wrap;
	}

	.pf-inline-field {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		color: var(--pf-muted);
		font-size: 0.72rem;
	}

	.pf-num-input {
		width: 3.1rem;
		padding: 0.18rem 0.35rem;
		border-radius: 6px;
		border: 1px solid var(--pf-border);
		background: var(--pf-bg);
		color: var(--pf-text);
		font-size: 0.74rem;
		font-variant-numeric: tabular-nums;
	}

	.pf-swatch {
		width: 1.15rem;
		height: 1.15rem;
		border-radius: 999px;
		border: 2px solid transparent;
		background: var(--swatch);
		cursor: pointer;
		padding: 0;
	}

	.pf-swatch.is-selected {
		border-color: var(--pf-text);
		transform: scale(1.1);
	}

	.pf-toggle-check {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--pf-text);
		font-size: 0.74rem;
		cursor: pointer;
	}

	.pf-reset-link {
		margin-left: auto;
		border: 0;
		background: transparent;
		color: var(--pf-muted);
		font-size: 0.72rem;
		cursor: pointer;
		text-decoration: underline;
	}

	.pf-reset-link:hover {
		color: var(--pf-text);
	}

	.pf-controls-bar {
		padding: 0.65rem 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		border-bottom: 1px solid var(--pf-border);
		background: var(--pf-subtle);
	}

	.pf-countdown-group {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.pf-countdown {
		font-family: var(--os-font-mono, ui-monospace, monospace);
		font-size: 1.4rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.pf-mode-pills {
		display: inline-flex;
		gap: 0.25rem;
	}

	.pf-preset-btn {
		padding: 0.2rem 0.5rem;
		border-radius: 7px;
		border: 1px solid var(--pf-border);
		background: var(--pf-subtle);
		color: var(--pf-muted);
		font-size: 0.72rem;
		font-weight: 600;
		cursor: pointer;
	}

	.pf-preset-btn.is-selected {
		border-color: var(--pf-accent, #fb7185);
		background: color-mix(in srgb, var(--pf-accent, #fb7185) 18%, transparent);
		color: var(--pf-text);
	}

	.pf-preset-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.pf-control-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.pf-btn {
		padding: 0.36rem 0.7rem;
		border-radius: 8px;
		border: 1px solid var(--pf-border);
		background: var(--pf-subtle);
		color: var(--pf-text);
		font-size: 0.76rem;
		font-weight: 600;
		cursor: pointer;
	}

	.pf-btn:hover {
		filter: brightness(1.1);
	}

	.pf-btn--primary {
		border-color: var(--pf-accent, #e11d48);
		background: color-mix(in srgb, var(--pf-accent, #e11d48) 84%, #0b0d14);
		color: #ffffff;
	}

	.pf-btn--good {
		border-color: rgba(52, 211, 153, 0.45);
		background: rgba(52, 211, 153, 0.14);
		color: #10b981;
	}

	.pf-btn--danger {
		border-color: rgba(248, 113, 113, 0.45);
		background: rgba(248, 113, 113, 0.12);
		color: #ef4444;
	}

	.pf-btn--keep {
		border-color: var(--pf-border);
		background: var(--pf-subtle);
		color: var(--pf-text);
	}

	.pf-btn--xs {
		padding: 0.22rem 0.5rem;
		font-size: 0.7rem;
	}

	.pf-embed-frame-wrap {
		background: #0a0a0d;
		height: 430px;
	}

	.pf-dock[data-theme='light'] .pf-embed-frame-wrap {
		background: #f8fafc;
	}

	.pf-embed-iframe {
		width: 100%;
		height: 100%;
		border: 0;
		display: block;
	}

	.pf-panel-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.55rem 0.9rem;
		border-top: 1px solid var(--pf-border);
		font-size: 0.74rem;
	}

	.pf-foot-note {
		color: var(--pf-muted);
	}

	.pf-analytics-link {
		color: var(--pf-accent, #fda4af);
		font-weight: 600;
		text-decoration: none;
	}

	.pf-analytics-link:hover {
		text-decoration: underline;
	}

	/* Native modal <dialog> per Modern Web Guidance */
	dialog.pf-conflict-dialog {
		--pf-bg: #12151f;
		--pf-text: #f4f5f7;
		--pf-muted: #cbd5e1;
		--pf-border: rgba(255, 255, 255, 0.16);
		--pf-subtle: rgba(255, 255, 255, 0.08);
		margin: auto;
		width: min(29rem, calc(100dvw - 1.5rem));
		padding: 0;
		border: 1px solid var(--pf-border);
		border-radius: 16px;
		background: var(--pf-bg);
		color: var(--pf-text);
		box-shadow: 0 28px 80px rgba(0, 0, 0, 0.7);
		color-scheme: dark;
	}

	dialog.pf-conflict-dialog[data-theme='dark'] {
		--pf-bg: rgba(16, 21, 34, 0.94);
		--pf-text: #eef2f7;
		--pf-muted: #94a3b8;
		--pf-border: rgba(255, 255, 255, 0.16);
		--pf-subtle: rgba(255, 255, 255, 0.08);
		backdrop-filter: blur(24px) saturate(1.4);
		-webkit-backdrop-filter: blur(24px) saturate(1.4);
		color-scheme: dark;
	}

	dialog.pf-conflict-dialog[data-theme='light'] {
		--pf-bg: #ffffff;
		--pf-text: #0f172a;
		--pf-muted: #475569;
		--pf-border: rgba(15, 23, 42, 0.16);
		--pf-subtle: rgba(15, 23, 42, 0.06);
		box-shadow: 0 24px 64px rgba(15, 23, 42, 0.2);
		color-scheme: light;
	}

	dialog.pf-conflict-dialog[data-theme='vice'] {
		--pf-bg: rgba(18, 12, 34, 0.96);
		--pf-text: #fbf7ff;
		--pf-muted: #cbbfe8;
		--pf-border: rgba(255, 61, 154, 0.42);
		--pf-subtle: rgba(255, 61, 154, 0.12);
		box-shadow: 0 28px 80px rgba(3, 1, 12, 0.86), 0 0 36px rgba(255, 61, 154, 0.22);
		backdrop-filter: blur(24px) saturate(1.4);
		-webkit-backdrop-filter: blur(24px) saturate(1.4);
		color-scheme: dark;
	}

	dialog.pf-conflict-dialog[data-theme='light']::backdrop {
		background: rgba(15, 23, 42, 0.34);
	}

	dialog.pf-conflict-dialog:modal {
		overscroll-behavior: contain;
	}

	dialog.pf-conflict-dialog::backdrop {
		background: rgba(5, 7, 12, 0.76);
		overflow: hidden;
		overscroll-behavior: contain;
	}

	.pf-conflict-body {
		padding: 1.25rem;
	}

	.pf-conflict-title {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 700;
		color: var(--pf-text);
	}

	.pf-conflict-desc {
		margin: 0.6rem 0 1.1rem;
		font-size: 0.88rem;
		line-height: 1.5;
		color: var(--pf-muted);
	}

	.pf-conflict-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
