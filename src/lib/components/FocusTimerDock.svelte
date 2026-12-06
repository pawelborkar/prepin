<script lang="ts">
	import { onMount } from 'svelte';
	import {
		formatFocusDuration,
		POMODORO_DASHBOARD_URL
	} from '$lib/focus/protocol';
	import { focusStore } from '$lib/stores/focus.svelte';

	let iframeEl = $state<HTMLIFrameElement | undefined>(undefined);
	let conflictDialogEl = $state<HTMLDialogElement | undefined>(undefined);
	let keepBtnEl = $state<HTMLButtonElement | undefined>(undefined);

	const active = $derived(focusStore.activeContext);
	const pending = $derived(focusStore.pendingContext);
	const elapsedLabel = $derived(formatFocusDuration(focusStore.elapsedMs));

	onMount(() => {
		focusStore.registerIframe(iframeEl ?? null);
		return () => focusStore.registerIframe(null);
	});

	$effect(() => {
		focusStore.registerIframe(iframeEl ?? null);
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
							<span class="pf-bridge-tag" title="Synced with pomodoro.in/embed">Synced</span>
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
						src={focusStore.initialEmbedUrl}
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
	aria-labelledby="pf-conflict-title"
	onclose={handleConflictClose}
	oncancel={handleConflictCancel}
>
	<div class="pf-conflict-body">
		<h1 id="pf-conflict-title" class="pf-conflict-title">A focus timer is already running</h1>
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
		position: fixed;
		right: 1rem;
		bottom: 1rem;
		z-index: 9990;
		font-family: var(--os-font-sans, system-ui, sans-serif);
	}

	.pf-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.32rem 0.4rem 0.32rem 0.65rem;
		border-radius: 999px;
		border: 1px solid rgba(244, 63, 94, 0.42);
		background: rgba(15, 18, 28, 0.94);
		color: #f8fafc;
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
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
		color: #cbd5e1;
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
		border: 1px solid rgba(255, 255, 255, 0.14);
		background: rgba(255, 255, 255, 0.06);
		color: #f8fafc;
		font-size: 0.72rem;
		cursor: pointer;
	}

	.pf-pill-action:hover {
		background: rgba(255, 255, 255, 0.14);
	}

	.pf-status-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 999px;
		background: #94a3b8;
		flex-shrink: 0;
	}

	.pf-status-dot.is-running {
		background: #fb7185;
		box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.24);
	}

	.pf-status-dot.is-running.is-break {
		background: #34d399;
		box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.24);
	}

	.pf-panel {
		width: min(24.5rem, calc(100vw - 1.5rem));
		border-radius: 18px;
		border: 1px solid rgba(255, 255, 255, 0.14);
		background: #12151f;
		color: #f4f5f7;
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
		overflow: hidden;
		display: flex;
		flex-direction: column;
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
		border-bottom: 1px solid rgba(255, 255, 255, 0.08);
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
		color: #94a3b8;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.pf-bridge-tag {
		padding: 0.05rem 0.35rem;
		border-radius: 999px;
		background: rgba(52, 211, 153, 0.15);
		color: #6ee7b7;
		font-size: 0.65rem;
		text-transform: none;
		letter-spacing: 0;
	}

	.pf-panel-title {
		margin-top: 0.2rem;
		font-size: 0.88rem;
		font-weight: 600;
		color: #f8fafc;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.pf-panel-head-btns {
		display: flex;
		gap: 0.3rem;
		flex-shrink: 0;
	}

	.pf-icon-btn {
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 8px;
		border: 1px solid rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.05);
		color: #cbd5e1;
		cursor: pointer;
		font-size: 0.95rem;
		line-height: 1;
	}

	.pf-icon-btn:hover {
		background: rgba(255, 255, 255, 0.12);
		color: #fff;
	}

	.pf-controls-bar {
		padding: 0.65rem 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		border-bottom: 1px solid rgba(255, 255, 255, 0.08);
		background: rgba(255, 255, 255, 0.02);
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
		border: 1px solid rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.04);
		color: #cbd5e1;
		font-size: 0.72rem;
		font-weight: 600;
		cursor: pointer;
	}

	.pf-preset-btn.is-selected {
		border-color: rgba(244, 63, 94, 0.55);
		background: rgba(244, 63, 94, 0.16);
		color: #fda4af;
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
		border: 1px solid rgba(255, 255, 255, 0.14);
		background: rgba(255, 255, 255, 0.06);
		color: #e2e8f0;
		font-size: 0.76rem;
		font-weight: 600;
		cursor: pointer;
	}

	.pf-btn:hover {
		background: rgba(255, 255, 255, 0.12);
	}

	.pf-btn--primary {
		border-color: rgba(244, 63, 94, 0.5);
		background: #e11d48;
		color: #fff;
	}

	.pf-btn--primary:hover {
		background: #be123c;
	}

	.pf-btn--good {
		border-color: rgba(52, 211, 153, 0.45);
		background: rgba(52, 211, 153, 0.14);
		color: #6ee7b7;
	}

	.pf-btn--danger {
		border-color: rgba(248, 113, 113, 0.45);
		background: rgba(248, 113, 113, 0.12);
		color: #fca5a5;
	}

	.pf-btn--keep {
		border-color: rgba(148, 163, 184, 0.35);
		background: rgba(148, 163, 184, 0.12);
		color: #f8fafc;
	}

	.pf-btn--xs {
		padding: 0.22rem 0.5rem;
		font-size: 0.7rem;
	}

	.pf-embed-frame-wrap {
		background: #0a0a0d;
		height: 430px;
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
		border-top: 1px solid rgba(255, 255, 255, 0.08);
		font-size: 0.74rem;
	}

	.pf-foot-note {
		color: #94a3b8;
	}

	.pf-analytics-link {
		color: #fda4af;
		font-weight: 600;
		text-decoration: none;
	}

	.pf-analytics-link:hover {
		text-decoration: underline;
	}

	/* Native modal <dialog> per Modern Web Guidance */
	dialog.pf-conflict-dialog {
		margin: auto;
		width: min(29rem, calc(100dvw - 1.5rem));
		padding: 0;
		border: 1px solid rgba(255, 255, 255, 0.16);
		border-radius: 16px;
		background: #12151f;
		color: #f4f5f7;
		box-shadow: 0 28px 80px rgba(0, 0, 0, 0.7);
		color-scheme: dark;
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
		color: #f8fafc;
	}

	.pf-conflict-desc {
		margin: 0.6rem 0 1.1rem;
		font-size: 0.88rem;
		line-height: 1.5;
		color: #cbd5e1;
	}

	.pf-conflict-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
