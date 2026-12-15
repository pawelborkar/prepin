<script lang="ts">
	interface Props {
		text: string;
		label?: string;
	}

	let { text, label = 'About this section' }: Props = $props();

	const uid = $props.id();
	const tipId = `cr-section-tip-${uid}`;

	let wrapEl = $state<HTMLDivElement | undefined>(undefined);
	let open = $state(false);
	let pinnedByClick = $state(false);
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	function clearCloseTimer() {
		if (closeTimer !== undefined) {
			clearTimeout(closeTimer);
			closeTimer = undefined;
		}
	}

	function handlePointerEnter() {
		clearCloseTimer();
		open = true;
	}

	function handlePointerLeave() {
		if (pinnedByClick) return;
		clearCloseTimer();
		closeTimer = setTimeout(() => {
			open = false;
		}, 140);
	}

	function handleFocusIn() {
		clearCloseTimer();
		open = true;
	}

	function handleFocusOut(e: FocusEvent) {
		const next = e.relatedTarget as Node | null;
		if (next && wrapEl?.contains(next)) return;
		pinnedByClick = false;
		open = false;
	}

	function handleToggleClick() {
		clearCloseTimer();
		if (open && pinnedByClick) {
			pinnedByClick = false;
			open = false;
		} else {
			pinnedByClick = true;
			open = true;
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			e.stopPropagation();
			pinnedByClick = false;
			open = false;
		}
	}

	$effect(() => {
		if (!open || typeof document === 'undefined') return;
		const onDocPointerDown = (e: PointerEvent) => {
			if (wrapEl && !wrapEl.contains(e.target as Node)) {
				pinnedByClick = false;
				open = false;
			}
		};
		const onDocKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				pinnedByClick = false;
				open = false;
			}
		};
		document.addEventListener('pointerdown', onDocPointerDown);
		document.addEventListener('keydown', onDocKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onDocPointerDown);
			document.removeEventListener('keydown', onDocKeyDown);
		};
	});
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={wrapEl}
	class="cr-info-tip-wrap"
	onpointerenter={handlePointerEnter}
	onpointerleave={handlePointerLeave}
	onfocusin={handleFocusIn}
	onfocusout={handleFocusOut}
	onkeydown={handleKeyDown}
>
	<button
		type="button"
		class="cr-info-tip-btn"
		aria-label={label}
		aria-expanded={open}
		aria-controls={tipId}
		onclick={handleToggleClick}
	>
		<svg class="cr-info-tip-ico" viewBox="0 0 24 24" fill="none" aria-hidden="true">
			<circle cx="12" cy="12" r="9.25" stroke="currentColor" stroke-width="1.75" />
			<path
				d="M12 11v5.25M12 7.75h.01"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/>
		</svg>
	</button>

	<div
		id={tipId}
		role="tooltip"
		class="cr-info-tip-popover cr-glass"
		class:is-open={open}
	>
		<p class="cr-intro-copy">{text}</p>
	</div>
</div>

<style>
	.cr-info-tip-wrap {
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
	}

	.cr-info-tip-btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border-radius: 999px;
		border: 1px solid var(--cr-border);
		background: var(--cr-elevated);
		color: var(--cr-secondary);
		cursor: pointer;
		transition: border-color 150ms ease, color 150ms ease, background 150ms ease;
	}
	.cr-info-tip-btn::after {
		content: '';
		position: absolute;
		inset: -8px;
	}

	.cr-info-tip-btn:hover,
	.cr-info-tip-btn:focus-visible,
	.cr-info-tip-btn[aria-expanded='true'] {
		border-color: var(--cr-accent);
		color: var(--cr-text);
		background: var(--cr-selected, var(--cr-elevated));
	}

	.cr-info-tip-ico {
		width: 15px;
		height: 15px;
	}

	.cr-info-tip-popover {
		position: absolute;
		top: calc(100% + 8px);
		left: 0;
		z-index: 60;
		width: min(36rem, calc(100vw - 2rem));
		padding: 12px 14px;
		border-radius: 12px;
		border: 1px solid var(--cr-border-strong, var(--cr-border));
		background: var(--cr-elevated, rgba(22, 28, 42, 0.92));
		backdrop-filter: blur(22px) saturate(1.45);
		-webkit-backdrop-filter: blur(22px) saturate(1.45);
		box-shadow: var(--cr-shadow, 0 18px 42px rgba(1, 4, 9, 0.5));
		opacity: 0;
		visibility: hidden;
		pointer-events: none;
		transform: translateY(-4px);
		transition: opacity 140ms ease, transform 140ms ease, visibility 140ms ease;
	}

	:global(.cr-app[data-theme='light']) .cr-info-tip-popover {
		background: rgba(255, 255, 255, 0.97);
		border-color: rgba(15, 23, 42, 0.14);
		box-shadow: 0 16px 38px rgba(15, 23, 42, 0.16);
	}

	:global(.cr-app[data-theme='vice']) .cr-info-tip-popover {
		background: linear-gradient(160deg, rgba(24, 15, 48, 0.95) 0%, rgba(12, 7, 26, 0.98) 100%);
		border-color: rgba(255, 61, 154, 0.42);
		box-shadow: 0 20px 48px rgba(4, 2, 14, 0.8), 0 0 26px rgba(255, 61, 154, 0.18);
	}

	.cr-info-tip-popover.is-open {
		opacity: 1;
		visibility: visible;
		pointer-events: auto;
		transform: translateY(0);
	}

	.cr-info-tip-popover :global(.cr-intro-copy) {
		margin: 0;
	}
</style>
