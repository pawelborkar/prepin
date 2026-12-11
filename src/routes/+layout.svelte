<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page, updated } from '$app/state';
	import 'highlight.js/styles/github-dark.css';
	import '$lib/styles/shared-tools.css';
	import '$lib/styles/vice-theme.css';
	import FocusTimerDock from '$lib/components/FocusTimerDock.svelte';
	import CompanionStage from '$lib/components/vice/CompanionStage.svelte';
	import ViceHudOverlay from '$lib/components/vice/ViceHudOverlay.svelte';
	import {
		initPostHog,
		syncAnalyticsSuperProperties,
		trackEvent,
		trackPageContext
	} from '$lib/analytics/posthog';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { gamificationStore } from '$lib/stores/gamification.svelte';
	import { notionStore } from '$lib/stores/notion.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { stopwatchStore } from '$lib/stores/stopwatch.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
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

	afterNavigate(({ to }) => {
		if (to?.url) {
			trackPageContext(to.url.pathname, {
				is_authenticated: Boolean(syncStore.user),
				due_count: studyStore.dueCount,
				enrolled_count: studyStore.enrolledCount,
				note_count: studyStore.noteCount
			});
		}
	});

	$effect(() => {
		syncAnalyticsSuperProperties({
			theme_preference: roadmapStore.themePreference,
			resolved_theme: roadmapStore.resolvedTheme,
			is_authenticated: Boolean(syncStore.user),
			auth_provider: syncStore.user?.provider ?? null,
			notion_connected: notionStore.connected,
			enrolled_cards_count: studyStore.enrolledCount,
			notes_count: studyStore.noteCount,
			completed_questions_count: roadmapStore.sidebarDone
		});
	});

	$effect(() => {
		viceStore.handleRouteVisit(page.url.pathname);
	});

	onMount(() => {
		initPostHog({ appVersion: '1.0.0' });
		focusStore.init();
		stopwatchStore.init();
		gamificationStore.init();
		viceStore.init();
		trackPageContext(window.location.pathname, {
			is_authenticated: Boolean(syncStore.user),
			due_count: studyStore.dueCount,
			enrolled_count: studyStore.enrolledCount,
			note_count: studyStore.noteCount
		});

		void Promise.all([
			studyStore.ensureLoaded(),
			focusStore.ensureLoaded(),
			syncStore.init().then(() => notionStore.init())
		]).then(() => {
			trackEvent('app_initialized', {
				is_authenticated: Boolean(syncStore.user),
				auth_provider: syncStore.user?.provider ?? null,
				enrolled_cards_count: studyStore.enrolledCount,
				due_cards_count: studyStore.dueCount,
				notes_count: studyStore.noteCount,
				completed_questions_count: roadmapStore.sidebarDone,
				focus_sessions_count: focusStore.focusSessionsOnly.length,
				total_focus_minutes: Math.round(focusStore.totalFocusMs / 60_000),
				shields_count: gamificationStore.ledger.shields,
				streak_days: gamificationStore.ledger.effectiveStreakDays,
				notion_connected: notionStore.connected,
				theme_preference: roadmapStore.themePreference
			});
		});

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
			stopwatchStore.destroy();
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
		right: max(1rem, env(safe-area-inset-right, 0px));
		bottom: max(1rem, env(safe-area-inset-bottom, 0px));
		z-index: 9999;
		display: inline-flex;
		align-items: center;
		gap: 0.65rem;
		max-width: min(26rem, calc(100dvw - 2rem));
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

	@media (max-width: 600px) {
		.os-sync-toast {
			left: max(0.75rem, env(safe-area-inset-left, 0px));
			right: max(0.75rem, env(safe-area-inset-right, 0px));
			bottom: max(0.75rem, env(safe-area-inset-bottom, 0px));
			max-width: none;
			justify-content: space-between;
		}
	}
</style>
