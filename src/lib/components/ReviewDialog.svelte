<script lang="ts">
	import { trackEvent } from '$lib/analytics/posthog';
	import {
		getCardRetrievability,
		getCardStatusInfo,
		inferCodeLanguage,
		isCardDue,
		isCardLeech,
		previewCardRatings,
		Rating,
		sortStudyAheadCards,
		State,
		type CardSeedInput,
		type Grade
	} from '$lib/srs/fsrs';
	import { ALL_STARTER_CANDIDATES, CURATED_PACKS, type StudyPack } from '$lib/srs/packs';
	import { highlightCode } from '$lib/markdown/highlight';
	import { renderSafeMarkdown, safeExternalUrl } from '$lib/markdown/render';
	import {
		brierToCalibrationPoints,
		CONFIDENCE_OPTIONS,
		evaluateFlowZone,
		isSuspectSpeedClick
	} from '$lib/gamification/calibration';
	import type { ConfidenceProb } from '$lib/gamification/types';
	import { trackGroupForCategory } from '$lib/focus/protocol';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { gamificationStore } from '$lib/stores/gamification.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { studyStore, type ReviewUndoEntry } from '$lib/stores/study.svelte';
	import { viceStore } from '$lib/stores/vice.svelte';
	import { createSheetDialogController } from '$lib/utils/dialogSheet';
	import type { NoteDrawerTarget } from '$lib/components/NotesDrawer.svelte';
	import '$lib/styles/apple-sheet.css';

	type DialogUndoEntry = ReviewUndoEntry & { calibrationReviewAt?: number };

	type DialogTab = 'review' | 'deck' | 'stats';
	type DeckFilter = 'all' | 'due' | 'scheduled' | 'suspended' | 'leech';

	interface Props {
		open: boolean;
		onClose: () => void;
		starterCandidates?: CardSeedInput[];
		onReviewed?: (cardKey: string) => void;
		onOpenNotes?: (target: NoteDrawerTarget) => void;
		notesOpen?: boolean;
		initialTab?: DialogTab;
		focusCardKey?: string | null;
	}

	const HINT_STORAGE_KEY = 'os-daily-review-hint-dismissed-v1';

	const RATING_CUES: Record<Grade, string> = {
		[Rating.Again]: 'Forgot',
		[Rating.Hard]: 'Struggled',
		[Rating.Good]: 'Recalled',
		[Rating.Easy]: 'Instant'
	};

	let {
		open,
		onClose,
		starterCandidates = [],
		onReviewed,
		onOpenNotes,
		notesOpen = false,
		initialTab = 'review',
		focusCardKey = null
	}: Props = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();
	let revealBtnEl: HTMLButtonElement | undefined = $state();
	let answerEl: HTMLDivElement | undefined = $state();
	let scratchpadEl: HTMLTextAreaElement | undefined = $state();
	let tabEls = $state<Record<DialogTab, HTMLButtonElement | undefined>>({
		review: undefined,
		deck: undefined,
		stats: undefined
	});

	let activeTab = $state<DialogTab>('review');
	let scopeFilter = $state<string>('all');
	let studyAheadMode = $state(false);
	let studyAheadKeys = $state<string[]>([]);
	let pinnedCardKey = $state<string | null>(null);
	let hintDismissed = $state(false);

	let deckSearch = $state('');
	let deckFilter = $state<DeckFilter>('all');
	let deckLimit = $state(40);

	let flipped = $state(false);
	let scratchpad = $state('');
	let showScratchpad = $state(false);
	let showInfo = $state(false);
	let sessionReviewed = $state(0);
	let sessionCounts = $state({ again: 0, hard: 0, good: 0, easy: 0 });
	let undoStack = $state<DialogUndoEntry[]>([]);
	let buriedKeys = $state<Set<string>>(new Set());
	let cardSeconds = $state(0);
	let cardShownAtMs = $state(Date.now());
	let dialogOpenedAtMs = $state(Date.now());
	let selectedConfidence = $state<ConfidenceProb | null>(null);
	let statusFeedback = $state('');

	const sheet = createSheetDialogController();

	const effectiveStarterCandidates = $derived(
		starterCandidates.length > 0 ? starterCandidates : ALL_STARTER_CANDIDATES
	);

	const activeDueAll = $derived(studyStore.dueCards.filter((c) => !buriedKeys.has(c.key)));

	const dueCategories = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const c of activeDueAll) {
			counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
		}
		return [...counts.entries()].sort((a, b) => b[1] - a[1]);
	});

	const studyAheadPool = $derived.by(() => {
		const now = new Date();
		const allCards = [...studyStore.cardsByKey.values()];
		return sortStudyAheadCards(allCards, now).filter((c) => !buriedKeys.has(c.key));
	});

	const reviewQueue = $derived.by(() => {
		if (pinnedCardKey) {
			const pinned = studyStore.cardsByKey.get(pinnedCardKey);
			if (pinned && !buriedKeys.has(pinned.key)) {
				const rest = activeDueAll.filter((c) => c.key !== pinned.key);
				return [pinned, ...rest];
			}
		}
		if (studyAheadMode) {
			const byKey = studyStore.cardsByKey;
			return studyAheadKeys
				.map((k) => byKey.get(k))
				.filter((c): c is NonNullable<typeof c> => Boolean(c && !c.suspended && !buriedKeys.has(c.key)));
		}
		if (scopeFilter === 'all') return activeDueAll;
		return activeDueAll.filter((c) => c.category === scopeFilter);
	});

	const currentCard = $derived(reviewQueue[0] ?? null);
	const ratingPreviews = $derived(currentCard ? previewCardRatings(currentCard) : []);
	const leech = $derived(currentCard ? isCardLeech(currentCard) : false);
	const retrievabilityPct = $derived(
		currentCard ? Math.round(getCardRetrievability(currentCard) * 100) : 100
	);

	const codeLang = $derived(currentCard ? inferCodeLanguage(currentCard.category) : 'plaintext');
	const highlightedCodeHtml = $derived(
		currentCard?.code ? highlightCode(currentCard.code, codeLang).html : ''
	);
	const highlightedOutputHtml = $derived(
		currentCard?.output ? highlightCode(currentCard.output, codeLang).html : ''
	);

	const queueCounts = $derived.by(() => {
		let newCount = 0;
		let learnCount = 0;
		let reviewCount = 0;
		for (const item of activeDueAll) {
			if (item.card.state === State.New) newCount += 1;
			else if (item.card.state === State.Learning || item.card.state === State.Relearning)
				learnCount += 1;
			else reviewCount += 1;
		}
		return { newCount, learnCount, reviewCount };
	});

	const totalSessionWork = $derived(sessionReviewed + reviewQueue.length);
	const progressPct = $derived(
		totalSessionWork > 0 ? Math.round((sessionReviewed / totalSessionWork) * 100) : 100
	);

	const currentStateLabel = $derived.by(() => {
		if (!currentCard) return '';
		switch (currentCard.card.state) {
			case State.New:
				return 'New';
			case State.Learning:
				return 'Learning';
			case State.Relearning:
				return 'Relearning';
			case State.Review:
				return 'Review';
			default:
				return 'Card';
		}
	});

	const existingNote = $derived(
		currentCard ? studyStore.getNote(`item:${currentCard.key}`) : undefined
	);
	const existingNoteHtml = $derived(
		existingNote?.markdown.trim() ? renderSafeMarkdown(existingNote.markdown) : ''
	);
	const accuracyPct = $derived(
		sessionReviewed > 0
			? Math.round(((sessionCounts.good + sessionCounts.easy) / sessionReviewed) * 100)
			: 100
	);
	const flowStatus = $derived(
		evaluateFlowZone(
			sessionReviewed,
			sessionCounts.hard + sessionCounts.good + sessionCounts.easy
		)
	);
	const calSummary = $derived(gamificationStore.calibrationSummary);
	const repairQuests = $derived(gamificationStore.repairQuests);
	const strictCalibration = $derived(gamificationStore.contract.strictCalibrationMode);
	const formattedTimer = $derived.by(() => {
		const capped = Math.min(cardSeconds, 120);
		const m = Math.floor(capped / 60);
		const s = capped % 60;
		return `${m}:${String(s).padStart(2, '0')}${cardSeconds > 120 ? '+' : ''}`;
	});

	const stats = $derived(studyStore.reviewStats);
	const maxForecastCount = $derived(
		Math.max(1, ...stats.forecast.map((d) => d.count))
	);

	const filteredDeckCards = $derived.by(() => {
		const now = new Date();
		const q = deckSearch.trim().toLowerCase();
		const all = [...studyStore.cardsByKey.values()];
		const matched = all.filter((c) => {
			if (deckFilter === 'due' && !isCardDue(c, now)) return false;
			if (deckFilter === 'scheduled' && (c.suspended || isCardDue(c, now))) return false;
			if (deckFilter === 'suspended' && !c.suspended) return false;
			if (deckFilter === 'leech' && !isCardLeech(c)) return false;
			if (!q) return true;
			return (
				c.title.toLowerCase().includes(q) ||
				c.category.toLowerCase().includes(q) ||
				c.page.toLowerCase().includes(q)
			);
		});
		return matched.sort((a, b) => {
			const aDue = isCardDue(a, now) ? 0 : a.suspended ? 2 : 1;
			const bDue = isCardDue(b, now) ? 0 : b.suspended ? 2 : 1;
			if (aDue !== bDue) return aDue - bDue;
			return new Date(a.card.due).getTime() - new Date(b.card.due).getTime();
		});
	});

	const remainingStarterCount = $derived(
		effectiveStarterCandidates.filter((c) => !studyStore.hasCard(c.key)).length
	);

	$effect(() => {
		if (scopeFilter !== 'all' && !dueCategories.some(([cat]) => cat === scopeFilter)) {
			scopeFilter = 'all';
		}
	});

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			sheet.resetOnOpen(dialogEl);
			activeTab = initialTab;
			scopeFilter = 'all';
			studyAheadMode = false;
			studyAheadKeys = [];
			pinnedCardKey = focusCardKey ?? null;
			flipped = false;
			scratchpad = '';
			showScratchpad = false;
			statusFeedback = '';
			cardSeconds = 0;
			cardShownAtMs = Date.now();
			dialogOpenedAtMs = Date.now();
			selectedConfidence = null;
			deckLimit = 40;
			gamificationStore.init();
			try {
				hintDismissed = window.localStorage.getItem(HINT_STORAGE_KEY) === '1';
			} catch {
				hintDismissed = false;
			}
			void studyStore.ensureLoaded();
			dialogEl.showModal();
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	$effect(() => {
		if (!open || activeTab !== 'review' || !currentCard || flipped) return;
		const timer = setInterval(() => {
			cardSeconds += 1;
		}, 1000);
		return () => clearInterval(timer);
	});

	function handleCloseEvent() {
		const durationSec = Math.max(0, Math.round((Date.now() - dialogOpenedAtMs) / 1000));
		trackEvent('review_dialog_closed', {
			active_tab: activeTab,
			session_reviewed: sessionReviewed,
			session_again: sessionCounts.again,
			session_hard: sessionCounts.hard,
			session_good: sessionCounts.good,
			session_easy: sessionCounts.easy,
			session_accuracy_pct: accuracyPct,
			duration_sec: durationSec
		});
		sheet.resetOnClose(dialogEl);
		onClose();
	}

	function dismissHint() {
		hintDismissed = true;
		try {
			window.localStorage.setItem(HINT_STORAGE_KEY, '1');
		} catch {
			// Ignore
		}
	}

	function switchTab(tab: DialogTab, focusTabBtn = false) {
		if (activeTab !== tab) {
			trackEvent('review_tab_switched', { tab, previous_tab: activeTab });
		}
		activeTab = tab;
		if (focusTabBtn) {
			queueMicrotask(() => tabEls[tab]?.focus({ preventScroll: true }));
		}
	}

	function handleTabKeydown(e: KeyboardEvent) {
		const order: DialogTab[] = ['review', 'deck', 'stats'];
		const idx = order.indexOf(activeTab);
		if (idx === -1) return;
		let nextIdx = -1;
		if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
		else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
		else if (e.key === 'Home') nextIdx = 0;
		else if (e.key === 'End') nextIdx = order.length - 1;
		if (nextIdx !== -1) {
			e.preventDefault();
			switchTab(order[nextIdx], true);
		}
	}

	function resetCardUi(focusReveal = true) {
		flipped = false;
		scratchpad = '';
		showScratchpad = false;
		cardSeconds = 0;
		cardShownAtMs = Date.now();
		selectedConfidence = null;
		if (focusReveal && activeTab === 'review') {
			queueMicrotask(() => revealBtnEl?.focus({ preventScroll: true }));
		}
	}

	function selectConfidence(prob: ConfidenceProb) {
		selectedConfidence = selectedConfidence === prob ? null : prob;
		if (statusFeedback.startsWith('Select a recall confidence')) {
			statusFeedback = '';
		}
	}

	function revealAnswer() {
		if (!currentCard || flipped) return;
		if (strictCalibration && selectedConfidence === null) {
			statusFeedback = 'Select a recall confidence (Q / W / E) before revealing.';
			return;
		}
		flipped = true;
		trackEvent('srs_card_revealed', {
			card_key: currentCard.key,
			category: currentCard.category,
			card_state: currentStateLabel,
			elapsed_sec: Math.round(Math.max(0, (Date.now() - cardShownAtMs) / 1000) * 10) / 10,
			confidence_selected: selectedConfidence,
			strict_calibration: strictCalibration,
			retrievability_pct: retrievabilityPct,
			is_study_ahead: studyAheadMode
		});
		queueMicrotask(() => answerEl?.focus({ preventScroll: true }));
	}

	function adjustSessionCount(grade: Grade, delta: 1 | -1) {
		if (grade === Rating.Again)
			sessionCounts = { ...sessionCounts, again: Math.max(0, sessionCounts.again + delta) };
		else if (grade === Rating.Hard)
			sessionCounts = { ...sessionCounts, hard: Math.max(0, sessionCounts.hard + delta) };
		else if (grade === Rating.Good)
			sessionCounts = { ...sessionCounts, good: Math.max(0, sessionCounts.good + delta) };
		else if (grade === Rating.Easy)
			sessionCounts = { ...sessionCounts, easy: Math.max(0, sessionCounts.easy + delta) };
	}

	$effect(() => {
		viceStore.setActiveRecallBusy(open && activeTab === 'review' && !flipped && Boolean(currentCard));
		return () => viceStore.setActiveRecallBusy(false);
	});

	async function gradeCurrent(grade: Grade) {
		if (!currentCard) return;
		const key = currentCard.key;
		const category = currentCard.category;
		const title = currentCard.title;
		const prevState = currentCard.card.state;
		const prevRetrievability = retrievabilityPct;
		const wasStudyAhead = studyAheadMode;
		const elapsedSec = Math.max(0, (Date.now() - cardShownAtMs) / 1000);
		const bet = selectedConfidence;
		const res = await studyStore.reviewCardWithUndo(key, grade);
		if (res) {
			let calibrationReviewAt: number | undefined;
			let brierScore: number | undefined;
			let suspectSpeed = isSuspectSpeedClick(elapsedSec, grade);
			let feedback = '';
			if (bet !== null) {
				const sample = gamificationStore.recordCalibrationReview({
					cardKey: key,
					category,
					predicted: bet,
					rating: grade,
					elapsedSec,
					reviewAt: res.undoEntry.reviewAt ?? Date.now()
				});
				calibrationReviewAt = sample.reviewAt;
				brierScore = sample.brierScore;
				suspectSpeed = sample.suspectSpeed;
				if (sample.suspectSpeed) {
					feedback = 'Fast click (<1.5s) excluded from calibration & habit credit.';
				} else {
					const pts = brierToCalibrationPoints(sample.brierScore);
					feedback = `Calibrated ${pts}/100 Brier${grade === Rating.Again && bet >= 0.7 ? ' · Overconfidence logged' : ''}`;
				}
				viceStore.onReviewRecorded(sample);
			} else {
				if (suspectSpeed) {
					feedback = 'Fast click (<1.5s) — take a beat to actively recall.';
				}
				viceStore.onReviewRecorded(null, suspectSpeed);
			}

			undoStack = [...undoStack.slice(-29), { ...res.undoEntry, calibrationReviewAt }];
			sessionReviewed += 1;
			adjustSessionCount(grade, 1);
			statusFeedback = feedback;

			trackEvent('srs_card_reviewed', {
				card_key: key,
				category,
				title,
				grade,
				grade_label: RATING_CUES[grade],
				previous_state: prevState,
				new_state: res.updatedCard.card.state,
				reps: res.updatedCard.card.reps,
				lapses: res.updatedCard.card.lapses,
				scheduled_days: res.updatedCard.card.scheduled_days,
				elapsed_sec: Math.round(elapsedSec * 10) / 10,
				retrievability_pct: prevRetrievability,
				confidence_predicted: bet,
				brier_score: brierScore ?? null,
				suspect_speed: suspectSpeed,
				is_study_ahead: wasStudyAhead,
				session_reviewed_count: sessionReviewed
			});
		}
		if (pinnedCardKey === key) pinnedCardKey = null;
		if (studyAheadMode) {
			studyAheadKeys = studyAheadKeys.filter((k) => k !== key);
			if (studyAheadKeys.length === 0) studyAheadMode = false;
		}
		resetCardUi(true);
		onReviewed?.(key);
	}

	function buryCurrent() {
		if (!currentCard) return;
		const key = currentCard.key;
		const next = new Set(buriedKeys);
		next.add(key);
		buriedKeys = next;
		if (pinnedCardKey === key) pinnedCardKey = null;
		statusFeedback = `Skipped "${currentCard.title}" for this session.`;
		trackEvent('srs_card_buried', { card_key: key, category: currentCard.category });
		resetCardUi(true);
	}

	function unburyAll() {
		const count = buriedKeys.size;
		buriedKeys = new Set();
		statusFeedback = 'Restored skipped cards to the queue.';
		trackEvent('srs_cards_unburied', { count });
		resetCardUi(true);
	}

	async function suspendCurrent() {
		if (!currentCard) return;
		const key = currentCard.key;
		const cat = currentCard.category;
		const res = await studyStore.setCardSuspended(key, true);
		if (res) {
			undoStack = [...undoStack.slice(-29), res.undoEntry];
			statusFeedback = `Paused "${currentCard.title}". Press Z to undo or manage in Deck & Packs.`;
			trackEvent('srs_card_suspended', { card_key: key, category: cat, suspended: true });
		}
		if (pinnedCardKey === key) pinnedCardKey = null;
		resetCardUi(true);
	}

	async function undoLast() {
		const last = undoStack.at(-1);
		if (!last) return;
		undoStack = undoStack.slice(0, -1);
		await studyStore.undoReview(last);
		if (last.calibrationReviewAt !== undefined) {
			gamificationStore.undoCalibrationSample(last.previousCard.key, last.calibrationReviewAt);
		}
		if (last.kind === 'review') {
			sessionReviewed = Math.max(0, sessionReviewed - 1);
			adjustSessionCount(last.grade, -1);
			statusFeedback = `Undid last review for "${last.previousCard.title}".`;
		} else {
			statusFeedback = `Resumed "${last.previousCard.title}".`;
		}
		trackEvent('srs_review_undone', {
			card_key: last.previousCard.key,
			category: last.previousCard.category,
			kind: last.kind
		});
		resetCardUi(true);
	}

	async function enrollMore() {
		const added = await studyStore.enrollBatch(effectiveStarterCandidates, 10);
		if (added > 0) {
			studyAheadMode = false;
			statusFeedback = `Added ${added} high-yield cards to Daily Review.`;
			trackEvent('srs_starter_batch_enrolled', { added_count: added });
			resetCardUi(true);
		} else {
			statusFeedback = 'All starter cards are already in your deck — pick more in Deck & Packs.';
		}
	}

	function startStudyAhead(limit = 10) {
		const batch = studyAheadPool.slice(0, limit).map((c) => c.key);
		if (!batch.length) return;
		studyAheadKeys = batch;
		studyAheadMode = true;
		pinnedCardKey = null;
		statusFeedback = `Study Ahead: practicing ${batch.length} scheduled card${batch.length === 1 ? '' : 's'}.`;
		trackEvent('srs_study_ahead_started', {
			batch_size: batch.length,
			due_count: activeDueAll.length
		});
		resetCardUi(true);
	}

	function exitStudyAhead() {
		studyAheadMode = false;
		studyAheadKeys = [];
		statusFeedback = '';
		trackEvent('srs_study_ahead_exited');
		resetCardUi(true);
	}

	async function enrollPackBatch(pack: StudyPack, limit?: number) {
		const res = await studyStore.enrollPack(pack.candidates, limit ?? pack.candidates.length);
		if (res.added > 0) {
			statusFeedback = `Added ${res.added} card${res.added === 1 ? '' : 's'} from "${pack.title}".`;
		} else {
			statusFeedback = `All cards from "${pack.title}" are already in your deck.`;
		}
		trackEvent('srs_pack_enrolled', {
			pack_id: pack.id,
			pack_title: pack.title,
			requested_limit: limit ?? pack.candidates.length,
			added_count: res.added,
			pack_total: res.total,
			source: 'review_dialog'
		});
	}

	function reviewDeckCard(key: string) {
		pinnedCardKey = key;
		studyAheadMode = false;
		if (buriedKeys.has(key)) {
			const next = new Set(buriedKeys);
			next.delete(key);
			buriedKeys = next;
		}
		activeTab = 'review';
		trackEvent('srs_deck_card_selected', { card_key: key });
		resetCardUi(true);
	}

	function toggleScratchpad() {
		showScratchpad = !showScratchpad;
		trackEvent('srs_scratchpad_toggled', { open: showScratchpad });
		if (showScratchpad) {
			queueMicrotask(() => scratchpadEl?.focus({ preventScroll: true }));
		}
	}

	function openNotesDrawer() {
		if (!currentCard || !onOpenNotes) return;
		onOpenNotes({
			noteKey: `item:${currentCard.key}`,
			scope: 'item',
			page: currentCard.page,
			title: currentCard.title,
			subtitle: currentCard.category
		});
	}

	function handleDialogCancel(e: Event) {
		if (notesOpen) {
			e.preventDefault();
			return;
		}
		sheet.onCancel(e, dialogEl);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!open || notesOpen) return;
		const target = e.target as HTMLElement | null;
		const tag = target?.tagName;
		if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || target?.isContentEditable) {
			return;
		}

		if (activeTab !== 'review') return;

		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
			if (undoStack.length > 0) {
				e.preventDefault();
				void undoLast();
			}
			return;
		}

		if (e.metaKey || e.ctrlKey || e.altKey) return;

		const key = e.key.toLowerCase();

		if (key === 'z' && undoStack.length > 0) {
			e.preventDefault();
			void undoLast();
			return;
		}

		if (!currentCard) return;

		if (key === 'i') {
			e.preventDefault();
			showInfo = !showInfo;
			return;
		}
		if (key === 't') {
			e.preventDefault();
			toggleScratchpad();
			return;
		}
		if (key === 'n') {
			e.preventDefault();
			openNotesDrawer();
			return;
		}
		if (key === 'b' || e.key === '-') {
			e.preventDefault();
			buryCurrent();
			return;
		}
		if (key === 's' || e.key === '@') {
			e.preventDefault();
			void suspendCurrent();
			return;
		}

		const isNativeInteractive =
			target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;

		if (!flipped) {
			if (key === 'q') {
				e.preventDefault();
				selectConfidence(0.35);
				return;
			}
			if (key === 'w') {
				e.preventDefault();
				selectConfidence(0.7);
				return;
			}
			if (key === 'e') {
				e.preventDefault();
				selectConfidence(0.95);
				return;
			}
			if ((e.code === 'Space' || e.key === 'Enter') && !isNativeInteractive) {
				e.preventDefault();
				revealAnswer();
			}
		} else {
			if (['1', '2', '3', '4'].includes(e.key)) {
				e.preventDefault();
				const idx = Number(e.key) - 1;
				const choice = ratingPreviews[idx];
				if (choice) void gradeCurrent(choice.grade);
			} else if ((e.code === 'Space' || e.key === 'Enter') && !isNativeInteractive) {
				e.preventDefault();
				const goodChoice = ratingPreviews[2];
				void gradeCurrent(goodChoice ? goodChoice.grade : Rating.Good);
			}
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet os-anki-dialog"
	data-theme={roadmapStore.resolvedTheme}
	closedby="any"
	aria-labelledby="os-srs-dialog-title"
	oncancel={handleDialogCancel}
	onclose={handleCloseEvent}
	onpointerdown={(e) => {
		if (!notesOpen) sheet.onPointerDown(e, dialogEl);
	}}
	onpointerup={(e) => {
		if (!notesOpen) sheet.onPointerUp(e, dialogEl);
	}}
>
	<div class="os-anki-progress" aria-hidden="true">
		<span style={`width:${progressPct}%`}></span>
	</div>

	<div class="os-dialog-head os-anki-head">
		<div class="os-anki-head-left">
			<div class="os-anki-title-row">
				<h2 id="os-srs-dialog-title">Daily Review</h2>
				<span
					class="os-fsrs-pill"
					title="Powered by FSRS (Free Spaced Repetition Scheduler) — intervals adapt to your recall"
				>
					FSRS
				</span>
				<div class="os-anki-counts" aria-label="Due queue breakdown">
					<span
						class="os-anki-count is-new"
						data-active={currentCard?.card.state === State.New}
						title="New cards due"
					>
						{queueCounts.newCount}
					</span>
					<span class="os-anki-count-sep" aria-hidden="true">+</span>
					<span
						class="os-anki-count is-learn"
						data-active={currentCard?.card.state === State.Learning ||
							currentCard?.card.state === State.Relearning}
						title="Learning & relearning cards due"
					>
						{queueCounts.learnCount}
					</span>
					<span class="os-anki-count-sep" aria-hidden="true">+</span>
					<span
						class="os-anki-count is-review"
						data-active={currentCard?.card.state === State.Review}
						title="Review cards due"
					>
						{queueCounts.reviewCount}
					</span>
				</div>
			</div>
			<div class="os-anki-sub">
				<span>Session: {sessionReviewed}</span>
				{#if sessionReviewed >= 3}
					<span aria-hidden="true">·</span>
					<span class={`os-flow-pill is-${flowStatus.zone}`} title={flowStatus.hint}>
						{flowStatus.label} ({flowStatus.passRatePct}%)
					</span>
				{/if}
				{#if activeTab === 'review' && currentCard}
					<span aria-hidden="true">·</span>
					<span class="os-anki-timer" title="Time on current card">{formattedTimer}</span>
				{/if}
				{#if buriedKeys.size > 0}
					<span aria-hidden="true">·</span>
					<span>Skipped: {buriedKeys.size}</span>
				{/if}
			</div>
		</div>

		<div class="os-anki-head-actions">
			{#if activeTab === 'review'}
				<button
					type="button"
					class="os-anki-tool-btn"
					onclick={() => {
						const cat = currentCard?.category ?? (scopeFilter !== 'all' ? scopeFilter : 'all');
						focusStore.requestFocus({
							source: 'prepin',
							trackGroup: trackGroupForCategory(cat),
							topicId: cat,
							topicLabel: cat === 'all' ? 'Daily Review' : cat,
							questionKey: currentCard?.key,
							questionTitle: currentCard?.title,
							taskId: currentCard ? `${currentCard.key}:review-srs` : `srs:${cat}:review-srs`,
							taskKind: 'review-srs',
							taskLabel: currentCard ? `${currentCard.title} — FSRS Review` : 'Daily FSRS Review'
						});
					}}
					title="Start Pomodoro focus timer for this FSRS review session"
				>
					{focusStore.isContextActive(
						currentCard ? `${currentCard.key}:review-srs` : `srs:${scopeFilter}:review-srs`
					)
						? focusStore.formattedRemaining
						: 'Focus'}
				</button>
				<button
					type="button"
					class="os-anki-tool-btn"
					disabled={undoStack.length === 0}
					onclick={undoLast}
					title="Undo last action (Z)"
					aria-label="Undo last action"
				>
					Undo
				</button>
				{#if currentCard}
					<button
						type="button"
						class="os-anki-tool-btn"
						aria-pressed={notesOpen}
						onclick={openNotesDrawer}
						title="Open notes drawer (N)"
					>
						Notes{existingNote?.markdown.trim() ? ' •' : ''}
					</button>
					<button
						type="button"
						class="os-anki-tool-btn"
						aria-pressed={showInfo}
						onclick={() => (showInfo = !showInfo)}
						title="Toggle FSRS card parameters (I)"
					>
						Info
					</button>
					<button
						type="button"
						class="os-anki-tool-btn"
						onclick={buryCurrent}
						title="Skip card for this session (B)"
					>
						Skip
					</button>
					<button
						type="button"
						class="os-anki-tool-btn"
						onclick={suspendCurrent}
						title="Pause card from Daily Review (S)"
					>
						Pause
					</button>
				{/if}
			{/if}
			<button
				type="button"
				class="ap-close-btn"
				aria-label="Close dialog"
				onclick={() => sheet.close(dialogEl)}
			>
				<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
					<path d="M2 2l8 8M10 2L2 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
				</svg>
			</button>
		</div>
	</div>

	<div class="os-anki-tablist" role="tablist" aria-label="Daily Review views">
		<button
			bind:this={tabEls.review}
			id="os-tab-review"
			type="button"
			role="tab"
			class="os-anki-tab"
			aria-selected={activeTab === 'review'}
			tabindex={activeTab === 'review' ? 0 : -1}
			onclick={() => switchTab('review')}
			onkeydown={handleTabKeydown}
		>
			Review <span class="os-tab-count">{studyStore.dueCount}</span>
		</button>
		<button
			bind:this={tabEls.deck}
			id="os-tab-deck"
			type="button"
			role="tab"
			class="os-anki-tab"
			aria-selected={activeTab === 'deck'}
			tabindex={activeTab === 'deck' ? 0 : -1}
			onclick={() => switchTab('deck')}
			onkeydown={handleTabKeydown}
		>
			Deck &amp; Packs <span class="os-tab-count">{studyStore.enrolledCount}</span>
		</button>
		<button
			bind:this={tabEls.stats}
			id="os-tab-stats"
			type="button"
			role="tab"
			class="os-anki-tab"
			aria-selected={activeTab === 'stats'}
			tabindex={activeTab === 'stats' ? 0 : -1}
			onclick={() => switchTab('stats')}
			onkeydown={handleTabKeydown}
		>
			Stats &amp; Forecast
		</button>
	</div>

	<div class="os-dialog-body os-anki-body">
		{#if statusFeedback}
			<div class="os-anki-status" role="status" aria-live="polite">{statusFeedback}</div>
		{/if}

		<!-- TAB 1: REVIEW -->
		<div
			role="tabpanel"
			aria-labelledby="os-tab-review"
			hidden={activeTab !== 'review'}
			class="os-tabpanel"
		>
			{#if activeTab === 'review'}
				{#if studyAheadMode && currentCard}
					<div class="os-anki-scope-bar">
						<span class="os-anki-scope-label">
							Study Ahead mode ({reviewQueue.length} left) — schedules update normally
						</span>
						<button type="button" class="os-note-btn" onclick={exitStudyAhead}>
							Exit Study Ahead
						</button>
					</div>
				{:else if !pinnedCardKey && dueCategories.length > 1}
					<div class="os-anki-scope-bar" role="group" aria-label="Filter due cards by topic">
						<button
							type="button"
							class="os-chip"
							aria-pressed={scopeFilter === 'all'}
							onclick={() => (scopeFilter = 'all')}
						>
							All due ({activeDueAll.length})
						</button>
						{#each dueCategories as [cat, count]}
							<button
								type="button"
								class="os-chip"
								aria-pressed={scopeFilter === cat}
								onclick={() => (scopeFilter = cat)}
							>
								{cat} ({count})
							</button>
						{/each}
					</div>
				{/if}

				{#if currentCard}
					{#if !hintDismissed && !flipped}
						<div class="os-anki-hint">
							<span>
								Recall the answer mentally (or press <kbd>T</kbd> for scratchpad), then rate honestly —
								FSRS schedules your next review right before you forget.
							</span>
							<button
								type="button"
								class="os-note-btn"
								onclick={dismissHint}
								aria-label="Dismiss tip"
							>
								Got it
							</button>
						</div>
					{/if}

					{#if showInfo}
						<div class="os-anki-info-bar" aria-label="FSRS card parameters">
							<span>State: <strong>{currentStateLabel}</strong></span>
							<span>Reps: <strong>{currentCard.card.reps}</strong></span>
							<span>Lapses: <strong>{currentCard.card.lapses}</strong></span>
							<span>Recall est: <strong>{retrievabilityPct}%</strong></span>
							<span>Stability: <strong>{currentCard.card.stability.toFixed(1)}d</strong></span>
							<span>Difficulty: <strong>{currentCard.card.difficulty.toFixed(1)}</strong></span>
						</div>
					{/if}

					<div class="os-anki-stage">
						<div class="os-anki-badges">
							<span class="os-anki-badge">{currentCard.category}</span>
							{#if currentCard.priority}
								<span class="os-anki-badge">{currentCard.priority}</span>
							{/if}
							{#if leech}
								<span class="os-anki-badge is-leech">
									Weak spot · {currentCard.card.lapses} lapses
								</span>
							{/if}
							{#if existingNote?.markdown.trim()}
								<span class="os-anki-badge is-note">Has note</span>
							{/if}
						</div>

						<div class="os-anki-front">
							<h2 class="os-anki-question">{currentCard.title}</h2>
							<p class="os-anki-prompt">{currentCard.front}</p>

							{#if currentCard.code}
								<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
								<pre
									class="cr-source-code os-anki-code"
									tabindex="0"
									role="region"
									aria-label="Flashcard code snippet"
								><code class={`hljs language-${codeLang}`}>{@html highlightedCodeHtml}</code></pre>
							{/if}

							{#if !flipped}
								<div class="os-anki-front-tools">
									<button
										type="button"
										class="os-note-btn"
										aria-pressed={showScratchpad}
										onclick={toggleScratchpad}
									>
										{showScratchpad ? 'Hide scratchpad' : 'Type recall attempt (T)'}
									</button>
								</div>
								{#if showScratchpad}
									<label class="os-anki-scratch">
										<span class="os-anki-scratch-label">Mental answer / output / complexity</span>
										<textarea
											bind:this={scratchpadEl}
											class="os-note-textarea"
											rows="2"
											bind:value={scratchpad}
											placeholder="Jot down key points before revealing…"
										></textarea>
									</label>
								{/if}
							{/if}
						</div>

						{#if flipped}
							<hr class="os-anki-divider" />

							<div
								id="os-srs-answer"
								class="os-anki-back"
								bind:this={answerEl}
								tabindex="-1"
								aria-label="Answer"
							>
								{#if scratchpad.trim()}
									<div class="os-anki-attempt">
										<div class="os-anki-section-label">Your Attempt</div>
										<p>{scratchpad}</p>
									</div>
								{/if}

								{#if leech}
									<div class="os-leech-banner">
										<strong>Weak spot ({currentCard.card.lapses} lapses):</strong> Press <kbd>N</kbd>
										to capture the core invariant in your notes or <kbd>S</kbd> to pause this card.
									</div>
								{/if}

								{#if currentCard.output}
									<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
									<pre
										class="os-anki-code"
										tabindex="0"
										role="region"
										aria-label="Expected output or reference code"
									><code class={`hljs language-${codeLang}`}>{@html highlightedOutputHtml}</code></pre>
								{/if}

								<div class="os-anki-answer-box">
									<div class="os-anki-section-label">Model Answer</div>
									<p class="os-anki-answer-text">{currentCard.back}</p>
									{#if currentCard.follow}
										<p class="os-anki-followup">
											<strong>Follow-up:</strong> {currentCard.follow}
										</p>
									{/if}
									{#if safeExternalUrl(currentCard.ref)}
										<p class="os-anki-ref">
											<a href={safeExternalUrl(currentCard.ref)} target="_blank" rel="noopener noreferrer">
												Reference docs ↗
											</a>
										</p>
									{/if}
								</div>

								{#if existingNoteHtml}
									<div class="os-anki-note-snippet">
										<div class="os-anki-note-snippet-head">
											<span class="os-anki-section-label">Personal Note</span>
											<button
												type="button"
												class="os-note-btn"
												onclick={openNotesDrawer}
											>
												Edit (N)
											</button>
										</div>
										<div class="os-note-preview">{@html existingNoteHtml}</div>
									</div>
								{:else}
									<div class="os-anki-back-tools">
										<button
											type="button"
											class="os-note-btn"
											onclick={openNotesDrawer}
										>
											+ Add personal note (N)
										</button>
									</div>
								{/if}
							</div>
						{/if}
					</div>
				{:else}
					<div class="os-anki-done">
						<h2>{sessionReviewed > 0 ? 'Session complete!' : 'All caught up for now!'}</h2>
						<p>
							{#if studyStore.cardsByKey.size === 0}
								Your Daily Review deck is empty. Start with 10 high-yield 80/20 cards, pick a topic
								pack, or click <strong>+ Review</strong> on any question.
							{:else if buriedKeys.size > 0}
								No active due cards left ({buriedKeys.size} skipped for this session across
								{studyStore.cardsByKey.size} enrolled cards).
							{:else}
								You have 0 cards due right now across {studyStore.cardsByKey.size} enrolled cards.
								Next review: <strong>{stats.nextDueText}</strong>.
							{/if}
						</p>

						{#if sessionReviewed > 0}
							<div class="os-anki-summary-grid">
								<div class="os-anki-stat">
									<span>Reviewed</span>
									<strong>{sessionReviewed}</strong>
								</div>
								<div class="os-anki-stat">
									<span>Pass rate</span>
									<strong>{accuracyPct}%</strong>
								</div>
								<div class="os-anki-stat">
									<span>Again / Hard</span>
									<strong>{sessionCounts.again} / {sessionCounts.hard}</strong>
								</div>
								<div class="os-anki-stat">
									<span>Good / Easy</span>
									<strong>{sessionCounts.good} / {sessionCounts.easy}</strong>
								</div>
							</div>
						{/if}

						<div class="os-anki-done-actions">
							{#if buriedKeys.size > 0}
								<button type="button" class="ap-btn ap-btn--primary" onclick={unburyAll}>
									Review {buriedKeys.size} Skipped Card{buriedKeys.size === 1 ? '' : 's'}
								</button>
							{/if}
							{#if studyAheadPool.length > 0}
								<button
									type="button"
									class="ap-btn ap-btn--primary"
									onclick={() => startStudyAhead(10)}
								>
									Study Ahead ({Math.min(10, studyAheadPool.length)} cards)
								</button>
							{/if}
							{#if remainingStarterCount > 0}
								<button type="button" class="ap-btn ap-btn--subtle" onclick={enrollMore}>
									+ Enroll 10 80/20 Cards
								</button>
							{/if}
							<button type="button" class="ap-btn ap-btn--subtle" onclick={() => switchTab('deck', true)}>
								Browse Deck &amp; Packs
							</button>
						</div>
					</div>
				{/if}
			{/if}
		</div>

		<!-- TAB 2: DECK & PACKS -->
		<div
			role="tabpanel"
			aria-labelledby="os-tab-deck"
			hidden={activeTab !== 'deck'}
			class="os-tabpanel"
		>
			{#if activeTab === 'deck'}
				<section class="os-deck-section">
					<div class="os-deck-section-head">
						<h2>Topic Packs</h2>
						<span>1-click add high-yield cards to your Daily Review queue</span>
					</div>
					<div class="os-pack-grid">
						{#each CURATED_PACKS as pack (pack.id)}
							{@const total = pack.candidates.length}
							{@const enrolled = pack.candidates.filter((c) => studyStore.hasCard(c.key)).length}
							{@const remaining = total - enrolled}
							<article class="os-pack-card">
								<div class="os-pack-top">
									<strong>{pack.title}</strong>
									<span class="os-pack-progress">{enrolled}/{total}</span>
								</div>
								<p class="os-pack-sub">{pack.subtitle}</p>
								<div class="os-pack-actions">
									{#if remaining === 0}
										<span class="os-pack-done">✓ All enrolled</span>
									{:else}
										{#if remaining > 10}
											<button
												type="button"
												class="os-note-btn"
												onclick={() => enrollPackBatch(pack, 10)}
											>
												+ Add 10
											</button>
										{/if}
										<button
											type="button"
											class="os-note-btn is-primary"
											onclick={() => enrollPackBatch(pack)}
										>
											+ Add all ({remaining})
										</button>
									{/if}
								</div>
							</article>
						{/each}
					</div>
				</section>

				<section class="os-deck-section">
					<div class="os-deck-section-head">
						<h2>Enrolled Cards ({studyStore.enrolledCount})</h2>
						<span>Search, practice ahead, pause, or resume cards</span>
					</div>

					<div class="os-deck-controls">
						<input
							type="search"
							class="os-input"
							bind:value={deckSearch}
							placeholder="Search enrolled cards by title or topic…"
							aria-label="Search enrolled cards"
						/>
						<div class="os-tag-row" role="group" aria-label="Filter enrolled cards">
							{#each [
								['all', 'All'],
								['due', `Due (${stats.dueNow})`],
								['scheduled', 'Scheduled'],
								['suspended', `Paused (${stats.suspended})`],
								['leech', `Weak (${stats.leechCount})`]
							] as [id, label]}
								<button
									type="button"
									class="os-chip"
									aria-pressed={deckFilter === id}
									onclick={() => {
										deckFilter = id as DeckFilter;
										deckLimit = 40;
									}}
								>
									{label}
								</button>
							{/each}
						</div>
					</div>

					{#if filteredDeckCards.length === 0}
						<div class="os-deck-empty">
							{studyStore.enrolledCount === 0
								? 'No cards enrolled yet. Pick a Topic Pack above or click + Review on any question.'
								: 'No enrolled cards match this filter.'}
						</div>
					{:else}
						<div class="os-deck-list">
							{#each filteredDeckCards.slice(0, deckLimit) as card (card.key)}
								{@const st = getCardStatusInfo(card)}
								{@const ret = Math.round(getCardRetrievability(card) * 100)}
								<div class="os-deck-row">
									<div class="os-deck-row-main">
										<div class="os-deck-row-title">{card.title}</div>
										<div class="os-deck-row-meta">
											<span class="os-anki-badge">{card.category}</span>
											<span class={`os-deck-status is-${st.kind}`}>{st.label}</span>
											{#if card.card.reps > 0}
												<span class="os-deck-stat">
													{ret}% recall · {card.card.reps} rep{card.card.reps === 1 ? '' : 's'}
												</span>
											{/if}
										</div>
									</div>
									<div class="os-deck-row-actions">
										{#if !card.suspended}
											<button
												type="button"
												class="os-note-btn is-primary"
												onclick={() => reviewDeckCard(card.key)}
											>
												Review
											</button>
										{/if}
										<button
											type="button"
											class="os-note-btn"
											onclick={() => studyStore.setCardSuspended(card.key, !card.suspended)}
										>
											{card.suspended ? 'Resume' : 'Pause'}
										</button>
										<button
											type="button"
											class="os-note-btn"
											onclick={() => studyStore.removeCard(card.key)}
											aria-label={`Remove ${card.title} from Daily Review`}
										>
											Remove
										</button>
									</div>
								</div>
							{/each}
						</div>
						{#if filteredDeckCards.length > deckLimit}
							<button
								type="button"
								class="os-note-btn"
								onclick={() => (deckLimit += 40)}
							>
								Show more ({filteredDeckCards.length - deckLimit} remaining)
							</button>
						{/if}
					{/if}
				</section>
			{/if}
		</div>

		<!-- TAB 3: STATS & FORECAST -->
		<div
			role="tabpanel"
			aria-labelledby="os-tab-stats"
			hidden={activeTab !== 'stats'}
			class="os-tabpanel"
		>
			{#if activeTab === 'stats'}
				<div class="os-stats-grid">
					<div class="os-anki-stat">
						<span>Due now</span>
						<strong>{stats.dueNow}</strong>
					</div>
					<div class="os-anki-stat">
						<span>Reviewed today</span>
						<strong>{stats.reviewedToday}</strong>
					</div>
					<div class="os-anki-stat">
						<span>Review streak</span>
						<strong>{stats.streakDays}d</strong>
					</div>
					<div class="os-anki-stat">
						<span>30d pass rate</span>
						<strong>{stats.retention30dPct}%</strong>
					</div>
					<div class="os-anki-stat">
						<span>Mastered (21d+)</span>
						<strong>{stats.masteredCount}</strong>
					</div>
					<div class="os-anki-stat">
						<span>Total enrolled</span>
						<strong>{stats.total}</strong>
					</div>
				</div>

				<section class="os-deck-section">
					<div class="os-deck-section-head">
						<h2>7-Day Review Forecast</h2>
						<span>Next scheduled review: {stats.nextDueText}</span>
					</div>
					<div class="os-forecast-chart" role="list" aria-label="Upcoming 7-day review counts">
						{#each stats.forecast as day (day.dateKey)}
							{@const heightPct = day.count > 0 ? Math.max(12, Math.round((day.count / maxForecastCount) * 100)) : 4}
							<div class="os-forecast-col" role="listitem">
								<span class="os-forecast-val">{day.count}</span>
								<div class="os-forecast-track">
									<div
										class="os-forecast-bar"
										class:is-empty={day.count === 0}
										style={`height:${heightPct}%`}
									></div>
								</div>
								<span class="os-forecast-lbl">{day.label}</span>
							</div>
						{/each}
					</div>
				</section>

				<section class="os-deck-section">
					<div class="os-deck-section-head">
						<h2>Topics in Your Deck</h2>
						<span>Due and mastered breakdown by topic</span>
					</div>
					{#if stats.byCategory.length === 0}
						<div class="os-deck-empty">
							Enroll cards in Deck &amp; Packs or click + Review on any question to see topic stats.
						</div>
					{:else}
						<div class="os-cat-breakdown">
							{#each stats.byCategory as row (row.category)}
								{@const masteredPct = row.total > 0 ? Math.round((row.mastered / row.total) * 100) : 0}
								<div class="os-cat-row">
									<div class="os-cat-head">
										<strong>{row.category}</strong>
										<span>
											{row.due} due · {row.mastered}/{row.total} mastered
										</span>
									</div>
									<div class="os-cat-bar">
										<span style={`width:${masteredPct}%`}></span>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</section>
				<section class="os-deck-section">
					<div class="os-deck-section-head">
						<h2>Cognitive Calibration (30d)</h2>
						<span>
							{#if calSummary.sampleCount > 0}
								Brier Score: <strong>{calSummary.brierScore}/100</strong> · {calSummary.biasLabel}
								({calSummary.meanBiasPct >= 0 ? `+${calSummary.meanBiasPct}` : calSummary.meanBiasPct}% bias)
							{:else}
								Use Q / W / E confidence bets before revealing cards to measure metacognition
							{/if}
						</span>
					</div>
					{#if calSummary.sampleCount > 0}
						<div class="os-cal-grid">
							{#each calSummary.buckets as b (b.predicted)}
								<div class="os-cal-bucket">
									<div class="os-cal-bucket-head">
										<strong>{b.label} ({b.expectedPct}%)</strong>
										<span>{b.count} bet{b.count === 1 ? '' : 's'}</span>
									</div>
									<div class="os-cal-bars" aria-label={`${b.label} predicted ${b.expectedPct}% vs actual ${b.actualPct}%`}>
										<div class="os-cal-bar-row">
											<span>Pred</span>
											<div class="os-cal-track"><span class="is-pred" style={`width:${b.expectedPct}%`}></span></div>
											<em>{b.expectedPct}%</em>
										</div>
										<div class="os-cal-bar-row">
											<span>Real</span>
											<div class="os-cal-track"><span class="is-actual" style={`width:${b.count > 0 ? b.actualPct : 0}%`}></span></div>
											<em>{b.count > 0 ? `${b.actualPct}%` : '—'}</em>
										</div>
									</div>
								</div>
							{/each}
						</div>
						{#if calSummary.byTopic.length > 0}
							<div class="os-cal-topics">
								{#each calSummary.byTopic.slice(0, 4) as t (t.category)}
									<span class="os-cal-topic-chip" class:is-over={t.biasPct > 10} class:is-under={t.biasPct < -10}>
										{t.category}: {t.actualPct}% real vs {t.predictedPct}% pred ({t.biasPct >= 0 ? `+${t.biasPct}` : t.biasPct}%)
									</span>
								{/each}
							</div>
						{/if}
					{/if}
				</section>

				<section class="os-deck-section">
					<div class="os-deck-section-head">
						<h2>Weak-Spot Repair Quests ({repairQuests.filter((q) => !q.completed).length} active)</h2>
						<span>Add a 20+ char invariant note &amp; pass 2 Good/Easy recalls to earn +40 Shield progress</span>
					</div>
					{#if repairQuests.length === 0}
						<div class="os-deck-empty">
							No active leeches (3+ lapses) or low-confidence cards. Keep reviewing honestly!
						</div>
					{:else}
						<div class="os-quest-list">
							{#each repairQuests.slice(0, 6) as q (q.cardKey)}
								<div class="os-quest-row" class:is-done={q.completed}>
									<div class="os-quest-main">
										<div class="os-quest-title">
											<strong>{q.title}</strong>
											<span class="os-anki-badge">{q.category}</span>
											{#if q.completed}
												<span class="os-quest-badge is-done">✓ Repaired</span>
											{/if}
										</div>
										<div class="os-quest-steps">
											<span class:is-met={q.hasInvariantNote}>
												{q.hasInvariantNote ? '✓' : '○'} Invariant note
											</span>
											<span aria-hidden="true">·</span>
											<span class:is-met={q.consecutivePasses >= q.requiredPasses}>
												{q.consecutivePasses >= q.requiredPasses ? '✓' : '○'} {q.consecutivePasses}/{q.requiredPasses} recalls
											</span>
										</div>
									</div>
									{#if !q.completed}
										<button
											type="button"
											class="os-note-btn is-primary"
											onclick={() => reviewDeckCard(q.cardKey)}
										>
											Practice
										</button>
									{/if}
								</div>
							{/each}
						</div>
					{/if}
				</section>
			{/if}
		</div>
	</div>

	{#if activeTab === 'review' && currentCard}
		<div class="os-anki-footer">
			{#if !flipped}
				<div class="os-conf-bar" role="group" aria-label="Pre-reveal recall confidence bet">
					<span class="os-conf-label">Confidence bet:</span>
					<div class="os-conf-pills">
						{#each CONFIDENCE_OPTIONS as opt (opt.prob)}
							<button
								type="button"
								class="os-conf-pill"
								aria-pressed={selectedConfidence === opt.prob}
								onclick={() => selectConfidence(opt.prob)}
								title={`Bet ${opt.pctLabel} recall probability (${opt.key.toUpperCase()})`}
							>
								<kbd class="os-kbd">{opt.key.toUpperCase()}</kbd>
								<span>{opt.label}</span>
								<em>{opt.pctLabel}</em>
							</button>
						{/each}
					</div>
					<button
						type="button"
						class="os-conf-strict"
						aria-pressed={strictCalibration}
						onclick={() => gamificationStore.updateContract({ strictCalibrationMode: !strictCalibration })}
						title="Require confidence bet before revealing cards"
					>
						{strictCalibration ? 'Strict ✓' : 'Optional'}
					</button>
				</div>
				<!-- svelte-ignore a11y_autofocus -->
				<button
					bind:this={revealBtnEl}
					id="os-srs-reveal-btn"
					type="button"
					class="os-anki-show-btn"
					autofocus
					onclick={revealAnswer}
				>
					<span>Show Answer</span>
					<kbd class="os-kbd">Space</kbd>
				</button>
			{:else}
				<div class="os-srs-ratings" role="group" aria-label="Rate recall">
					{#each ratingPreviews as p, idx}
						<button
							type="button"
							class="os-rate-btn"
							data-grade={p.grade}
							data-default={p.grade === Rating.Good}
							onclick={() => gradeCurrent(p.grade)}
						>
							<span class="os-rate-ivl">{p.intervalText}</span>
							<span class="os-rate-label">
								<kbd class="os-kbd">{idx + 1}</kbd>
								<strong>{p.label}</strong>
							</span>
							<span class="os-rate-cue">{RATING_CUES[p.grade]}</span>
						</button>
					{/each}
				</div>
			{/if}
			<div class="os-anki-shortcuts" aria-hidden="true">
				<span><kbd>Space</kbd> {flipped ? 'Good' : 'Show'}</span>
				{#if flipped}
					<span><kbd>1–4</kbd> Rate</span>
				{:else}
					<span><kbd>T</kbd> Scratchpad</span>
				{/if}
				<span><kbd>N</kbd> Notes</span>
				<span><kbd>Z</kbd> Undo</span>
				<span><kbd>B</kbd> Skip</span>
				<span><kbd>S</kbd> Pause</span>
				<span><kbd>I</kbd> Info</span>
			</div>
		</div>
	{/if}
</dialog>
