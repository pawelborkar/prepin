<script lang="ts">
	import {
		buildAnkiTsvExport,
		buildNotesMarkdownExport,
		exportWorkspaceSnapshot,
		isValidSnapshot,
		mergeWorkspaceSnapshot
	} from '$lib/sync/backup';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import { createSheetDialogController } from '$lib/utils/dialogSheet';
	import '$lib/styles/apple-sheet.css';

	interface Props {
		open: boolean;
		onClose: () => void;
		onRestored?: () => void;
	}

	let { open, onClose, onRestored }: Props = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();
	let fileInputEl: HTMLInputElement | undefined = $state();

	let exportMsg = $state('');
	let exportIsError = $state(false);
	let lastExported = $state<'json' | 'md' | 'tsv' | null>(null);
	let importMode = $state<'merge' | 'replace'>('merge');
	let exportFlashTimer: ReturnType<typeof setTimeout> | undefined;

	const sheet = createSheetDialogController();

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			sheet.resetOnOpen(dialogEl);
			exportMsg = '';
			exportIsError = false;
			void studyStore.ensureLoaded();
			dialogEl.showModal();
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	function handleCloseEvent() {
		sheet.resetOnClose(dialogEl);
		onClose();
	}

	function triggerDownload(filename: string, content: string, mime: string) {
		const blob = new Blob([content], { type: mime });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function flashExported(kind: 'json' | 'md' | 'tsv') {
		lastExported = kind;
		clearTimeout(exportFlashTimer);
		exportFlashTimer = setTimeout(() => {
			lastExported = null;
		}, 1800);
	}

	async function exportJson() {
		const snap = await exportWorkspaceSnapshot();
		triggerDownload(
			`prepin-backup-${new Date().toISOString().slice(0, 10)}.json`,
			JSON.stringify(snap, null, 2),
			'application/json;charset=utf-8'
		);
		exportIsError = false;
		exportMsg = `Exported ${snap.notes.length} notes and ${snap.cards.length} flashcards.`;
		flashExported('json');
	}

	async function exportNotesMd() {
		await studyStore.ensureLoaded();
		const md = buildNotesMarkdownExport([...studyStore.notesByKey.values()]);
		triggerDownload('prepin-notes.md', md, 'text/markdown;charset=utf-8');
		exportIsError = false;
		exportMsg = 'Exported Markdown notes.';
		flashExported('md');
	}

	async function exportAnkiTsv() {
		await studyStore.ensureLoaded();
		const tsv = buildAnkiTsvExport([...studyStore.cardsByKey.values()], studyStore.notesByKey);
		triggerDownload('prepin-anki-deck.tsv', tsv, 'text/tab-separated-values;charset=utf-8');
		exportIsError = false;
		exportMsg = `Exported ${studyStore.cardsByKey.size} flashcards for Anki.`;
		flashExported('tsv');
	}

	async function handleFileImport(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			const parsed = JSON.parse(await file.text());
			if (!isValidSnapshot(parsed)) {
				exportIsError = true;
				exportMsg = 'This file isn’t a valid Prepin backup.';
				return;
			}
			const res = await mergeWorkspaceSnapshot(parsed, importMode);
			await studyStore.reload();
			onRestored?.();
			exportIsError = false;
			exportMsg = `Restored ${res.notes} notes and ${res.cards} flashcards.`;
		} catch (err) {
			exportIsError = true;
			exportMsg = err instanceof Error ? err.message : 'Unable to read backup file.';
		} finally {
			input.value = '';
		}
	}
</script>

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet os-export-sheet"
	data-theme={roadmapStore.resolvedTheme}
	closedby="any"
	aria-labelledby="os-export-dialog-title"
	oncancel={(e) => sheet.onCancel(e, dialogEl)}
	onclose={handleCloseEvent}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
>
	<header class="ap-sheet-header">
		<div class="ap-sheet-title-center">
			<h1 id="os-export-dialog-title">Export &amp; Restore</h1>
			<p class="ap-sheet-meta">
				{studyStore.noteCount} {studyStore.noteCount === 1 ? 'note' : 'notes'} · {studyStore.cardsByKey.size} {studyStore.cardsByKey.size === 1 ? 'flashcard' : 'flashcards'} · {studyStore.dueCount} due
			</p>
		</div>
	</header>

	<div class="ap-sheet-body">
		<section class="ap-group" aria-label="Export">
			<div class="ap-group-header">Export</div>
			<div class="ap-list">
				<button type="button" class="ap-action-row" onclick={exportJson}>
					<span class="ap-list-lead">
						<span class="ap-app-icon ap-app-icon--blue" aria-hidden="true">
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
								<polyline points="14 2 14 8 20 8" />
							</svg>
						</span>
						<span class="ap-row-text">
							<span class="ap-row-title">Full Backup</span>
							<span class="ap-row-sub">Notes, flashcards, and progress · JSON</span>
						</span>
					</span>
					<span class="ap-row-trailing" class:is-done={lastExported === 'json'} aria-hidden="true">
						{#if lastExported === 'json'}
							<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
								<polyline points="20 6 9 17 4 12" />
							</svg>
						{:else}
							<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M12 3v12" />
								<path d="m7 10 5 5 5-5" />
								<path d="M5 20h14" />
							</svg>
						{/if}
					</span>
				</button>

				<button type="button" class="ap-action-row" onclick={exportNotesMd}>
					<span class="ap-list-lead">
						<span class="ap-app-icon ap-app-icon--purple" aria-hidden="true">
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
							</svg>
						</span>
						<span class="ap-row-text">
							<span class="ap-row-title">Markdown Notes</span>
							<span class="ap-row-sub">Organized by topic · MD</span>
						</span>
					</span>
					<span class="ap-row-trailing" class:is-done={lastExported === 'md'} aria-hidden="true">
						{#if lastExported === 'md'}
							<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
								<polyline points="20 6 9 17 4 12" />
							</svg>
						{:else}
							<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M12 3v12" />
								<path d="m7 10 5 5 5-5" />
								<path d="M5 20h14" />
							</svg>
						{/if}
					</span>
				</button>

				<button type="button" class="ap-action-row" onclick={exportAnkiTsv}>
					<span class="ap-list-lead">
						<span class="ap-app-icon ap-app-icon--green" aria-hidden="true">
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
								<rect width="18" height="14" x="3" y="5" rx="2" />
								<path d="M7 10h10M7 14h6" />
							</svg>
						</span>
						<span class="ap-row-text">
							<span class="ap-row-title">Anki Deck</span>
							<span class="ap-row-sub">Flashcards and notes · TSV</span>
						</span>
					</span>
					<span class="ap-row-trailing" class:is-done={lastExported === 'tsv'} aria-hidden="true">
						{#if lastExported === 'tsv'}
							<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
								<polyline points="20 6 9 17 4 12" />
							</svg>
						{:else}
							<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M12 3v12" />
								<path d="m7 10 5 5 5-5" />
								<path d="M5 20h14" />
							</svg>
						{/if}
					</span>
				</button>
			</div>
		</section>

		<section class="ap-group" aria-label="Restore">
			<div class="ap-group-header">Restore</div>
			<div class="ap-list">
				<div class="ap-restore-top">
					<span class="ap-list-lead">
						<span class="ap-app-icon ap-app-icon--amber" aria-hidden="true">
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
								<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
								<polyline points="17 8 12 3 7 8" />
								<line x1="12" x2="12" y1="3" y2="15" />
							</svg>
						</span>
						<span class="ap-row-text">
							<span class="ap-row-title">Import Backup</span>
							<span class="ap-row-sub" class:ap-row-sub--warn={importMode === 'replace'}>
								{importMode === 'merge'
									? 'Adds missing items and keeps newer edits'
									: 'Replaces all notes and flashcards on this device'}
							</span>
						</span>
					</span>
				</div>

				<div class="ap-restore-bar">
					<div class="ap-segmented" role="group" aria-label="Import mode">
						<button
							type="button"
							class="ap-seg-btn"
							class:is-active={importMode === 'merge'}
							aria-pressed={importMode === 'merge'}
							onclick={() => (importMode = 'merge')}
						>
							Merge
						</button>
						<button
							type="button"
							class="ap-seg-btn"
							class:is-active={importMode === 'replace'}
							aria-pressed={importMode === 'replace'}
							onclick={() => (importMode = 'replace')}
						>
							Replace
						</button>
					</div>

					<button
						type="button"
						class="ap-btn ap-btn--choose"
						onclick={() => fileInputEl?.click()}
					>
						Choose File…
					</button>
					<input
						bind:this={fileInputEl}
						type="file"
						accept="application/json,.json"
						hidden
						onchange={handleFileImport}
					/>
				</div>
			</div>
		</section>

		{#if exportMsg}
			<div
				class="ap-feedback"
				class:ap-feedback--error={exportIsError}
				role="status"
				aria-live="polite"
			>
				{exportMsg}
			</div>
		{/if}
	</div>

	<button
		type="button"
		class="ap-close-btn ap-close-btn--floating"
		aria-label="Close"
		onclick={() => sheet.close(dialogEl)}
	>
		<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
			<path d="M18 6 6 18M6 6l12 12" />
		</svg>
	</button>
</dialog>

<style>
	dialog.os-dialog.os-export-sheet {
		width: min(27.5rem, calc(100vw - 1.5rem));
	}

	.ap-sheet-header {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.1rem 3rem 0.85rem;
		background: linear-gradient(180deg, var(--ap-sky-mid) 0%, transparent 100%);
	}

	.ap-sheet-title-center {
		text-align: center;
		display: grid;
		gap: 0.16rem;
	}

	.ap-sheet-header h1 {
		margin: 0;
		font-size: 1.04rem;
		font-weight: 600;
		letter-spacing: -0.02em;
		line-height: 1.2;
	}

	.ap-sheet-meta {
		margin: 0;
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--ap-ink-secondary);
	}

	.ap-sheet-body {
		padding: 0.25rem 1.2rem 1.25rem;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: rgba(128, 128, 138, 0.3) transparent;
		display: grid;
		gap: 1rem;
		flex: 1 1 auto;
	}

	.ap-group {
		display: grid;
		gap: 0.42rem;
	}

	.ap-group-header {
		padding-inline: 0.45rem;
		font-size: 0.75rem;
		font-weight: 600;
		letter-spacing: -0.005em;
		color: var(--ap-ink-secondary);
	}

	.ap-list {
		border-radius: 16px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
		overflow: hidden;
	}

	.ap-action-row {
		width: 100%;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 0.9rem;
		cursor: pointer;
		transition: background 0.14s ease, transform 0.12s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.ap-action-row:hover {
		background: var(--ap-surface-row-hover);
	}

	.ap-action-row:active {
		background: var(--ap-btn-bg);
	}

	.ap-action-row:focus-visible,
	.ap-seg-btn:focus-visible {
		outline: 2px solid #0a84ff;
		outline-offset: -2px;
	}

	.ap-action-row + .ap-action-row {
		border-top: 1px solid var(--ap-border-hairline);
	}

	.ap-list-lead {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
	}

	.ap-app-icon {
		width: 2rem;
		height: 2rem;
		border-radius: 9px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		color: #ffffff;
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.28),
			0 2px 6px rgba(0, 0, 0, 0.18);
	}

	.ap-app-icon--blue {
		background: linear-gradient(180deg, #3299ff 0%, #0a84ff 100%);
	}

	.ap-app-icon--purple {
		background: linear-gradient(180deg, #c969f8 0%, #af52de 100%);
	}

	.ap-app-icon--green {
		background: linear-gradient(180deg, #43dc6c 0%, #28b84c 100%);
	}

	.ap-app-icon--amber {
		background: linear-gradient(180deg, #ffb340 0%, #ff9500 100%);
	}

	.ap-row-text {
		display: grid;
		gap: 0.08rem;
		min-width: 0;
	}

	.ap-row-title {
		font-size: 0.86rem;
		font-weight: 550;
		letter-spacing: -0.012em;
		line-height: 1.25;
	}

	.ap-row-sub {
		font-size: 0.74rem;
		color: var(--ap-ink-secondary);
		line-height: 1.3;
	}

	.ap-row-sub--warn {
		color: #ff9f0a;
	}

	dialog.os-apple-sheet[data-theme='light'] .ap-row-sub--warn {
		color: #b25800;
	}

	.ap-row-trailing {
		width: 1.85rem;
		height: 1.85rem;
		border-radius: 999px;
		background: var(--ap-btn-bg);
		color: var(--ap-ink-secondary);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		transition: background 0.15s ease, color 0.15s ease, transform 0.15s ease;
	}

	.ap-action-row:hover .ap-row-trailing {
		background: rgba(10, 132, 255, 0.16);
		color: #0a84ff;
	}

	.ap-row-trailing.is-done {
		background: rgba(48, 209, 88, 0.18) !important;
		color: #30d158 !important;
		transform: scale(1.06);
	}

	.ap-restore-top {
		padding: 0.75rem 0.9rem;
	}

	.ap-restore-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.65rem 0.9rem;
		border-top: 1px solid var(--ap-border-hairline);
		background: var(--ap-surface-nested);
	}

	.ap-btn--choose {
		background: rgba(10, 132, 255, 0.16);
		border-color: rgba(10, 132, 255, 0.25);
		color: #0a84ff;
		font-weight: 600;
		padding: 0.38rem 0.95rem;
	}

	dialog.os-apple-sheet:not([data-theme='light']) .ap-btn--choose {
		color: #64d2ff;
	}

	.ap-btn--choose:hover {
		background: rgba(10, 132, 255, 0.24);
	}

	.ap-segmented {
		display: inline-grid;
		grid-template-columns: 1fr 1fr;
		padding: 2px;
		border-radius: 9px;
		background: var(--ap-seg-track);
		border: 1px solid var(--ap-border-hairline);
	}

	.ap-seg-btn {
		border: 0;
		background: transparent;
		color: var(--ap-ink-secondary);
		font: inherit;
		font-size: 0.74rem;
		font-weight: 500;
		padding: 0.3rem 0.75rem;
		border-radius: 7px;
		cursor: pointer;
		transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
	}

	.ap-seg-btn:hover:not(.is-active) {
		color: var(--ap-ink);
	}

	.ap-seg-btn.is-active {
		background: var(--ap-seg-active);
		color: var(--ap-ink);
		font-weight: 600;
		box-shadow: var(--ap-seg-shadow);
	}

	@media (max-width: 600px) {
		dialog.os-dialog.os-export-sheet {
			width: calc(100vw - 0.85rem);
			max-height: 92dvh;
			border-radius: 20px;
		}
		.ap-sheet-header {
			padding: 0.95rem 1rem 0.75rem;
		}
		.ap-sheet-body {
			padding: 0.2rem 1rem max(1rem, env(safe-area-inset-bottom, 0px));
		}
	}
</style>
