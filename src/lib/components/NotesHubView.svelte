<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import NoteEditor from '$lib/components/NoteEditor.svelte';
	import type { NoteDrawerTarget } from '$lib/components/NotesDrawer.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import { resolveNotePath, resolveNoteTitle } from '$lib/analytics/dashboard';
	import type { NoteRecord } from '$lib/db/dexie';
	import {
		NOTE_TEMPLATES,
		formatRelativeNoteTime,
		getNoteSnippet
	} from '$lib/markdown/render';
	import { notionStore } from '$lib/stores/notion.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { syncStore } from '$lib/stores/sync.svelte';
	import { buildNotesMarkdownExport } from '$lib/sync/backup';

	type ScopeFilter = 'all' | 'item' | 'module' | 'page';

	let searchQuery = $state('');
	let scopeFilter = $state<ScopeFilter>('all');
	let tagFilter = $state<string>('all');
	let selectedTarget = $state<NoteDrawerTarget | null>(null);
	let creatingNew = $state(false);
	let newTitleInput = $state('');
	let newTitleEl = $state<HTMLInputElement | undefined>();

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
					? 'Topic Cheat Sheet'
					: n.scope === 'page'
						? 'Study Note'
						: 'Question Note'
		};
	}

	function scopeLabel(n: NoteRecord): string {
		if (n.scope === 'module') return 'Cheat Sheet';
		if (n.scope === 'page') return 'Study Note';
		return 'Question';
	}

	onMount(async () => {
		await studyStore.ensureLoaded();
		try {
			const keyParam = new URLSearchParams(window.location.search).get('key');
			if (keyParam) {
				const existing = studyStore.getNote(keyParam);
				if (existing) {
					selectedTarget = noteToTarget(existing);
					return;
				}
			}
		} catch {
			// Ignore query parsing errors
		}
		const firstNote = allNotes[0];
		if (firstNote) {
			selectedTarget = noteToTarget(firstNote);
		}
	});

	const allNotes = $derived.by(() => {
		const list = [...studyStore.notesByKey.values()].filter(
			(n) => n.markdown.trim().length > 0 || (n.tags?.length ?? 0) > 0
		);
		list.sort((a, b) => b.updatedAt - a.updatedAt);
		return list;
	});

	const scopeCounts = $derived.by(() => {
		let item = 0;
		let module = 0;
		let page = 0;
		for (const n of allNotes) {
			if (n.scope === 'module') module += 1;
			else if (n.scope === 'page') page += 1;
			else item += 1;
		}
		return { all: allNotes.length, item, module, page };
	});

	const availableTags = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const n of allNotes) {
			for (const t of n.tags ?? []) {
				const clean = t.trim().toLowerCase();
				if (clean) counts.set(clean, (counts.get(clean) ?? 0) + 1);
			}
		}
		return [...counts.entries()]
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
			.map(([tag, count]) => ({ tag, count }));
	});

	const filteredNotes = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return allNotes.filter((n) => {
			if (scopeFilter !== 'all' && n.scope !== scopeFilter) return false;
			if (tagFilter !== 'all' && !(n.tags ?? []).some((t) => t.toLowerCase() === tagFilter)) {
				return false;
			}
			if (!q) return true;
			const title = resolveNoteTitle(n).toLowerCase();
			const tags = (n.tags ?? []).join(' ').toLowerCase();
			return title.includes(q) || tags.includes(q) || n.markdown.toLowerCase().includes(q);
		});
	});

	const activeRecord = $derived(
		selectedTarget ? studyStore.getNote(selectedTarget.noteKey) : undefined
	);
	const activeGuideHref = $derived.by(() => {
		if (!selectedTarget) return null;
		if (selectedTarget.href && selectedTarget.href !== '/') return selectedTarget.href;
		if (activeRecord && (activeRecord.scope === 'item' || activeRecord.scope === 'module')) {
			const p = resolveNotePath(activeRecord);
			if (p && p !== '/') return p;
		}
		return null;
	});

	const activeNotionUrl = $derived(
		selectedTarget ? notionStore.getNotionUrlForNote(selectedTarget.noteKey) : null
	);

	function selectNote(n: NoteRecord) {
		selectedTarget = noteToTarget(n);
		creatingNew = false;
		trackEvent('notes_hub_note_selected', {
			note_key: n.key,
			scope: n.scope,
			page: n.page,
			tags_count: n.tags.length
		});
	}

	async function startNewNote() {
		creatingNew = true;
		newTitleInput = '';
		await tick();
		newTitleEl?.focus();
	}

	async function commitNewNote(e?: Event, templateContent?: string) {
		e?.preventDefault();
		const title =
			newTitleInput.trim() ||
			`Study Note ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
		const key = `page:note-${Date.now().toString(36)}`;
		if (templateContent) {
			await studyStore.saveNote({
				key,
				scope: 'page',
				page: 'custom-notes',
				title,
				markdown: templateContent,
				tags: []
			});
		}
		selectedTarget = {
			noteKey: key,
			scope: 'page',
			page: 'custom-notes',
			title,
			subtitle: 'Study Note'
		};
		creatingNew = false;
		newTitleInput = '';
		trackEvent('notes_hub_new_note_created', {
			used_template: Boolean(templateContent)
		});
	}

	function exportAllNotesMd() {
		if (allNotes.length === 0) {
			roadmapStore.showToast('No saved notes to export yet');
			return;
		}
		const md = buildNotesMarkdownExport(allNotes);
		const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'prepin-notes.md';
		a.click();
		URL.revokeObjectURL(url);
		roadmapStore.showToast(`Exported ${allNotes.length} notes to Markdown`);
		trackEvent('notes_hub_exported', {
			exported_count: allNotes.length
		});
	}

	async function handleNotionAction(openSyncDialog: () => void) {
		if (!syncStore.user || !notionStore.connected || !notionStore.connection?.targetDatabaseId) {
			openSyncDialog();
			return;
		}
		const res = await notionStore.syncNow();
		if (res) {
			roadmapStore.showToast(notionStore.statusMessage || 'Synced notes with Notion');
		} else if (notionStore.errorMessage) {
			roadmapStore.showToast(notionStore.errorMessage);
		}
	}
</script>

<SeoHead
	title="Notes Hub — Prepin"
	description="Browse, search, tag, and edit all your personal Markdown study notes and topic cheat sheets in one place."
	path="/notes"
	noindex={true}
/>

<AppShell activePath="/notes">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Notes Hub</span>
		</nav>
	{/snippet}

	{#snippet children({ openNotesDrawer, openSyncDialog })}
		<div class="cr-notes-hub">
			<header class="cr-notes-hub-head">
				<div class="cr-title-group">
					<h1 class="cr-h1" id="cr-title" tabindex="-1">Notes Hub</h1>
					<SectionInfoTip
						text="View, search, tag, and edit all your question notes, topic cheat sheets, and custom study notes saved on this device in one place."
						label="About Notes Hub"
					/>
				</div>
				<div class="cr-notes-hub-actions">
					<button type="button" class="cr-btn cr-btn--primary" onclick={startNewNote}>
						+ New Note
					</button>
					{#if notionStore.configured || notionStore.connected}
						<button
							type="button"
							class="cr-btn"
							disabled={notionStore.syncing}
							onclick={() => handleNotionAction(openSyncDialog)}
							title={notionStore.connected && notionStore.connection?.targetDatabaseId
								? 'Two-way sync notes with Notion'
								: 'Connect or configure Notion sync'}
						>
							{#if notionStore.syncing}
								Syncing Notion…
							{:else if notionStore.connected && notionStore.connection?.targetDatabaseId}
								Sync Notion
							{:else}
								Connect Notion
							{/if}
						</button>
					{/if}
					<button type="button" class="cr-btn" onclick={exportAllNotesMd}>
						Export .md
					</button>
				</div>
			</header>

			{#if creatingNew}
				<form class="cr-notes-create-bar cr-glass" onsubmit={(e) => commitNewNote(e)}>
					<label class="visually-hidden" for="hub-new-note-title">New note title</label>
					<input
						bind:this={newTitleEl}
						id="hub-new-note-title"
						type="text"
						class="os-switcher-search"
						maxlength="80"
						placeholder="Note title (e.g. Distributed Locks Patterns)…"
						bind:value={newTitleInput}
					/>
					<div class="cr-notes-create-actions">
						<button type="submit" class="cr-btn cr-btn--primary cr-btn--sm">Create Blank</button>
						{#each NOTE_TEMPLATES as tpl (tpl.id)}
							<button
								type="button"
								class="cr-btn cr-btn--sm"
								onclick={() => commitNewNote(undefined, tpl.content)}
							>
								+ {tpl.label}
							</button>
						{/each}
						<button
							type="button"
							class="cr-btn cr-btn--quiet cr-btn--sm"
							onclick={() => (creatingNew = false)}
						>
							Cancel
						</button>
					</div>
				</form>
			{/if}

			<div class="cr-notes-workspace">
				<aside class="cr-notes-sidebar cr-glass" aria-label="Saved notes list">
					<div class="cr-notes-sidebar-top">
						<label class="cr-search cr-notes-search">
							<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-search" /></svg>
							<input
								id="hub-notes-search"
								type="search"
								placeholder="Search notes, topics, #tags…"
								aria-label="Search notes"
								autocomplete="off"
								bind:value={searchQuery}
							/>
						</label>

						<div class="cr-notes-filter-row" role="group" aria-label="Filter notes by scope">
							<button
								type="button"
								class="cr-notes-filter-chip"
								aria-pressed={scopeFilter === 'all'}
								onclick={() => (scopeFilter = 'all')}
							>
								All ({scopeCounts.all})
							</button>
							<button
								type="button"
								class="cr-notes-filter-chip"
								aria-pressed={scopeFilter === 'item'}
								onclick={() => (scopeFilter = 'item')}
							>
								Questions ({scopeCounts.item})
							</button>
							<button
								type="button"
								class="cr-notes-filter-chip"
								aria-pressed={scopeFilter === 'module'}
								onclick={() => (scopeFilter = 'module')}
							>
								Cheat Sheets ({scopeCounts.module})
							</button>
							<button
								type="button"
								class="cr-notes-filter-chip"
								aria-pressed={scopeFilter === 'page'}
								onclick={() => (scopeFilter = 'page')}
							>
								Custom ({scopeCounts.page})
							</button>
						</div>

						{#if availableTags.length > 0}
							<div class="cr-notes-filter-row" role="group" aria-label="Filter notes by tag">
								<button
									type="button"
									class="cr-notes-filter-chip"
									aria-pressed={tagFilter === 'all'}
									onclick={() => (tagFilter = 'all')}
								>
									All tags
								</button>
								{#each availableTags.slice(0, 8) as t (t.tag)}
									<button
										type="button"
										class="cr-notes-filter-chip"
										aria-pressed={tagFilter === t.tag}
										onclick={() => (tagFilter = tagFilter === t.tag ? 'all' : t.tag)}
									>
										#{t.tag} ({t.count})
									</button>
								{/each}
							</div>
						{/if}
					</div>

					<div class="cr-notes-list">
						{#if filteredNotes.length === 0}
							<div class="cr-notes-empty">
								{#if allNotes.length === 0}
									No saved notes yet. Click <strong>+ New Note</strong> or add a note on any
									question or module!
								{:else}
									No notes match the current search or filter.
								{/if}
							</div>
						{:else}
							{#each filteredNotes as note (note.key)}
								{@const noteTitle = resolveNoteTitle(note)}
								{@const snippet = getNoteSnippet(note.markdown, 90)}
								<button
									type="button"
									class="cr-notes-list-item"
									aria-current={selectedTarget?.noteKey === note.key ? 'true' : undefined}
									onclick={() => selectNote(note)}
								>
									<div class="cr-notes-item-head">
										<strong>{noteTitle}</strong>
										<span class="os-switcher-badge">{scopeLabel(note)}</span>
									</div>
									{#if snippet}
										<p class="cr-notes-item-snippet">{snippet}</p>
									{/if}
									<div class="cr-notes-item-foot">
										<span>{formatRelativeNoteTime(note.updatedAt)}</span>
										{#if note.tags.length > 0}
											<span class="cr-notes-item-tags">
												{note.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
											</span>
										{/if}
									</div>
								</button>
							{/each}
						{/if}
					</div>
				</aside>

				<section
					class="cr-notes-editor-pane cr-glass"
					aria-label={selectedTarget ? `Editor for ${selectedTarget.title}` : 'Note editor'}
				>
					{#if selectedTarget}
						<div class="cr-notes-pane-head">
							<div class="cr-notes-pane-meta">
								<span class="cr-notes-pane-kicker">
									{selectedTarget.subtitle || 'Study Note'}
								</span>
								<h2 class="cr-notes-pane-title">{selectedTarget.title}</h2>
							</div>
							<div class="cr-notes-pane-actions">
								{#if activeNotionUrl}
									<a
										class="cr-note-btn cr-detail-link"
										href={activeNotionUrl}
										target="_blank"
										rel="noopener noreferrer"
										title="Open synced page in Notion"
									>
										Notion ↗
									</a>
								{/if}
								{#if activeGuideHref}
									<a class="cr-note-btn cr-detail-link" href={activeGuideHref}>
										Open Guide ↗
									</a>
								{/if}
								<button
									type="button"
									class="cr-note-btn"
									onclick={() => selectedTarget && openNotesDrawer(selectedTarget)}
									title="Open this note in the floating drawer"
								>
									Open in Drawer
								</button>
							</div>
						</div>

						<div class="cr-notes-pane-body">
							<NoteEditor
								noteKey={selectedTarget.noteKey}
								scope={selectedTarget.scope}
								page={selectedTarget.page}
								title={selectedTarget.title}
								variant="drawer"
								autoFocus={false}
							/>
						</div>
					{:else}
						<div class="cr-notes-pane-empty">
							<h3>Select or create a note</h3>
							<p>
								Choose any saved question note or topic cheat sheet from the left, or create a new
								custom study note.
							</p>
							<button type="button" class="cr-btn cr-btn--primary" onclick={startNewNote}>
								+ New Note
							</button>
						</div>
					{/if}
				</section>
			</div>
		</div>
	{/snippet}
</AppShell>

<style>
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
