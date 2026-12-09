<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { page, updated } from '$app/state';
	import 'highlight.js/styles/github-dark.css';
	import '$lib/styles/shared-tools.css';
	import '$lib/styles/vice-theme.css';
	import FocusTimerDock from '$lib/components/FocusTimerDock.svelte';
	import CompanionStage from '$lib/components/vice/CompanionStage.svelte';
	import ViceHudOverlay from '$lib/components/vice/ViceHudOverlay.svelte';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { gamificationStore } from '$lib/stores/gamification.svelte';
	import { notionStore } from '$lib/stores/notion.svelte';
	import { syncStore } from '$lib/stores/sync.svelte';
	import { viceStore } from '$lib/stores/vice.svelte';

	let { children }: { children: Snippet } = $props();
	let viceHubMounted = $state(false);

	$effect(() => {
		if (viceStore.hubOpen) {
			viceHubMounted = true;
		}
	});

	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) {
			window.location.href = to.url.href;
		}
	});

	$effect(() => {
		viceStore.handleRouteVisit(page.url.pathname);
	});

	onMount(() => {
		focusStore.init();
		gamificationStore.init();
		viceStore.init();
		void syncStore.init().then(() => notionStore.init());

		const onGlobalKeyDown = (e: KeyboardEvent) => {
			if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'v' || e.key === 'V')) {
				e.preventDefault();
				viceStore.toggleCompanion();
			}
		};
		window.addEventListener('keydown', onGlobalKeyDown);

		const onVisibility = () => {
			if (document.visibilityState === 'hidden') {
				syncStore.flushIfDirty();
			} else if (document.visibilityState === 'visible') {
				syncStore.pullOnFocus();
			}
		};
		const onFocus = () => {
			syncStore.pullOnFocus();
		};
		const onOnline = () => {
			syncStore.flushIfDirty();
			syncStore.pullOnFocus();
		};
		const onPageHide = () => {
			syncStore.flushIfDirty();
		};

		const pollTimer = window.setInterval(() => {
			if (document.visibilityState === 'visible') {
				syncStore.pullOnFocus();
			}
		}, 20_000);

		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('focus', onFocus);
		window.addEventListener('online', onOnline);
		window.addEventListener('pagehide', onPageHide);

		return () => {
			focusStore.destroy();
			window.removeEventListener('keydown', onGlobalKeyDown);
			window.clearInterval(pollTimer);
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('focus', onFocus);
			window.removeEventListener('online', onOnline);
			window.removeEventListener('pagehide', onPageHide);
		};
	});
</script>

{@render children()}

<FocusTimerDock />
<ViceHudOverlay />
<CompanionStage />
{#if viceHubMounted}
	{#await import('$lib/components/vice/ViceHubDialog.svelte') then { default: ViceHubDialog }}
		<ViceHubDialog
			open={viceStore.hubOpen}
			initialTab={viceStore.hubTab}
			onClose={() => viceStore.closeHub()}
		/>
	{/await}
{/if}

{#if syncStore.toastMessage}
	<div
		class="os-sync-toast"
		class:os-sync-toast--error={syncStore.toastError}
		role="status"
		aria-live="polite"
	>
		<span>{syncStore.toastMessage}</span>
		<button type="button" onclick={() => syncStore.dismissToast()} aria-label="Dismiss notification">
			×
		</button>
	</div>
{/if}

<style>
	.os-sync-toast {
		position: fixed;
		right: 1rem;
		bottom: 1rem;
		z-index: 9999;
		display: inline-flex;
		align-items: center;
		gap: 0.65rem;
		max-width: min(26rem, calc(100vw - 2rem));
		padding: 0.65rem 0.9rem;
		border-radius: 12px;
		border: 1px solid rgba(88, 166, 255, 0.45);
		background: #161b22;
		color: #e6edf3;
		font-size: 0.84rem;
		box-shadow: 0 14px 36px rgba(1, 4, 9, 0.6);
	}

	.os-sync-toast--error {
		border-color: rgba(248, 113, 113, 0.55);
		color: #fecaca;
	}

	.os-sync-toast button {
		border: 0;
		background: transparent;
		color: inherit;
		font-size: 1.1rem;
		line-height: 1;
		cursor: pointer;
		opacity: 0.75;
		padding: 0.1rem 0.25rem;
	}

	.os-sync-toast button:hover {
		opacity: 1;
	}
</style>
