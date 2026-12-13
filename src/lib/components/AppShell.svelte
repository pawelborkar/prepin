<script lang="ts">
	import { onMount, tick, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import {
		isAnalyticsOptedOut,
		KEY_ANALYTICS_OPT_OUT,
		setAnalyticsOptOut,
		trackEvent
	} from '$lib/analytics/posthog';
	import type { NoteDrawerTarget } from '$lib/components/NotesDrawer.svelte';
	import {
		allQuestions,
		buildStarterDeckCandidates
	} from '$lib/data/interviewQuestions';
	import type { Track } from '$lib/data/types';
	import { DATA_STRUCTURE_ENTRIES, PATTERN_ENTRIES } from '$lib/seo/catalog';
	import { gamificationStore } from '$lib/stores/gamification.svelte';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { notionStore } from '$lib/stores/notion.svelte';
	import { roadmapStore, uniqueAllQuestions } from '$lib/stores/roadmap.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import { syncStore } from '$lib/stores/sync.svelte';
	import { viceStore } from '$lib/stores/vice.svelte';
	import { attachPopoverToggle } from '$lib/utils/popoverAnchor';
	import '$lib/styles/interview-questions.css';

	interface Props {
		activePath: string;
		breadcrumb?: Snippet;
		children: Snippet<
			[
				{
					openReviewDialog: (
						tab?: 'review' | 'deck' | 'stats',
						cardKey?: string | null
					) => void;
					openSyncDialog: () => void;
					openAccountabilityDialog: (tab?: 'contract' | 'peers') => void;
					openNotesDrawer: (target: NoteDrawerTarget) => void;
					activeNoteKey: string | null;
					rootEl: HTMLElement | undefined;
					scrollEl: HTMLElement | undefined;
				}
			]
		>;
		overlay?: Snippet;
		onRestored?: () => void;
		onScroll?: () => void;
	}

	let { activePath, breadcrumb, children, overlay, onRestored, onScroll }: Props = $props();

	let rootEl: HTMLElement | undefined = $state();
	let mainEl: HTMLElement | undefined = $state();
	let sidebarEl: HTMLElement | undefined = $state();
	let scrollerEl: HTMLDivElement | undefined = $state();
	let sheetEl: HTMLDivElement | undefined = $state();
	let scrollEl: HTMLElement | undefined = $state();
	let menuBtnEl: HTMLButtonElement | undefined = $state();
	let sidebarCloseBtnEl: HTMLButtonElement | undefined = $state();
	let moreBtnEl: HTMLButtonElement | undefined = $state();
	let moreMenuEl: HTMLDivElement | undefined = $state();
	let mobileSidebarOpen = $state(false);
	let drawerActive = $state(false);
	let isMobile = $state(false);
	let pendingRestoreFocus = true;
	let closeFallbackTimer: ReturnType<typeof setTimeout> | undefined;

	let reviewOpen = $state(false);
	let reviewMounted = $state(false);
	let reviewTab = $state<'review' | 'deck' | 'stats'>('review');
	let reviewFocusKey = $state<string | null>(null);

	let syncOpen = $state(false);
	let syncMounted = $state(false);

	let exportOpen = $state(false);
	let exportMounted = $state(false);

	let accountabilityOpen = $state(false);
	let accountabilityMounted = $state(false);
	let accountabilityTab = $state<'contract' | 'peers'>('contract');
	let analyticsOptedOut = $state(false);

	let notesDrawerOpen = $state(false);
	let notesDrawerMounted = $state(false);
	let notesDrawerTarget = $state<NoteDrawerTarget | null>(null);

	let avatarFailed = $state(false);
	$effect(() => {
		void syncStore.user?.avatar_url;
		avatarFailed = false;
	});

	let promptedNotionSetup = false;
	$effect(() => {
		if (notionStore.needsTargetSetup && !promptedNotionSetup) {
			promptedNotionSetup = true;
			openSyncDialog();
		}
	});

	function avatarInitial(login: string, name?: string): string {
		const ch = (name || login || '?').trim().charAt(0);
		return ch ? ch.toUpperCase() : '?';
	}

	let lastActivePath = untrack(() => activePath);
	$effect(() => {
		if (activePath !== lastActivePath) {
			lastActivePath = activePath;
			notesDrawerOpen = false;
			closeMoreMenu();
		}
	});

	const currentPath = $derived(page.url.pathname || activePath);
	const showTopicOverview = $derived(
		!currentPath.startsWith('/questions/') &&
			!['/about', '/privacy', '/terms', '/dashboard', '/notes'].includes(currentPath)
	);

	function closeMoreMenu() {
		if (moreMenuEl?.matches(':popover-open')) {
			moreMenuEl.hidePopover();
		}
	}

	const starterCandidates = buildStarterDeckCandidates();

	export function openReviewDialog(
		tab: 'review' | 'deck' | 'stats' = 'review',
		cardKey: string | null = null
	) {
		reviewMounted = true;
		reviewTab = tab;
		reviewFocusKey = cardKey;
		reviewOpen = true;
		trackEvent('review_dialog_opened', {
			initial_tab: tab,
			has_focus_card: Boolean(cardKey),
			due_count: studyStore.dueCount,
			enrolled_count: studyStore.enrolledCount
		});
	}

	export function openSyncDialog() {
		syncMounted = true;
		syncOpen = true;
		trackEvent('sync_dialog_opened', {
			is_authenticated: Boolean(syncStore.user),
			notion_connected: notionStore.connected
		});
	}

	export function openExportDialog() {
		exportMounted = true;
		exportOpen = true;
		trackEvent('export_dialog_opened', {
			notes_count: studyStore.noteCount,
			cards_count: studyStore.enrolledCount
		});
	}

	export function openAccountabilityDialog(tab: 'contract' | 'peers' = 'contract') {
		accountabilityMounted = true;
		accountabilityTab = tab;
		accountabilityOpen = true;
		trackEvent('accountability_dialog_opened', {
			initial_tab: tab,
			shields: gamificationStore.ledger.shields,
			streak_days: gamificationStore.ledger.effectiveStreakDays
		});
	}

	export function openNotesDrawer(target: NoteDrawerTarget) {
		if (notesDrawerOpen && notesDrawerTarget?.noteKey === target.noteKey) {
			notesDrawerOpen = false;
			return;
		}
		notesDrawerMounted = true;
		notesDrawerTarget = target;
		notesDrawerOpen = true;
		trackEvent('notes_drawer_opened', {
			note_key: target.noteKey,
			scope: target.scope,
			page: target.page,
			has_existing_content: studyStore.hasNote(target.noteKey)
		});
	}

	function handleExportClick() {
		if (isMobile && drawerActive) finalizeDrawerClose(false);
		openExportDialog();
	}

	function toggleAnalyticsOptOut() {
		const nextOptOut = !analyticsOptedOut;
		setAnalyticsOptOut(nextOptOut);
		analyticsOptedOut = nextOptOut;
		roadmapStore.showToast(nextOptOut ? 'Usage analytics paused' : 'Usage analytics enabled');
	}

	function isDsaCategory(cat: string) {
		return cat === 'all-dsa' || cat === 'dsa' || cat === 'blind75' || cat === 'neetcode150';
	}

	function listStats(cat: string, targetTrack: Track = 'short') {
		const items = allQuestions.filter((i) => i.track === targetTrack && i.category === cat);
		const done = items.filter((i) => roadmapStore.isChecked(i)).length;
		return { done, total: items.length };
	}

	const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);
	const overviewPct = $derived(pct(roadmapStore.sidebarDone, uniqueAllQuestions.length));

	const uniqueDsaItems = (() => {
		const seen = new Set<string>();
		const res: typeof allQuestions = [];
		for (const item of allQuestions) {
			if (item.track !== 'short' || !isDsaCategory(item.category) || seen.has(item.pKey)) continue;
			seen.add(item.pKey);
			res.push(item);
		}
		return res;
	})();

	const shortFrontendCount = allQuestions.filter(
		(i) => i.track === 'short' && !isDsaCategory(i.category)
	).length;
	const navCounts = $derived({
		allDsa: {
			done: uniqueDsaItems.filter((i) => roadmapStore.isChecked(i)).length,
			total: uniqueDsaItems.length
		},
		python: listStats('python', 'long'),
		database: listStats('database', 'long'),
		ai: listStats('ai', 'long'),
		systems: listStats('systems', 'long'),
		blind75: listStats('blind75', 'short'),
		neetcode150: listStats('neetcode150', 'short'),
		dsa: listStats('dsa', 'short')
	});

	const patternHubCount = PATTERN_ENTRIES.filter((p) => p.indexable).length;
	const dsHubCount = DATA_STRUCTURE_ENTRIES.length;
	const moreMenuActive = $derived(
		activePath.startsWith('/questions') ||
			activePath.startsWith('/patterns') ||
			activePath.startsWith('/data-structures')
	);

	$effect(() => {
		if (typeof document === 'undefined') return;
		const theme = roadmapStore.resolvedTheme;
		document.documentElement.dataset.theme = theme;
		document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
	});

	onMount(() => {
		analyticsOptedOut = isAnalyticsOptedOut();
		const onStorageOptOut = (e: StorageEvent) => {
			if (e.key === KEY_ANALYTICS_OPT_OUT) {
				analyticsOptedOut = isAnalyticsOptedOut();
			}
		};
		window.addEventListener('storage', onStorageOptOut);
		roadmapStore.init();
		gamificationStore.init();
		void studyStore.ensureLoaded().then(async () => {
			await studyStore.seedStarterDeck(starterCandidates, 10);
		});

		const mqMob = window.matchMedia?.('(max-width: 768px)');
		if (mqMob) {
			isMobile = mqMob.matches;
			mqMob.addEventListener?.('change', (e) => {
				isMobile = e.matches;
				if (!e.matches) finalizeDrawerClose(false);
			});
		}

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && isMobile && drawerActive) {
				closeMobileSidebar(true);
			}
		};
		window.addEventListener('keydown', onKeyDown);

		// Fallback scroll listener for backdrop opacity when scroll-driven animations aren't supported
		const supportsScrollTimeline =
			typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: scroll()');
		const handleDrawerScroll = () => {
			if (!isMobile || !drawerActive || !scrollerEl || !sheetEl || !rootEl) return;
			const w = sheetEl.offsetWidth || 1;
			const ratio = Math.max(0, Math.min(1, 1 - scrollerEl.scrollLeft / w));
			rootEl.style.setProperty('--drawer-backdrop', ratio.toFixed(3));
		};
		if (!supportsScrollTimeline && scrollerEl) {
			scrollerEl.addEventListener('scroll', handleDrawerScroll, { passive: true });
		}

		// IntersectionObserver detects when the swipeable drawer sheet has fully opened or closed
		let observer: IntersectionObserver | undefined;
		if (typeof IntersectionObserver !== 'undefined' && sidebarEl && sheetEl) {
			const visibleThreshold = 1 / Math.max(window.innerWidth, 320);
			observer = new IntersectionObserver(
				(entries) => {
					if (!isMobile || !drawerActive) return;
					const entry = entries.at(-1);
					if (!entry) return;
					if (entry.intersectionRatio < visibleThreshold && mobileSidebarOpen) {
						finalizeDrawerClose(pendingRestoreFocus);
					} else if (entry.intersectionRatio >= 0.99 && !mobileSidebarOpen) {
						mobileSidebarOpen = true;
					}
				},
				{ root: sidebarEl, threshold: [visibleThreshold, 0.99] }
			);
			observer.observe(sheetEl);
		}

		const detachMorePopover = attachPopoverToggle(moreMenuEl, moreBtnEl, { align: 'end' });

		return () => {
			detachMorePopover();
			window.removeEventListener('storage', onStorageOptOut);
			clearTimeout(closeFallbackTimer);
			window.removeEventListener('keydown', onKeyDown);
			if (!supportsScrollTimeline && scrollerEl) {
				scrollerEl.removeEventListener('scroll', handleDrawerScroll);
			}
			observer?.disconnect();
			if (mainEl && 'inert' in mainEl) mainEl.inert = false;
			document.documentElement.classList.remove('cr-drawer-lock');
		};
	});

	function setPageInert(inert: boolean) {
		if (mainEl && 'inert' in mainEl) {
			mainEl.inert = inert;
		}
		document.documentElement.classList.toggle('cr-drawer-lock', inert);
	}

	function finalizeDrawerClose(restoreFocus: boolean) {
		clearTimeout(closeFallbackTimer);
		if (!drawerActive && !mobileSidebarOpen) return;
		drawerActive = false;
		mobileSidebarOpen = false;
		setPageInert(false);
		rootEl?.style.removeProperty('--drawer-backdrop');
		if (restoreFocus) {
			queueMicrotask(() => menuBtnEl?.focus({ preventScroll: true }));
		}
	}

	async function openMobileSidebar() {
		if (drawerActive) return;
		clearTimeout(closeFallbackTimer);
		drawerActive = true;
		mobileSidebarOpen = true;
		setPageInert(true);
		await tick();
		if (!drawerActive || !scrollerEl) return;

		if (
			!CSS.supports?.('scroll-initial-target', 'nearest') ||
			scrollerEl.scrollLeft < scrollerEl.offsetWidth - 2
		) {
			scrollerEl.scrollTo({ left: scrollerEl.offsetWidth, behavior: 'instant' });
			await new Promise<void>((r) =>
				requestAnimationFrame(() => requestAnimationFrame(() => r()))
			);
		}
		if (!drawerActive || !scrollerEl) return;

		if (!CSS.supports?.('animation-timeline: scroll()') && rootEl) {
			rootEl.style.setProperty('--drawer-backdrop', '1');
		}
		scrollerEl.scrollTo({ left: 0, behavior: 'auto' });
		sidebarCloseBtnEl?.focus({ preventScroll: true });
	}

	function closeMobileSidebar(restoreFocus = true, instant = false) {
		if (!drawerActive) return;
		pendingRestoreFocus = restoreFocus;
		const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		if (instant || reducedMotion || !scrollerEl) {
			finalizeDrawerClose(restoreFocus);
			return;
		}
		scrollerEl.scrollTo({ left: scrollerEl.offsetWidth, behavior: 'auto' });
		clearTimeout(closeFallbackTimer);
		closeFallbackTimer = setTimeout(() => {
			if (drawerActive) finalizeDrawerClose(pendingRestoreFocus);
		}, 420);
	}

	function toggleSidebar() {
		if (isMobile) {
			if (drawerActive) {
				closeMobileSidebar(true);
				trackEvent('sidebar_toggled', { mobile_open: false, device_type: 'mobile' });
			} else {
				void openMobileSidebar();
				trackEvent('sidebar_toggled', { mobile_open: true, device_type: 'mobile' });
			}
		} else {
			roadmapStore.setDesktopSidebarCollapsed(!roadmapStore.desktopSidebarCollapsed);
		}
	}

	function handleNavClick() {
		window.scrollTo({ top: 0, behavior: 'instant' });
		if (isMobile && drawerActive) {
			finalizeDrawerClose(false);
		}
	}
</script>

<div
	class="cr-app"
	id="cr-app"
	bind:this={rootEl}
	data-theme={roadmapStore.resolvedTheme}
	data-layout="standalone"
	data-sidebar-open={String(isMobile && mobileSidebarOpen)}
	data-drawer-active={String(isMobile && drawerActive)}
	data-sidebar-collapsed={String(!isMobile && roadmapStore.desktopSidebarCollapsed)}
>
	<a class="cr-skip-link" href="#cr-title">Skip to main content</a>
	<svg class="cr-svg-defs" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"
		><defs>
			<symbol id="cr-i-code" viewBox="0 0 24 24"
				><path d="m8 17-5-5 5-5m8 0 5 5-5 5m-5 4 2-18" /></symbol
			>
			<symbol id="cr-i-grid" viewBox="0 0 24 24"
				><rect x="3" y="3" width="7" height="7" rx="2" /><rect
					x="14"
					y="3"
					width="7"
					height="7"
					rx="2"
				/><rect x="3" y="14" width="7" height="7" rx="2" /><rect
					x="14"
					y="14"
					width="7"
					height="7"
					rx="2"
				/></symbol
			>
			<symbol id="cr-i-layers" viewBox="0 0 24 24"
				><path d="m12 2 9 5-9 5-9-5 9-5Zm-9 10 9 5 9-5M3 17l9 5 9-5" /></symbol
			>
			<symbol id="cr-i-terminal" viewBox="0 0 24 24"
				><rect x="2" y="3" width="20" height="18" rx="3" /><path d="m6 8 4 4-4 4m7 0h5" /></symbol
			>
			<symbol id="cr-i-book" viewBox="0 0 24 24"
				><path
					d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"
				/></symbol
			>
			<symbol id="cr-i-activity" viewBox="0 0 24 24"
				><path d="M3 12h4l3-8 4 16 3-8h4" /></symbol
			>
			<symbol id="cr-i-chevron" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></symbol>
			<symbol id="cr-i-search" viewBox="0 0 24 24"
				><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></symbol
			>
			<symbol id="cr-i-check" viewBox="0 0 24 24"><path d="m5 12 5 5L20 7" /></symbol>
			<symbol id="cr-i-note" viewBox="0 0 24 24"
				><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" /></symbol
			>
			<symbol id="cr-i-sidebar" viewBox="0 0 24 24"
				><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></symbol
			>
			<symbol id="cr-i-close" viewBox="0 0 24 24"
				><path d="M18 6 6 18M6 6l12 12" /></symbol
			>
			<symbol id="cr-i-sun" viewBox="0 0 24 24"
				><circle cx="12" cy="12" r="4" /><path
					d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"
				/></symbol
			>
			<symbol id="cr-i-moon" viewBox="0 0 24 24"
				><path d="M20.9 13.1A9 9 0 0 1 10.9 3.1 9 9 0 1 0 20.9 13.1Z" /></symbol
			>
			<symbol id="cr-i-monitor" viewBox="0 0 24 24"
				><rect x="2" y="3" width="20" height="15" rx="3" /><path d="M8 22h8m-4-4v4" /></symbol
			>
			<symbol id="cr-i-export" viewBox="0 0 24 24"
				><path d="M12 16V2m-5 5 5-5 5 5M4 14v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" /></symbol
			>
			<symbol id="cr-i-arrow" viewBox="0 0 24 24"
				><path d="M5 12h14m-6-6 6 6-6 6" /></symbol
			>
			<symbol id="cr-i-external" viewBox="0 0 24 24"
				><path
					d="M14 4h6v6M10 14 20 4M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5"
				/></symbol
			>
			<symbol id="cr-i-target" viewBox="0 0 24 24"
				><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle
					cx="12"
					cy="12"
					r="1"
				/></symbol
			>
			<symbol id="cr-i-cards" viewBox="0 0 24 24"
				><rect x="4" y="6" width="14" height="14" rx="2.5" /><path
					d="M8 6V4.5A2.5 2.5 0 0 1 10.5 2H19a2 2 0 0 1 2 2v11.5a2.5 2.5 0 0 1-2.5 2.5H18"
				/></symbol
			>
			<symbol id="cr-i-sync" viewBox="0 0 24 24"
				><path d="M21 12a9 9 0 0 0-15.5-6.3L3 8m0-5v5h5m-5 4a9 9 0 0 0 15.5 6.3L21 16m0 5v-5h-5" /></symbol
			>
			<symbol id="cr-i-user" viewBox="0 0 24 24"
				><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></symbol
			>
			<symbol id="cr-i-timer" viewBox="0 0 24 24"
				><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></symbol
			>
			<symbol id="cr-i-vice" viewBox="0 0 24 24"
				><path d="M12 3l2.6 5.4L20.5 9.3l-4.2 4.1 1 5.8L12 16.4l-5.3 2.8 1-5.8L3.5 9.3l5.9-.9L12 3Z" /></symbol
			>
			<symbol id="cr-i-more" viewBox="0 0 24 24"
				><circle cx="5" cy="12" r="1.25" /><circle cx="12" cy="12" r="1.25" /><circle cx="19" cy="12" r="1.25" /></symbol
			>
			<symbol id="cr-i-shield" viewBox="0 0 24 24"
				><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /></symbol
			>
		</defs></svg>

	<div class="cr-drawer-backdrop" aria-hidden="true"></div>

	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<aside
		bind:this={sidebarEl}
		class="cr-sidebar"
		id="cr-sidebar"
		role={isMobile ? 'dialog' : undefined}
		aria-modal={isMobile && drawerActive ? 'true' : undefined}
		aria-label="Roadmap navigation"
		inert={(isMobile && !drawerActive) || (!isMobile && roadmapStore.desktopSidebarCollapsed)}
		onclick={(e) => {
			if (isMobile && drawerActive && sheetEl && !sheetEl.contains(e.target as Node)) {
				closeMobileSidebar(true);
			}
		}}
	>
		<div class="cr-drawer-scroller" bind:this={scrollerEl}>
			<div class="cr-drawer-sheet" bind:this={sheetEl}>
				<div class="cr-sidebar-scroll">
					<div class="cr-brand">
						<a href="/" class="cr-brand-link" onclick={handleNavClick}>
							<span class="cr-brand-logo">
								<img src="/favicon.svg" alt="" width="34" height="34" aria-hidden="true" />
							</span>
							<span class="cr-brand-title">Prepin</span>
						</a>
						<button
							bind:this={sidebarCloseBtnEl}
							type="button"
							class="cr-icon-btn cr-sidebar-close"
							aria-label="Close sidebar"
							onclick={() => closeMobileSidebar(true)}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-close" /></svg>
						</button>
					</div>

					<div class="cr-nav-label">Overview</div>
					<nav class="cr-nav" aria-label="Progress overview">
						<a
							href="/dashboard"
							class="cr-nav-item cr-nav-progress"
							aria-current={activePath === '/dashboard' ? 'page' : undefined}
							aria-label={`Progress Dashboard (${overviewPct}%)`}
							title="Progress Dashboard"
							onclick={handleNavClick}
						>
							<span class="cr-progress" aria-hidden="true">
								<span style="width:{overviewPct}%"></span>
							</span>
							<span class="cr-nav-progress-pct">{overviewPct}%</span>
						</a>
						<a
							href="/notes"
							class="cr-nav-item"
							aria-current={activePath === '/notes' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-note" /></svg> Notes Hub
							{#if studyStore.noteCount > 0}
								<span class="cr-trailing">{studyStore.noteCount}</span>
							{/if}
						</a>
					</nav>

					<div class="cr-nav-label">DSA</div>
					<nav class="cr-nav" aria-label="DSA problem lists">
						<a
							href="/"
							class="cr-nav-item"
							aria-current={activePath === '/' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-grid" /></svg> All DSA
							<span class="cr-trailing">{navCounts.allDsa.done}/{navCounts.allDsa.total}</span>
						</a>
						<a
							href="/blind-75"
							class="cr-nav-item"
							aria-current={activePath === '/blind-75' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-target" /></svg> Blind 75
							<span class="cr-trailing">{navCounts.blind75.done}/{navCounts.blind75.total}</span>
						</a>
						<a
							href="/neetcode-150"
							class="cr-nav-item"
							aria-current={activePath === '/neetcode-150' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-layers" /></svg> NeetCode 150
							<span class="cr-trailing"
								>{navCounts.neetcode150.done}/{navCounts.neetcode150.total}</span
							>
						</a>
						<a
							href="/dsa"
							class="cr-nav-item"
							aria-current={activePath === '/dsa' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-book" /></svg> MeetAPro FG 300
							<span class="cr-trailing">{navCounts.dsa.done}/{navCounts.dsa.total}</span>
						</a>
						<a
							href="/patterns"
							class="cr-nav-item"
							aria-current={activePath.startsWith('/patterns') ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-activity" /></svg> Patterns &amp; Algos
							<span class="cr-trailing">{patternHubCount}</span>
						</a>
						<a
							href="/data-structures"
							class="cr-nav-item"
							aria-current={activePath.startsWith('/data-structures') ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-grid" /></svg> Data Structures
							<span class="cr-trailing">{dsHubCount}</span>
						</a>
					</nav>

					<div class="cr-nav-label">Frontend</div>
					<nav class="cr-nav" aria-label="Frontend interview categories">
						<a
							href="/frontend"
							class="cr-nav-item"
							aria-current={activePath === '/frontend' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-grid" /></svg> All frontend
							<span class="cr-trailing">{shortFrontendCount}</span>
						</a>
						<a
							href="/javascript"
							class="cr-nav-item"
							aria-current={activePath === '/javascript' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-code" /></svg> JavaScript
						</a>
						<a
							href="/react"
							class="cr-nav-item"
							aria-current={activePath === '/react' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-layers" /></svg> React
						</a>
						<a
							href="/machine-coding"
							class="cr-nav-item"
							aria-current={activePath === '/machine-coding' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-terminal" /></svg> Machine coding
						</a>
					</nav>

					<div class="cr-nav-label">Backend (80/20 Long-Term)</div>
					<nav class="cr-nav" aria-label="Backend interview categories">
						<a
							href="/python"
							class="cr-nav-item"
							aria-current={activePath === '/python' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-code" /></svg> Python &amp; FastAPI
							<span class="cr-trailing">{navCounts.python.done}/{navCounts.python.total}</span>
						</a>
						<a
							href="/postgresql-redis"
							class="cr-nav-item"
							aria-current={activePath === '/postgresql-redis' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-grid" /></svg> PostgreSQL &amp; Redis
							<span class="cr-trailing">{navCounts.database.done}/{navCounts.database.total}</span>
						</a>
					</nav>

					<div class="cr-nav-label">AI</div>
					<nav class="cr-nav" aria-label="AI interview categories">
						<a
							href="/applied-ai"
							class="cr-nav-item"
							aria-current={activePath === '/applied-ai' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-activity" /></svg> Applied AI &amp; RAG
							<span class="cr-trailing">{navCounts.ai.done}/{navCounts.ai.total}</span>
						</a>
					</nav>

					<div class="cr-nav-label">System Design &amp; Index</div>
					<nav class="cr-nav" aria-label="System design and directory">
						<a
							href="/system-design"
							class="cr-nav-item"
							aria-current={activePath === '/system-design' ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-layers" /></svg> Architecture &amp; scale
							<span class="cr-trailing">{navCounts.systems.done}/{navCounts.systems.total}</span>
						</a>
						<a
							href="/questions"
							class="cr-nav-item"
							aria-current={activePath.startsWith('/questions') ? 'page' : undefined}
							onclick={handleNavClick}
						>
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-book" /></svg> All Questions
							<span class="cr-trailing">{uniqueAllQuestions.length}</span>
						</a>
					</nav>

					<div class="cr-side-foot">
						<button
							type="button"
							class="cr-nav-item cr-side-export"
							onclick={() => {
								if (isMobile && drawerActive) closeMobileSidebar(false, true);
								viceStore.openHub('heist');
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-vice" /></svg>
							<span>Vice Crew &amp; Heists</span>
							<span class="cr-trailing">★{viceStore.snapshot.heatStars}</span>
						</button>
						<button
							type="button"
							class="cr-nav-item cr-side-export"
							onclick={() => {
								if (isMobile && drawerActive) closeMobileSidebar(false, true);
								openAccountabilityDialog('contract');
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-target" /></svg>
							<span>Contract &amp; Pacts</span>
							<span class="cr-trailing">{gamificationStore.ledger.shields}/{gamificationStore.ledger.maxShields} 🛡</span>
						</button>
						<button
							type="button"
							class="cr-nav-item cr-side-export"
							onclick={handleExportClick}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-export" /></svg>
							<span>Export &amp; Restore</span>
						</button>
						<button
							type="button"
							class="cr-nav-item cr-side-export"
							role="switch"
							aria-checked={!analyticsOptedOut}
							title={analyticsOptedOut
								? 'Usage analytics paused on this device — click to enable'
								: 'First-party usage analytics active — click to opt out'}
							onclick={toggleAnalyticsOptOut}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-shield" /></svg>
							<span>Usage Analytics</span>
							<span class="cr-trailing">{analyticsOptedOut ? 'Off' : 'On'}</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	</aside>

	<div class="cr-sidebar-toggle-rail">
		<button
			class="cr-icon-btn cr-menu cr-menu--rail"
			type="button"
			aria-label={roadmapStore.desktopSidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
			aria-expanded={!roadmapStore.desktopSidebarCollapsed}
			aria-controls="cr-sidebar"
			title={roadmapStore.desktopSidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
			onclick={toggleSidebar}
		>
			<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-sidebar" /></svg>
		</button>
	</div>

	<main class="cr-main" bind:this={mainEl}>
		<header class="cr-toolbar">
			<div class="cr-toolbar-left">
				<button
					bind:this={menuBtnEl}
					class="cr-icon-btn cr-menu cr-menu--toolbar"
					type="button"
					aria-label={drawerActive ? 'Hide sidebar' : 'Show sidebar'}
					aria-expanded={drawerActive}
					aria-controls="cr-sidebar"
					onclick={toggleSidebar}
				>
					<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-sidebar" /></svg>
				</button>
				{#if roadmapStore.desktopSidebarCollapsed && !isMobile}
					<a href="/" class="cr-toolbar-brand" onclick={handleNavClick}>
						<img src="/favicon.svg" alt="" width="22" height="22" aria-hidden="true" />
						<span>Prepin</span>
					</a>
				{/if}
				{#if breadcrumb}
					{@render breadcrumb()}
				{/if}
			</div>

			<nav class="cr-toolbar-nav" aria-label="Primary sections">
				<button
					type="button"
					class="cr-nav-pill cr-nav-pill--focus"
					class:is-running={focusStore.isActive}
					class:has-session={focusStore.hasActiveOrPausedWork}
					onclick={() => focusStore.toggleDockExpanded()}
					aria-label={focusStore.hasActiveOrPausedWork
						? `Focus Timer — ${focusStore.formattedRemaining} on ${focusStore.activeContext?.taskLabel ?? 'session'}`
						: 'Open Pomodoro.in Focus Timer'}
					title={focusStore.hasActiveOrPausedWork
						? `${focusStore.activeContext?.topicLabel ?? 'Focus'}: ${focusStore.activeContext?.taskLabel ?? ''}`
						: 'Open Pomodoro.in Focus Timer'}
				>
					<svg class="cr-ico cr-ico--sm cr-ico--focus" aria-hidden="true"><use href="#cr-i-timer" /></svg>
					{#if focusStore.hasActiveOrPausedWork}
						<span class="cr-focus-time">{focusStore.formattedRemaining}</span>
					{:else}
						<span class="cr-nav-pill-label">Focus</span>
					{/if}
				</button>
				<button
					type="button"
					class="cr-nav-pill"
					onclick={() => openReviewDialog('review')}
					aria-label={`Daily Review (${studyStore.dueCount} due)`}
					title="Open Daily Review flashcards"
				>
					<svg class="cr-ico cr-ico--sm cr-nav-pill-ico" aria-hidden="true"><use href="#cr-i-cards" /></svg>
					<span class="cr-nav-pill-label">Daily Review</span>
					{#if studyStore.dueCount > 0}
						<span class="cr-nav-pill-count">{studyStore.dueCount}</span>
					{/if}
				</button>
				<a
					href="/notes"
					class="cr-nav-pill"
					aria-current={activePath === '/notes' ? 'page' : undefined}
					onclick={handleNavClick}
					aria-label={`Notes Hub (${studyStore.noteCount} saved)`}
					title="Open Notes Hub — view and edit all notes"
				>
					<svg class="cr-ico cr-ico--sm cr-nav-pill-ico" aria-hidden="true"><use href="#cr-i-note" /></svg>
					<span class="cr-nav-pill-label">Notes</span>
					{#if studyStore.noteCount > 0}
						<span class="cr-nav-pill-count">{studyStore.noteCount}</span>
					{/if}
				</a>
				<a
					href="/dashboard"
					class="cr-nav-pill"
					aria-current={activePath === '/dashboard' ? 'page' : undefined}
					onclick={handleNavClick}
					aria-label="Progress Dashboard"
					title="Progress Dashboard"
				>
					<svg class="cr-ico cr-ico--sm cr-nav-pill-ico" aria-hidden="true"><use href="#cr-i-activity" /></svg>
					<span class="cr-nav-pill-label">Dashboard</span>
				</a>
			</nav>

			<div class="cr-toolbar-right">
				<button
					type="button"
					class="cr-btn cr-btn--sm"
					aria-haspopup="dialog"
					aria-expanded={viceStore.hubOpen}
					onclick={() => viceStore.toggleHub('heist')}
					title="Vice City Command Hub"
					aria-label="Vice City Command Hub"
				>
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-vice" /></svg>
					<span class="cr-btn-label">Vice</span>
				</button>
				<button
					bind:this={moreBtnEl}
					type="button"
					class="cr-btn cr-btn--sm cr-btn--more"
					class:is-active={moreMenuActive}
					popovertarget="cr-navbar-more"
					popovertargetaction="toggle"
					aria-controls="cr-navbar-more"
					aria-expanded="false"
					title="More sections & appearance"
					aria-label="More sections and settings"
				>
					<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-more" /></svg>
					<span class="cr-btn-label">More</span>
				</button>
				<div
					bind:this={moreMenuEl}
					id="cr-navbar-more"
					class="cr-toolbar-popover"
					popover="auto"
					aria-label="More navigation and settings"
				>
					<div class="cr-pop-head">Explore</div>
					<nav class="cr-pop-list" aria-label="More sections">
						<a
							href="/questions"
							class="cr-pop-item"
							aria-current={activePath === '/questions' ? 'page' : undefined}
							onclick={() => {
								closeMoreMenu();
								handleNavClick();
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-book" /></svg>
							<span>All Questions</span>
							<span class="cr-pop-meta">{uniqueAllQuestions.length}</span>
						</a>
						<a
							href="/patterns"
							class="cr-pop-item"
							aria-current={activePath.startsWith('/patterns') ? 'page' : undefined}
							onclick={() => {
								closeMoreMenu();
								handleNavClick();
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-activity" /></svg>
							<span>DSA Patterns</span>
							<span class="cr-pop-meta">{patternHubCount}</span>
						</a>
						<a
							href="/data-structures"
							class="cr-pop-item"
							aria-current={activePath.startsWith('/data-structures') ? 'page' : undefined}
							onclick={() => {
								closeMoreMenu();
								handleNavClick();
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-grid" /></svg>
							<span>Data Structures</span>
							<span class="cr-pop-meta">{dsHubCount}</span>
						</a>
					</nav>

					<div class="cr-pop-sep"></div>
					<div class="cr-pop-head">Tools</div>
					<div class="cr-pop-list">
						<button
							type="button"
							class="cr-pop-item"
							onclick={() => {
								closeMoreMenu();
								openAccountabilityDialog('contract');
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-target" /></svg>
							<span>Contract &amp; Pacts</span>
							<span class="cr-pop-meta">{gamificationStore.ledger.shields}/{gamificationStore.ledger.maxShields}</span>
						</button>
						<button
							type="button"
							class="cr-pop-item"
							onclick={() => {
								closeMoreMenu();
								openExportDialog();
							}}
						>
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-export" /></svg>
							<span>Export &amp; Restore</span>
						</button>
					</div>

					<div class="cr-pop-sep"></div>
					<div class="cr-pop-head">Theme</div>
					<div class="cr-pop-theme" role="group" aria-label="Theme">
						<button
							type="button"
							class="cr-pop-theme-btn"
							aria-pressed={roadmapStore.themePreference === 'light'}
							onclick={() => roadmapStore.setTheme('light')}
						>
							<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-sun" /></svg>
							<span>Light</span>
						</button>
						<button
							type="button"
							class="cr-pop-theme-btn"
							aria-pressed={roadmapStore.themePreference === 'dark'}
							onclick={() => roadmapStore.setTheme('dark')}
						>
							<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-moon" /></svg>
							<span>Dark</span>
						</button>
						<button
							type="button"
							class="cr-pop-theme-btn"
							aria-pressed={roadmapStore.themePreference === 'system'}
							onclick={() => roadmapStore.setTheme('system')}
						>
							<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-monitor" /></svg>
							<span>System</span>
						</button>
						<button
							type="button"
							class="cr-pop-theme-btn"
							aria-pressed={roadmapStore.themePreference === 'vice'}
							onclick={() => roadmapStore.setTheme('vice')}
						>
							<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-vice" /></svg>
							<span>Vice City</span>
						</button>
					</div>
				</div>
				<button
					type="button"
					class={syncStore.user
						? 'cr-btn cr-btn--sm cr-btn--cloud-avatar'
						: 'cr-btn cr-btn--sm cr-btn--cloud'}
					onclick={openSyncDialog}
					aria-label={syncStore.user
						? `Cloud Sync — signed in as ${syncStore.user.name || syncStore.user.login}${syncStore.syncing ? ' (syncing)' : ' (synced)'}`
						: 'Cloud Backup'}
					title={syncStore.user
						? `Cloud Sync · Signed in as ${syncStore.user.name || syncStore.user.login}`
						: 'Cloud Backup'}
				>
					{#if syncStore.user}
						<span class="cr-avatar-wrap">
							{#if syncStore.user.avatar_url && !avatarFailed}
								<img
									src={syncStore.user.avatar_url}
									alt=""
									width="26"
									height="26"
									class="cr-toolbar-avatar"
									referrerpolicy="no-referrer"
									onerror={() => (avatarFailed = true)}
								/>
							{:else}
								<span class="cr-toolbar-avatar cr-toolbar-avatar--initial" aria-hidden="true">
									{avatarInitial(syncStore.user.login, syncStore.user.name)}
								</span>
							{/if}
							<span
								class="cr-cloud-dot cr-cloud-dot--avatar"
								class:is-syncing={syncStore.syncing}
								aria-hidden="true"
							></span>
						</span>
					{:else}
						<svg
							class="cr-ico cr-ico--sm cr-ico--cloud"
							viewBox="0 0 24 24"
							fill="none"
							aria-hidden="true"
						>
							<path
								d="M17.5 19H8.75a6.25 6.25 0 1 1 5.95-8.17A4.25 4.25 0 1 1 17.5 19Z"
								fill="currentColor"
								fill-opacity="0.2"
								stroke="currentColor"
								stroke-width="1.85"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
							<path
								d="M12 15.25v-4.5m0 0-1.9 1.9M12 10.75l1.9 1.9"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
						<span class="cr-btn-label">Cloud Backup</span>
					{/if}
				</button>
			</div>
		</header>

		<div class="cr-scroll" bind:this={scrollEl} onscroll={() => onScroll?.()}>
			<div class="cr-content">
				{@render children({
					openReviewDialog,
					openSyncDialog,
					openAccountabilityDialog,
					openNotesDrawer,
					activeNoteKey: notesDrawerOpen ? (notesDrawerTarget?.noteKey ?? null) : null,
					rootEl,
					scrollEl
				})}

				{#if showTopicOverview}
					<section class="cr-tech-overview" aria-labelledby="cr-tech-heading">
						<h2 id="cr-tech-heading">Technologies &amp; Interview Topics Covered</h2>
						<p>
							Switch between short-term interview tracks and long-term 80/20 engineering depth to
							practice JavaScript internals, React rendering and hooks, timed frontend machine
							coding UI challenges, MeetAPro FG 300, Blind 75 &amp; NeetCode 150 DSA patterns,
							Python &amp; FastAPI APIs, PostgreSQL query optimization &amp; MVCC, Redis caching,
							Applied AI RAG pipelines &amp; evaluations, and distributed system design.
						</p>
						<nav class="cr-tech-tags" aria-label="Interview topic hubs">
							<a class="cr-tag cr-tag--link" href="/">All DSA</a>
							<a class="cr-tag cr-tag--link" href="/blind-75">Blind 75</a>
							<a class="cr-tag cr-tag--link" href="/neetcode-150">NeetCode 150</a>
							<a class="cr-tag cr-tag--link" href="/dsa">DSA · MeetAPro FG 300</a>
							<a class="cr-tag cr-tag--link" href="/patterns">DSA Patterns</a>
							<a class="cr-tag cr-tag--link" href="/data-structures">Data Structures</a>
							<a class="cr-tag cr-tag--link" href="/frontend">All Frontend</a>
							<a class="cr-tag cr-tag--link" href="/javascript">JavaScript &amp; Event Loop</a>
							<a class="cr-tag cr-tag--link" href="/react">React Hooks &amp; Reconciliation</a>
							<a class="cr-tag cr-tag--link" href="/machine-coding">Machine Coding UI LLD</a>
							<a class="cr-tag cr-tag--link" href="/python">Python &amp; FastAPI</a>
							<a class="cr-tag cr-tag--link" href="/postgresql-redis">PostgreSQL &amp; Redis</a>
							<a class="cr-tag cr-tag--link" href="/applied-ai">Applied AI, LLMs &amp; RAG</a>
							<a class="cr-tag cr-tag--link" href="/system-design">System Design &amp; SLOs</a>
						</nav>
					</section>
				{/if}

				<footer class="cr-bottom-info">
					<span
						>Progress and notes save automatically on this device. Sign in anytime to sync across
						devices.</span
					>
					<nav class="cr-bottom-links" aria-label="Footer">
						<a href="/dashboard">Dashboard</a>
						<a href="/notes">Notes Hub</a>
						<a href="/questions">All Questions</a>
						<a href="/patterns">DSA Patterns</a>
						<a href="/data-structures">Data Structures</a>
						<a href="/about">About</a>
						<a href="/privacy">Privacy Policy</a>
						<a href="/terms">Terms of Service</a>
						<a href="/llms.txt">llms.txt</a>
						<a href="https://os.pawel.in/" target="_blank" rel="noopener noreferrer">OS Trackers</a>
						<a
							href="https://os.pawel.in/ai-product-engineer.html"
							target="_blank"
							rel="noopener noreferrer">AI Engineer</a
						>
						<a href="https://os.pawel.in/backend.html" target="_blank" rel="noopener noreferrer"
							>Backend Stack</a
						>
						<a href="https://os.pawel.in/auth.html" target="_blank" rel="noopener noreferrer"
							>Auth Mastery</a
						>
					</nav>
				</footer>
			</div>
		</div>
	</main>

	{@render overlay?.()}

	<div class="cr-toast" data-visible={roadmapStore.toastVisible} role="status" aria-live="polite">
		{roadmapStore.toastMsg}
	</div>
</div>

{#if reviewMounted}
	{#await import('$lib/components/ReviewDialog.svelte') then { default: ReviewDialog }}
		<ReviewDialog
			open={reviewOpen}
			onClose={() => (reviewOpen = false)}
			{starterCandidates}
			initialTab={reviewTab}
			focusCardKey={reviewFocusKey}
			notesOpen={notesDrawerOpen}
			onOpenNotes={openNotesDrawer}
			onReviewed={(key) => roadmapStore.recordActivity(key, true)}
		/>
	{/await}
{/if}

{#if notesDrawerMounted}
	{#await import('$lib/components/NotesDrawer.svelte') then { default: NotesDrawer }}
		<NotesDrawer
			open={notesDrawerOpen}
			target={notesDrawerTarget}
			{activePath}
			onClose={() => (notesDrawerOpen = false)}
			onSelectTarget={(next) => (notesDrawerTarget = next)}
		/>
	{/await}
{/if}

{#if syncMounted}
	{#await import('$lib/components/BackupSyncDialog.svelte') then { default: BackupSyncDialog }}
		<BackupSyncDialog
			open={syncOpen}
			onClose={() => (syncOpen = false)}
			onRestored={() => {
				roadmapStore.reloadFromStorage();
				viceStore.reloadFromStorage();
				onRestored?.();
			}}
		/>
	{/await}
{/if}

{#if exportMounted}
	{#await import('$lib/components/ExportRestoreDialog.svelte') then { default: ExportRestoreDialog }}
		<ExportRestoreDialog
			open={exportOpen}
			onClose={() => (exportOpen = false)}
			onRestored={() => {
				roadmapStore.reloadFromStorage();
				viceStore.reloadFromStorage();
				onRestored?.();
			}}
		/>
	{/await}
{/if}

{#if accountabilityMounted}
	{#await import('$lib/components/AccountabilityDialog.svelte') then { default: AccountabilityDialog }}
		<AccountabilityDialog
			open={accountabilityOpen}
			onClose={() => (accountabilityOpen = false)}
			initialTab={accountabilityTab}
			onOpenSync={openSyncDialog}
		/>
	{/await}
{/if}
