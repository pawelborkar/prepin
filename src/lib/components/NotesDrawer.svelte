<script module lang="ts">
	import type { NoteScope } from '$lib/db/dexie';

	export interface NoteDrawerTarget {
		noteKey: string;
		scope: NoteScope;
		page: string;
		title: string;
		href?: string;
		subtitle?: string;
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { trackEvent } from '$lib/analytics/posthog';
	import { resolveNotePath, resolveNoteTitle } from '$lib/analytics/dashboard';
	import type { NoteRecord } from '$lib/db/dexie';
	import NoteEditor from '$lib/components/NoteEditor.svelte';
	import {
		NOTE_TEMPLATES,
		formatRelativeNoteTime,
		getNoteSnippet
	} from '$lib/markdown/render';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import { createSheetDialogController } from '$lib/utils/dialogSheet';
	import { attachPopoverToggle } from '$lib/utils/popoverAnchor';

	interface Props {
		open: boolean;
		target: NoteDrawerTarget | null;
		activePath?: string;
		onClose: () => void;
		onSelectTarget?: (next: NoteDrawerTarget) => void;
	}

	let { open, target, activePath = '', onClose, onSelectTarget }: Props = $props();

	const sheet = createSheetDialogController();

	let dialogEl = $state<HTMLDialogElement | undefined>();
	let dragHandleEl = $state<HTMLButtonElement | undefined>();
	let switcherBtnEl = $state<HTMLButtonElement | undefined>();
	let switcherPopoverEl = $state<HTMLDivElement | undefined>();
	let switcherSearchEl = $state<HTMLInputElement | undefined>();
	let newNoteBtnEl = $state<HTMLButtonElement | undefined>();
	let newNotePopoverEl = $state<HTMLDivElement | undefined>();
	let newNoteInputEl = $state<HTMLInputElement | undefined>();

	let contextTarget = $state<NoteDrawerTarget | null>(null);
	let switcherQuery = $state('');
	let newNoteTitle = $state('');
	let expanded = $state(false);
	let sheetHeightPx = $state<number | null>(null);
	let isDragging = $state(false);
	let dragStartY = 0;
	let dragStartHeight = 0;
	let lastRawDragHeight = 0;
	let dragMoved = false;

	const currentTarget = $derived(target);

	// Track the originating question/module context so the user can jump back after switching notes
	$effect(() => {
		if (target && !target.noteKey.startsWith('page:note-')) {
			contextTarget = target;
		}
	});

	$effect(() => {
		if (open) {
			void studyStore.ensureLoaded();
			void tick().then(() => {
				if (dialogEl && !dialogEl.open) {
					sheet.resetOnOpen(dialogEl);
					dialogEl.showModal();
				}
			});
		} else if (dialogEl?.open) {
			void sheet.close(dialogEl);
		}
	});

	$effect(() => {
		if (!open) return;
		const cleanups = [
			attachPopoverToggle(switcherPopoverEl, switcherBtnEl, {
				align: 'start',
				onOpen: () => {
					switcherQuery = '';
					void tick().then(() => switcherSearchEl?.focus({ preventScroll: true }));
				}
			}),
			attachPopoverToggle(newNotePopoverEl, newNoteBtnEl, {
				align: 'start',
				onOpen: () => {
					newNoteTitle = '';
					void tick().then(() => newNoteInputEl?.focus({ preventScroll: true }));
				}
			})
		];
		return () => {
			for (const fn of cleanups) fn();
		};
	});

	const savedNotes = $derived.by(() => {
		const list = [...studyStore.notesByKey.values()].filter(
			(n) => n.markdown.trim().length > 0 || (n.tags?.length ?? 0) > 0
		);
		list.sort((a, b) => b.updatedAt - a.updatedAt);
		return list;
	});

	const filteredNotes = $derived.by(() => {
		const q = switcherQuery.trim().toLowerCase();
		if (!q) return savedNotes.slice(0, 24);
		return savedNotes
			.filter((n) => {
				const title = resolveNoteTitle(n).toLowerCase();
				const tags = (n.tags ?? []).join(' ').toLowerCase();
				const body = n.markdown.toLowerCase();
				return title.includes(q) || tags.includes(q) || body.includes(q);
			})
			.slice(0, 24);
	});

	const resolvedGuideHref = $derived.by(() => {
		if (!currentTarget) return null;
		if (currentTarget.href && currentTarget.href !== activePath) {
			return currentTarget.href;
		}
		const rec = studyStore.getNote(currentTarget.noteKey);
		if (rec && (rec.scope === 'item' || rec.scope === 'module')) {
			const path = resolveNotePath(rec);
			if (path && path !== '/' && path !== activePath) return path;
		}
		return null;
	});

	function closePopover(el: HTMLElement | undefined) {
		try {
			if (el && el.matches(':popover-open')) el.hidePopover();
		} catch {
			// Ignore if unsupported
		}
	}

	function selectTarget(next: NoteDrawerTarget) {
		closePopover(switcherPopoverEl);
		closePopover(newNotePopoverEl);
		trackEvent('notes_drawer_switched', {
			note_key: next.noteKey,
			scope: next.scope,
			page: next.page
		});
		onSelectTarget?.(next);
	}

	function noteToTarget(n: NoteRecord): NoteDrawerTarget {
		const title = resolveNoteTitle(n);
		const path = resolveNotePath(n);
		return {
			noteKey: n.key,
			scope: n.scope,
			page: n.page,
			title,
			href: n.scope === 'item' || n.scope === 'module' ? path : undefined,
			subtitle:
				n.scope === 'module'
					? 'Cheat Sheet'
					: n.scope === 'page'
						? 'Study Note'
						: 'Question Note'
		};
	}

	function scopeBadgeLabel(n: NoteRecord): string {
		if (n.scope === 'module') return 'Cheat Sheet';
		if (n.scope === 'page') return 'Note';
		return 'Question';
	}

	async function createCustomNote(e?: Event, templateContent?: string, templateLabel?: string) {
		e?.preventDefault();
		const cleanTitle =
			newNoteTitle.trim() ||
			(templateLabel ? `${templateLabel} Note` : `Study Note ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);
		const noteKey = `page:note-${Date.now().toString(36)}`;
		if (templateContent) {
			await studyStore.saveNote({
				key: noteKey,
				scope: 'page',
				page: 'custom-notes',
				title: cleanTitle,
				markdown: templateContent,
				tags: []
			});
		}
		newNoteTitle = '';
		trackEvent('notes_drawer_new_note', {
			used_template: Boolean(templateContent),
			template_label: templateLabel ?? null
		});
		selectTarget({
			noteKey,
			scope: 'page',
			page: 'custom-notes',
			title: cleanTitle,
			subtitle: 'Study Note'
		});
	}

	function getHeightBounds(): { min: number; max: number } {
		const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
		const max = Math.max(320, Math.round(vh * 0.94));
		const min = Math.min(260, max);
		return { min, max };
	}

	function clampHeight(px: number): number {
		const { min, max } = getHeightBounds();
		return Math.round(Math.max(min, Math.min(max, px)));
	}

	function toggleExpanded() {
		expanded = !expanded;
		sheetHeightPx = null;
	}

	function handlePointerDown(e: PointerEvent) {
		if (e.button !== 0 || !dragHandleEl || !dialogEl) return;
		dragStartY = e.clientY;
		dragStartHeight = dialogEl.getBoundingClientRect().height;
		lastRawDragHeight = dragStartHeight;
		dragMoved = false;
		dragHandleEl.setPointerCapture(e.pointerId);
	}

	function handlePointerMove(e: PointerEvent) {
		if (!dragHandleEl?.hasPointerCapture(e.pointerId)) return;
		const deltaY = dragStartY - e.clientY;
		if (!dragMoved && Math.abs(deltaY) < 4) return;
		dragMoved = true;
		isDragging = true;
		expanded = false;
		lastRawDragHeight = dragStartHeight + deltaY;
		sheetHeightPx = clampHeight(lastRawDragHeight);
	}

	function handleLostCapture() {
		const shouldDismiss = dragMoved && lastRawDragHeight < 160;
		isDragging = false;
		if (shouldDismiss) {
			sheetHeightPx = null;
			void sheet.close(dialogEl);
		}
		dragMoved = false;
	}

	function handleDragHandleKeydown(e: KeyboardEvent) {
		const { min, max } = getHeightBounds();
		const current = sheetHeightPx ?? (dialogEl?.getBoundingClientRect().height || 520);
		let next: number | null = null;
		if (e.key === 'ArrowUp') next = clampHeight(current + 36);
		else if (e.key === 'ArrowDown') next = clampHeight(current - 36);
		else if (e.key === 'Home') next = max;
		else if (e.key === 'End') next = min;
		else if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			toggleExpanded();
			return;
		}
		if (next !== null) {
			e.preventDefault();
			expanded = false;
			sheetHeightPx = next;
		}
	}

	function handleDialogCancel(e: Event) {
		const openPopovers = [switcherPopoverEl, newNotePopoverEl].filter((el) => {
			try {
				return Boolean(el && el.matches(':popover-open'));
			} catch {
				return false;
			}
		});
		if (openPopovers.length > 0) {
			e.preventDefault();
			for (const p of openPopovers) closePopover(p);
			return;
		}
		sheet.onCancel(e, dialogEl);
	}

	function handleDialogClose() {
		sheet.resetOnClose(dialogEl);
		isDragging = false;
		onClose();
	}

	function handleNavigate() {
		closePopover(switcherPopoverEl);
		closePopover(newNotePopoverEl);
		void sheet.close(dialogEl);
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialogEl}
	class="os-dialog os-notes-sheet"
	data-theme={roadmapStore.resolvedTheme}
	data-expanded={expanded}
	data-dragging={isDragging}
	closedby="any"
	aria-label={currentTarget ? `Notes: ${currentTarget.title}` : 'Personal notes'}
	style={sheetHeightPx ? `height:${sheetHeightPx}px` : undefined}
	oncancel={handleDialogCancel}
	onclose={handleDialogClose}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
>
	<button
		bind:this={dragHandleEl}
		type="button"
		class="os-sheet-handle"
		class:is-dragging={isDragging}
		aria-label="Resize notes drawer. Drag or use Up and Down arrow keys to adjust height."
		ondblclick={toggleExpanded}
		onpointerdown={handlePointerDown}
		onpointermove={handlePointerMove}
		onlostpointercapture={handleLostCapture}
		onkeydown={handleDragHandleKeydown}
	>
		<span class="os-sheet-pill" aria-hidden="true"></span>
	</button>

	<header class="os-sheet-head">
		<div class="os-sheet-head-left">
			<div class="os-note-anchor-wrap">
				<button
					bind:this={switcherBtnEl}
					type="button"
					class="os-sheet-pill-btn os-sheet-switcher-btn"
					aria-expanded="false"
					popovertarget="os-note-switcher-pop"
					title="Switch active note"
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
					</svg>
					<span class="os-sheet-switcher-title">{currentTarget?.title ?? 'Select a note'}</span>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m6 9 6 6 6-6" />
					</svg>
				</button>

				<div
					bind:this={switcherPopoverEl}
					id="os-note-switcher-pop"
					class="os-note-popover os-note-popover--switcher"
					popover="auto"
				>
					<div class="os-switcher-search-wrap">
						<label class="cr-search os-switcher-search-box">
							<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
								<circle cx="11" cy="11" r="7" />
								<path d="m16 16 5 5" />
							</svg>
							<input
								bind:this={switcherSearchEl}
								type="search"
								placeholder="Search notes, topics, #tags…"
								aria-label="Filter saved notes"
								autocomplete="off"
								bind:value={switcherQuery}
							/>
						</label>
					</div>

					<div class="os-switcher-list" role="group" aria-label="Available notes">
						{#if contextTarget && contextTarget.noteKey !== currentTarget?.noteKey}
							<button
								type="button"
								class="os-switcher-item"
								onclick={() => contextTarget && selectTarget(contextTarget)}
							>
								<span class="os-switcher-item-top">
									<strong>{contextTarget.title}</strong>
									<span class="os-switcher-badge">Current</span>
								</span>
								<span class="os-switcher-item-sub">
									{contextTarget.subtitle || 'Return to active question'}
								</span>
							</button>
						{/if}

						{#if filteredNotes.length > 0}
							<div class="os-note-popover-head">Saved notes ({savedNotes.length})</div>
							{#each filteredNotes as note (note.key)}
								{@const itemTitle = resolveNoteTitle(note)}
								{@const snippet = getNoteSnippet(note.markdown, 68)}
								<button
									type="button"
									class="os-switcher-item"
									aria-current={currentTarget?.noteKey === note.key ? 'true' : undefined}
									onclick={() => selectTarget(noteToTarget(note))}
								>
									<span class="os-switcher-item-top">
										<strong>{itemTitle}</strong>
										<span class="os-switcher-badge">{scopeBadgeLabel(note)}</span>
									</span>
									<span class="os-switcher-item-sub">
										<span>{snippet || 'Tagged note'}</span>
										<span class="os-switcher-time">{formatRelativeNoteTime(note.updatedAt)}</span>
									</span>
								</button>
							{/each}
						{:else if switcherQuery.trim()}
							<p class="os-switcher-empty">No saved notes match "{switcherQuery.trim()}".</p>
						{:else}
							<p class="os-switcher-empty">No saved notes yet.</p>
						{/if}
					</div>
				</div>
			</div>

			<div class="os-note-anchor-wrap">
				<button
					bind:this={newNoteBtnEl}
					type="button"
					class="os-sheet-pill-btn"
					aria-expanded="false"
					popovertarget="os-new-note-pop"
					title="Create a new study note"
				>
					<span aria-hidden="true">+</span>
					<span>New note</span>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m6 9 6 6 6-6" />
					</svg>
				</button>

				<div
					bind:this={newNotePopoverEl}
					id="os-new-note-pop"
					class="os-note-popover os-note-popover--new"
					popover="auto"
				>
					<form class="os-new-note-form" onsubmit={(e) => createCustomNote(e)}>
						<label class="os-note-popover-label" for="os-new-note-title">New study note</label>
						<div class="os-new-note-row">
							<input
								bind:this={newNoteInputEl}
								id="os-new-note-title"
								type="text"
								class="os-switcher-search"
								maxlength="80"
								placeholder="Note title (e.g. System Design Checklist)…"
								bind:value={newNoteTitle}
							/>
							<button type="submit" class="os-new-note-create">Create</button>
						</div>
					</form>
					<div class="os-note-popover-sep"></div>
					<div class="os-note-popover-head">Start from template</div>
					<div class="os-note-popover-list">
						{#each NOTE_TEMPLATES as tpl (tpl.id)}
							<button
								type="button"
								class="os-note-popover-item"
								onclick={() => createCustomNote(undefined, tpl.content, tpl.label)}
							>
								<span class="os-note-popover-glyph">+</span>
								<span>{tpl.label}</span>
							</button>
						{/each}
					</div>
				</div>
			</div>
		</div>

		<div class="os-sheet-head-right">
			{#if resolvedGuideHref}
				<a class="os-sheet-pill-btn os-sheet-open-link" href={resolvedGuideHref} onclick={handleNavigate}>
					<span>Guide</span>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M7 17 17 7M9 7h8v8" />
					</svg>
				</a>
			{/if}
			{#if activePath !== '/notes'}
				<a
					class="os-sheet-pill-btn os-sheet-open-link"
					href={currentTarget ? `/notes?key=${encodeURIComponent(currentTarget.noteKey)}` : '/notes'}
					onclick={handleNavigate}
				>
					<span>Open in Notes</span>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M7 17 17 7M9 7h8v8" />
					</svg>
				</a>
			{/if}

			<button
				type="button"
				class="os-sheet-close"
				aria-label="Close notes drawer"
				title="Close (Esc)"
				onclick={() => sheet.close(dialogEl)}
			>
				<svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
					<path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
				</svg>
			</button>
		</div>
	</header>

	<div class="os-sheet-body">
		{#if open && currentTarget}
			<NoteEditor
				noteKey={currentTarget.noteKey}
				scope={currentTarget.scope}
				page={currentTarget.page}
				title={currentTarget.title}
				variant="drawer"
				autoFocus={true}
				{expanded}
				onToggleExpand={toggleExpanded}
			/>
		{/if}
	</div>
</dialog>
