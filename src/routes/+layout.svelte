<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { page, updated } from '$app/state';
	import 'highlight.js/styles/github-dark.css';
	import '$lib/styles/shared-tools.css';
	import '$lib/styles/interview-questions.css';
	import '$lib/styles/vice-theme.css';
	import '$lib/styles/glass-theme.css';
	import FocusTimerDock from '$lib/components/FocusTimerDock.svelte';
	import CompanionStage from '$lib/components/vice/CompanionStage.svelte';
	import ViceHudOverlay from '$lib/components/vice/ViceHudOverlay.svelte';
	import {
		identifyUser,
		initPostHog,
		resolvePostHogConfig,
		syncAnalyticsSuperProperties,
		trackEvent,
		trackPageContext
	} from '$lib/analytics/posthog';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { appearanceStore } from '$lib/stores/appearance.svelte';
	import { dashboardGoalsStore } from '$lib/stores/dashboardGoals.svelte';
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
			if (!page.error) {
				roadmapStore.recordVisitedSection(to.url.pathname);
			}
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
		const user = syncStore.user;
		if (!user) return;
		identifyUser(user.id, {
			auth_provider: user.provider,
			runtime: resolvePostHogConfig().runtime,
			theme_preference: roadmapStore.themePreference,
			enrolled_cards_count: studyStore.enrolledCount,
			due_cards_count: studyStore.dueCount,
			notes_count: studyStore.noteCount,
			completed_questions_count: roadmapStore.sidebarDone,
			focus_sessions_count: focusStore.focusSessionsOnly.length,
			total_focus_minutes: Math.round(focusStore.totalFocusMs / 60_000),
			notion_connected: notionStore.connected,
			notion_has_target: Boolean(notionStore.connection?.targetDatabaseId),
			daily_review_floor: gamificationStore.contract.dailyReviewFloor,
			daily_solve_floor: gamificationStore.contract.dailySolveFloor,
			weekly_active_days_target: gamificationStore.contract.weeklyActiveDaysTarget,
			strict_calibration_mode: gamificationStore.contract.strictCalibrationMode,
			shields_count: gamificationStore.ledger.shields,
			streak_days: gamificationStore.ledger.effectiveStreakDays
		});
	});

	$effect(() => {
		if (typeof document === 'undefined') return;
		const theme = roadmapStore.resolvedTheme;
		document.documentElement.dataset.theme = theme;
		document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
		const themeColor = theme === 'light' ? '#f8fafc' : theme === 'vice' ? '#090614' : '#070a10';
		for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
			meta.content = themeColor;
		}
	});

	$effect(() => {
		viceStore.handleRouteVisit(page.url.pathname);
	});

	onMount(() => {
		initPostHog({ appVersion: '1.0.0' });
		appearanceStore.init();
		dashboardGoalsStore.init();
		roadmapStore.init();
		focusStore.init();
		stopwatchStore.init();
		gamificationStore.init();
		viceStore.init();
		const initialSectionTarget = roadmapStore.consumeInitialSectionRedirect(
			window.location.pathname,
			window.location.search,
			window.location.hash
		);
		if (initialSectionTarget) {
			void goto(initialSectionTarget, { replaceState: true });
		} else if (!page.error) {
			roadmapStore.recordVisitedSection(window.location.pathname);
		}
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
			gamificationStore.syncConsumedShieldTelemetry();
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
			if (
				roadmapStore.resolvedTheme === 'vice' &&
				e.altKey &&
				!e.ctrlKey &&
				!e.metaKey &&
				(e.key === 'v' || e.key === 'V')
			) {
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
{#if roadmapStore.resolvedTheme === 'vice'}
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
		border: 1px solid var(--cr-border-strong, rgba(96, 165, 250, 0.45));
		background: var(--cr-elevated, rgba(22, 28, 42, 0.92));
		backdrop-filter: blur(20px) saturate(1.4);
		-webkit-backdrop-filter: blur(20px) saturate(1.4);
		color: var(--cr-text, #eef2f7);
		font-size: 0.84rem;
		box-shadow: var(--cr-shadow, 0 14px 36px rgba(1, 4, 9, 0.6));
	}

	:global(html[data-theme='light']) .os-sync-toast {
		background: rgba(255, 255, 255, 0.96);
		border-color: rgba(37, 99, 235, 0.28);
		color: #0f172a;
		box-shadow: 0 14px 34px rgba(15, 23, 42, 0.16);
	}

	:global(html[data-theme='vice']) .os-sync-toast {
		background: linear-gradient(155deg, rgba(24, 15, 48, 0.95), rgba(13, 8, 26, 0.97));
		border-color: rgba(255, 61, 154, 0.48);
		color: #fbf7ff;
		box-shadow: 0 16px 40px rgba(4, 2, 14, 0.8), 0 0 24px rgba(255, 61, 154, 0.2);
	}

	.os-sync-toast--error {
		border-color: rgba(248, 113, 113, 0.55);
		color: #fecaca;
	}

	:global(html[data-theme='light']) .os-sync-toast--error {
		border-color: rgba(220, 38, 38, 0.4);
		color: #b91c1c;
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
