<script lang="ts">
	import { trackEvent } from '$lib/analytics/posthog';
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
		return () => clearTimeout(exportFlashTimer);
	});

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			sheet.resetOnOpen(dialogEl);
			exportMsg = '';
			exportIsError = false;
			lastExported = null;
			void studyStore.ensureLoaded();
			dialogEl.showModal();
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	function handleCloseEvent() {
		clearTimeout(exportFlashTimer);
		lastExported = null;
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
		trackEvent('workspace_exported', {
			format: 'json',
			notes_count: snap.notes.length,
			cards_count: snap.cards.length
		});
	}

	async function exportNotesMd() {
		await studyStore.ensureLoaded();
		const md = buildNotesMarkdownExport([...studyStore.notesByKey.values()]);
		triggerDownload('prepin-notes.md', md, 'text/markdown;charset=utf-8');
		exportIsError = false;
		exportMsg = 'Exported Markdown notes.';
		flashExported('md');
		trackEvent('workspace_exported', {
			format: 'markdown',
			notes_count: studyStore.notesByKey.size,
			cards_count: studyStore.cardsByKey.size
		});
	}

	async function exportAnkiTsv() {
		await studyStore.ensureLoaded();
		const tsv = buildAnkiTsvExport([...studyStore.cardsByKey.values()], studyStore.notesByKey);
		triggerDownload('prepin-anki-deck.tsv', tsv, 'text/tab-separated-values;charset=utf-8');
		exportIsError = false;
		exportMsg = `Exported ${studyStore.cardsByKey.size} flashcards for Anki.`;
		flashExported('tsv');
		trackEvent('workspace_exported', {
			format: 'anki_tsv',
			notes_count: studyStore.notesByKey.size,
			cards_count: studyStore.cardsByKey.size
		});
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
				trackEvent('workspace_imported', {
					mode: importMode,
					success: false,
					error: 'invalid_snapshot'
				});
				return;
			}
			const res = await mergeWorkspaceSnapshot(parsed, importMode);
			await studyStore.reload();
			onRestored?.();
			exportIsError = false;
			exportMsg = `Restored ${res.notes} notes and ${res.cards} flashcards.`;
			trackEvent('workspace_imported', {
				mode: importMode,
				success: true,
				notes_count: res.notes,
				cards_count: res.cards
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : 'Unable to read backup file.';
			exportIsError = true;
			exportMsg = message;
			trackEvent('workspace_imported', {
				mode: importMode,
				success: false,
				error: message
			});
		} finally {
			input.value = '';
		}
	}
</script>

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet os-sheet-card os-export-card"
	data-theme={roadmapStore.resolvedTheme}
	closedby="any"
	aria-labelledby="os-export-dialog-title"
	oncancel={(e) => sheet.onCancel(e, dialogEl)}
	onclose={handleCloseEvent}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
>
	<div class="ap-hero-stage">
		<div class="ap-hero-sky ap-export-sky" aria-hidden="true"></div>
	</div>

	<div class="ap-sheet-card-body">
		<div class="ap-editorial-head">
			<h2 id="os-export-dialog-title">Export &amp; Restore</h2>
			<p class="ap-editorial-copy ap-export-meta">
				{studyStore.noteCount} {studyStore.noteCount === 1 ? 'note' : 'notes'} · {studyStore.cardsByKey.size} {studyStore.cardsByKey.size === 1 ? 'flashcard' : 'flashcards'} · {studyStore.dueCount} due
			</p>
		</div>

		<button
			type="button"
			class="ap-btn ap-btn--primary ap-btn--action ap-btn--full"
			onclick={exportJson}
		>
			{#if lastExported === 'json'}
				<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<polyline points="20 6 9 17 4 12" />
				</svg>
				<span>Full Backup Exported</span>
			{:else}
				<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<path d="M12 3v12" />
					<path d="m7 10 5 5 5-5" />
					<path d="M5 20h14" />
				</svg>
				<span>Download Full Backup · JSON</span>
			{/if}
		</button>

		<section class="ap-export-formats" aria-label="Other Export Formats">
			<div class="ap-override-row">
				<div class="ap-row-text">
					<div class="ap-row-title">Markdown Notes</div>
					<div class="ap-row-sub">Organized by topic · MD</div>
				</div>
				<button
					type="button"
					class="ap-btn ap-btn--subtle"
					class:ap-btn--done={lastExported === 'md'}
					onclick={exportNotesMd}
				>
					{#if lastExported === 'md'}
						<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<polyline points="20 6 9 17 4 12" />
						</svg>
						<span>Saved</span>
					{:else}
						<span>Export</span>
					{/if}
				</button>
			</div>

			<div class="ap-override-row">
				<div class="ap-row-text">
					<div class="ap-row-title">Anki Deck</div>
					<div class="ap-row-sub">Flashcards and notes · TSV</div>
				</div>
				<button
					type="button"
					class="ap-btn ap-btn--subtle"
					class:ap-btn--done={lastExported === 'tsv'}
					onclick={exportAnkiTsv}
				>
					{#if lastExported === 'tsv'}
						<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<polyline points="20 6 9 17 4 12" />
						</svg>
						<span>Saved</span>
					{:else}
						<span>Export</span>
					{/if}
				</button>
			</div>
		</section>

		<section class="ap-restore-section" aria-label="Restore">
			<div class="ap-restore-head">
				<span class="ap-section-label" id="ap-import-mode-label">Restore</span>
				<div class="ap-segmented" role="group" aria-labelledby="ap-import-mode-label">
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
			</div>

			<div class="ap-override-row">
				<div class="ap-row-text">
					<div class="ap-row-title">Backup File</div>
					<div class="ap-row-sub" class:ap-row-sub--warn={importMode === 'replace'}>
						{importMode === 'merge'
							? 'Adds missing items and keeps newer edits · JSON'
							: 'Replaces all notes and flashcards on this device · JSON'}
					</div>
				</div>
				<button
					type="button"
					class="ap-btn ap-btn--subtle"
					onclick={() => fileInputEl?.click()}
				>
					Choose File…
				</button>
			</div>

			<input
				bind:this={fileInputEl}
				type="file"
				accept="application/json,.json"
				hidden
				onchange={handleFileImport}
			/>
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
	.ap-export-sky {
		background-image: url('/assets/export-hero/export-hero-dark-2x.jpg');
		background-image: image-set(
			url('/assets/export-hero/export-hero-dark-1x.webp') type('image/webp') 1x,
			url('/assets/export-hero/export-hero-dark-2x.webp') type('image/webp') 2x,
			url('/assets/export-hero/export-hero-dark-1x.jpg') type('image/jpeg') 1x,
			url('/assets/export-hero/export-hero-dark-2x.jpg') type('image/jpeg') 2x
		);
	}

	dialog.os-export-card[data-theme='light'] .ap-export-sky {
		background-image: url('/assets/export-hero/export-hero-light-2x.jpg');
		background-image: image-set(
			url('/assets/export-hero/export-hero-light-1x.webp') type('image/webp') 1x,
			url('/assets/export-hero/export-hero-light-2x.webp') type('image/webp') 2x,
			url('/assets/export-hero/export-hero-light-1x.jpg') type('image/jpeg') 1x,
			url('/assets/export-hero/export-hero-light-2x.jpg') type('image/jpeg') 2x
		);
	}

	.ap-export-meta {
		font-variant-numeric: tabular-nums;
	}

	.ap-btn--full {
		width: 100%;
	}

	.ap-export-formats {
		display: grid;
		gap: 0.5rem;
	}

	.ap-row-text {
		min-width: 0;
	}

	.ap-btn--done,
	.ap-btn--done:hover:not(:disabled) {
		background: rgba(48, 209, 88, 0.16);
		border-color: rgba(48, 209, 88, 0.3);
		color: #30d158;
	}

	dialog.os-export-card[data-theme='light'] .ap-btn--done,
	dialog.os-export-card[data-theme='light'] .ap-btn--done:hover:not(:disabled) {
		color: #1a8f38;
	}

	.ap-restore-section {
		border-top: 1px solid var(--ap-border-hairline);
		padding-top: 0.75rem;
		display: grid;
		gap: 0.55rem;
	}

	.ap-restore-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.ap-section-label {
		font-size: 0.78rem;
		font-weight: 550;
		color: var(--ap-ink-secondary);
	}

	.ap-row-sub--warn {
		color: #ff9f0a;
	}

	dialog.os-export-card[data-theme='light'] .ap-row-sub--warn {
		color: #b25800;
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
		padding: 0.28rem 0.72rem;
		border-radius: 7px;
		cursor: pointer;
		touch-action: manipulation;
		transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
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

	.ap-seg-btn:focus-visible {
		outline: 2px solid var(--ap-accent, #0a84ff);
		outline-offset: 1px;
	}

	@media (pointer: coarse) {
		.ap-seg-btn {
			min-height: 36px;
			padding: 0.35rem 0.85rem;
		}
	}
</style>
