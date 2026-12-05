<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import type { NoteScope } from '$lib/db/dexie';
	import {
		NOTE_EDITOR_LANGUAGES,
		detectNoteLanguage,
		formatLanguageLabel,
		highlightNoteSource
	} from '$lib/markdown/highlight';
	import {
		NOTE_TEMPLATES,
		PRESET_NOTE_TAGS,
		addNoteTag,
		applyMarkdownFormat,
		countNoteWords,
		formatRelativeNoteTime,
		handleMarkdownTextareaKeydown,
		renderNotePreview,
		type MarkdownFormatAction
	} from '$lib/markdown/render';
	import type { CardSeedInput } from '$lib/srs/fsrs';
	import { studyStore } from '$lib/stores/study.svelte';

	interface Props {
		noteKey: string;
		scope: NoteScope;
		page: string;
		title: string;
		cardSeed?: CardSeedInput;
		placeholder?: string;
		compact?: boolean;
		variant?: 'card' | 'integrated';
		heading?: string;
		autoFocus?: boolean;
		onPopOut?: () => void;
	}

	let {
		noteKey,
		scope,
		page,
		title,
		cardSeed: _cardSeed,
		placeholder = 'Write your approach, complexity, edge cases, or gotchas…',
		compact = false,
		variant = 'card',
		heading,
		autoFocus = false,
		onPopOut
	}: Props = $props();

	const instanceId = $props.id();

	let mode = $state<'write' | 'preview'>('write');
	let userToggledMode = $state(false);
	let languageOverride = $state<string>('auto');
	let draft = $state('');
	let tags = $state<string[]>([]);
	let saveStatus = $state<'idle' | 'saving' | 'saved' | 'cleared'>('idle');
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let undoTimer: ReturnType<typeof setTimeout> | undefined;
	let undoSnapshot = $state<{ markdown: string; tags: string[] } | null>(null);
	let addingTag = $state(false);
	let customTagInput = $state('');
	let hasLocalDirty = $state(false);
	let lastLoadedUpdatedAt = $state(0);
	let loadedForKey = $state('');

	let textareaEl = $state<HTMLTextAreaElement | undefined>();
	let tagInputEl = $state<HTMLInputElement | undefined>();
	let toolbarEl = $state<HTMLDivElement | undefined>();
	let toolbarActiveIndex = $state(0);

	let pendingPayload: {
		key: string;
		scope: NoteScope;
		page: string;
		title: string;
		markdown: string;
		tags: string[];
	} | null = null;

	function flushPendingSave() {
		if (!pendingPayload) return;
		const payload = pendingPayload;
		pendingPayload = null;
		clearTimeout(saveTimer);
		saveTimer = undefined;
		hasLocalDirty = false;
		void studyStore.saveNote(payload);
	}

	onMount(() => {
		void studyStore.ensureLoaded();
	});

	onDestroy(() => {
		clearTimeout(undoTimer);
		flushPendingSave();
	});

	$effect(() => {
		const existing = studyStore.getNote(noteKey);
		const existingUpdatedAt = existing?.updatedAt ?? 0;

		if (loadedForKey !== noteKey) {
			flushPendingSave();
			clearTimeout(undoTimer);
			undoSnapshot = null;
			loadedForKey = noteKey;
			lastLoadedUpdatedAt = existingUpdatedAt;
			hasLocalDirty = false;
			userToggledMode = false;
			languageOverride = 'auto';
			addingTag = false;
			customTagInput = '';
			draft = existing?.markdown ?? '';
			tags = existing?.tags ? [...existing.tags] : [];
			saveStatus = 'idle';
			mode = draft.trim() ? 'preview' : 'write';

			if (autoFocus && mode === 'write') {
				void tick().then(() => textareaEl?.focus({ preventScroll: true }));
			}
			return;
		}

		// Sync external updates (initial IndexedDB hydration or cloud/file restore) without clobbering active typing
		if (!hasLocalDirty && !pendingPayload && existingUpdatedAt !== lastLoadedUpdatedAt) {
			lastLoadedUpdatedAt = existingUpdatedAt;
			draft = existing?.markdown ?? '';
			tags = existing?.tags ? [...existing.tags] : [];
			if (!userToggledMode) {
				mode = draft.trim() ? 'preview' : 'write';
			}
		}
	});

	const detection = $derived(detectNoteLanguage(draft));
	const activeLanguage = $derived(
		languageOverride === 'auto' ? detection.language : languageOverride
	);
	const detectedLabel = $derived(formatLanguageLabel(detection.language));
	const highlightedDraft = $derived(
		highlightNoteSource(draft, languageOverride === 'auto' ? 'auto' : languageOverride)
	);
	const previewHtml = $derived(renderNotePreview(draft, activeLanguage));
	const wordCount = $derived(countNoteWords(draft));
	const existingRecord = $derived(studyStore.getNote(noteKey));
	const customTags = $derived(
		tags.filter((t) => !(PRESET_NOTE_TAGS as readonly string[]).includes(t))
	);
	const hasContent = $derived(draft.trim().length > 0 || tags.length > 0);
	const headingLabel = $derived(heading ?? (scope === 'module' ? 'Topic Cheat Sheet' : 'Notes'));

	function scheduleSave(nextMarkdown: string, nextTags: string[]) {
		hasLocalDirty = true;
		saveStatus = 'saving';
		clearTimeout(saveTimer);
		const payload = {
			key: noteKey,
			scope,
			page,
			title,
			markdown: nextMarkdown,
			tags: [...nextTags]
		};
		pendingPayload = payload;
		saveTimer = setTimeout(async () => {
			if (pendingPayload === payload) pendingPayload = null;
			await studyStore.saveNote(payload);
			if (loadedForKey === payload.key) {
				hasLocalDirty = false;
				lastLoadedUpdatedAt = studyStore.getNote(payload.key)?.updatedAt ?? 0;
				saveStatus = payload.markdown.trim() || payload.tags.length ? 'saved' : 'idle';
			}
		}, 320);
	}

	function onInput(value: string) {
		undoSnapshot = null;
		draft = value;
		scheduleSave(value, tags);
	}

	function switchMode(next: 'write' | 'preview', shouldFocus = false) {
		userToggledMode = true;
		mode = next;
		if (next === 'write' && shouldFocus) {
			void tick().then(() => textareaEl?.focus());
		}
	}

	function toggleMode() {
		switchMode(mode === 'write' ? 'preview' : 'write', mode === 'preview');
	}

	function runFormat(action: MarkdownFormatAction) {
		if (!textareaEl) return;
		applyMarkdownFormat(
			textareaEl,
			action,
			() => draft,
			(next) => onInput(next)
		);
	}

	function applyTemplate(content: string) {
		const next = draft.trim() ? `${draft.trimEnd()}\n\n${content}` : content;
		onInput(next);
		void tick().then(() => {
			if (!textareaEl) return;
			textareaEl.focus();
			const caretPos = next.length;
			textareaEl.selectionStart = textareaEl.selectionEnd = caretPos;
		});
	}

	function toggleTag(tag: string) {
		undoSnapshot = null;
		const next = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
		tags = next;
		scheduleSave(draft, next);
	}

	async function openCustomTagInput() {
		addingTag = true;
		await tick();
		tagInputEl?.focus();
	}

	function commitCustomTag(closeAfter = true) {
		const next = addNoteTag(tags, customTagInput);
		customTagInput = '';
		if (next.length !== tags.length) {
			undoSnapshot = null;
			tags = next;
			scheduleSave(draft, next);
		}
		if (closeAfter) {
			addingTag = false;
		}
	}

	function handleCustomTagKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ',') {
			e.preventDefault();
			commitCustomTag(true);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			customTagInput = '';
			addingTag = false;
		}
	}

	function clearNote() {
		if (!hasContent) return;
		undoSnapshot = { markdown: draft, tags: [...tags] };
		draft = '';
		tags = [];
		switchMode('write', true);
		scheduleSave('', []);
		clearTimeout(undoTimer);
		undoTimer = setTimeout(() => {
			undoSnapshot = null;
		}, 8000);
	}

	function restoreClearedNote() {
		if (!undoSnapshot) return;
		const snap = undoSnapshot;
		undoSnapshot = null;
		clearTimeout(undoTimer);
		draft = snap.markdown;
		tags = [...snap.tags];
		scheduleSave(draft, tags);
		void tick().then(() => textareaEl?.focus());
	}

	function handleToolbarKeydown(e: KeyboardEvent) {
		if (typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype) return;
		if (!toolbarEl) return;
		const buttons = Array.from(toolbarEl.querySelectorAll<HTMLButtonElement>('button'));
		if (!buttons.length) return;
		const currentIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
		if (currentIdx === -1) return;

		const isRtl = getComputedStyle(toolbarEl).direction === 'rtl';
		let nextIdx: number | null = null;
		if (e.key === 'ArrowRight') {
			nextIdx = (currentIdx + (isRtl ? -1 : 1) + buttons.length) % buttons.length;
		} else if (e.key === 'ArrowLeft') {
			nextIdx = (currentIdx + (isRtl ? 1 : -1) + buttons.length) % buttons.length;
		} else if (e.key === 'Home') {
			nextIdx = 0;
		} else if (e.key === 'End') {
			nextIdx = buttons.length - 1;
		}
		if (nextIdx !== null) {
			e.preventDefault();
			toolbarActiveIndex = nextIdx;
			buttons[nextIdx]?.focus();
		}
	}

	function handlePreviewDblClick(e: MouseEvent) {
		const target = e.target as HTMLElement | null;
		if (target?.closest('a, button, pre, code')) return;
		switchMode('write', true);
	}
</script>

<div class="os-note-box" class:os-note-box--integrated={variant === 'integrated'}>
	<div class="os-note-head">
		<div class="os-note-heading-group">
			<span class="os-note-title">
				<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
					<path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
				</svg>
				<span>{headingLabel}</span>
			</span>
			{#if saveStatus === 'saving'}
				<span class="os-note-pill-status is-saving" role="status">Saving…</span>
			{:else if saveStatus === 'saved'}
				<span class="os-note-pill-status is-saved" role="status">Saved</span>
			{:else if existingRecord?.updatedAt && hasContent}
				<span class="os-note-pill-status">
					{formatRelativeNoteTime(existingRecord.updatedAt)}
				</span>
			{/if}
		</div>

		<div class="os-note-actions">
			<label class="visually-hidden" for={`note-lang-${instanceId}`}>
				Syntax language for {title}
			</label>
			<select
				id={`note-lang-${instanceId}`}
				class="os-note-select"
				bind:value={languageOverride}
				title="Syntax highlight language"
			>
				<option value="auto">Auto · {detectedLabel}</option>
				{#each NOTE_EDITOR_LANGUAGES as lang (lang.id)}
					<option value={lang.id}>{lang.label}</option>
				{/each}
			</select>

			<div class="os-note-segment" role="group" aria-label="Editor mode">
				<button
					type="button"
					class="os-note-seg-btn"
					aria-pressed={mode === 'write'}
					onclick={() => switchMode('write', true)}
				>
					Write
				</button>
				<button
					type="button"
					class="os-note-seg-btn"
					aria-pressed={mode === 'preview'}
					onclick={() => switchMode('preview')}
				>
					Preview
				</button>
			</div>

			{#if onPopOut}
				<button
					type="button"
					class="os-note-btn os-note-icon-action"
					title="Open in side notes drawer"
					aria-label="Open in side notes drawer"
					onclick={onPopOut}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
					</svg>
				</button>
			{/if}

			{#if hasContent}
				<button
					type="button"
					class="os-note-btn os-note-clear-btn"
					title="Clear note (can undo)"
					onclick={clearNote}
				>
					Clear
				</button>
			{/if}
		</div>
	</div>

	{#if mode === 'write'}
		<div
			bind:this={toolbarEl}
			class="os-md-toolbar"
			role="toolbar"
			aria-label="Markdown formatting"
			aria-controls={`note-ta-${instanceId}`}
			{...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
			onkeydown={handleToolbarKeydown}
		>
			<div class="os-md-toolbar-group" role="group" aria-label="Inline formatting">
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 0 ? 0 : -1}
					title="Bold (Cmd/Ctrl+B)"
					aria-label="Bold"
					onfocus={() => (toolbarActiveIndex = 0)}
					onclick={() => runFormat('bold')}
				>
					<strong>B</strong>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 1 ? 0 : -1}
					title="Inline code (Cmd/Ctrl+E)"
					aria-label="Inline code"
					onfocus={() => (toolbarActiveIndex = 1)}
					onclick={() => runFormat('code')}
				>
					<code>&lt;/&gt;</code>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 2 ? 0 : -1}
					title="Code block"
					aria-label="Code block"
					onfocus={() => (toolbarActiveIndex = 2)}
					onclick={() => runFormat('codeblock')}
				>
					<code>{'{}'}</code>
				</button>
			</div>

			<span class="os-md-sep" role="separator" aria-orientation="vertical"></span>

			<div class="os-md-toolbar-group" role="group" aria-label="Structure and links">
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 3 ? 0 : -1}
					title="Bullet list"
					aria-label="Bullet list"
					onfocus={() => (toolbarActiveIndex = 3)}
					onclick={() => runFormat('list')}
				>
					• List
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 4 ? 0 : -1}
					title="Checklist"
					aria-label="Checklist"
					onfocus={() => (toolbarActiveIndex = 4)}
					onclick={() => runFormat('checklist')}
				>
					☑ Task
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 5 ? 0 : -1}
					title="Insert link"
					aria-label="Insert link"
					onfocus={() => (toolbarActiveIndex = 5)}
					onclick={() => runFormat('link')}
				>
					Link
				</button>
			</div>
		</div>

		<label class="visually-hidden" for={`note-ta-${instanceId}`}>Notes for {title}</label>
		<div class="os-hl-editor" class:is-compact={compact}>
			<div class="os-hl-grid">
				<pre class="os-hl-backdrop" aria-hidden="true"><code class={`hljs language-${activeLanguage}`}>{@html highlightedDraft.html}</code></pre>
				<textarea
					bind:this={textareaEl}
					id={`note-ta-${instanceId}`}
					class="os-note-textarea os-hl-input"
					rows={compact ? 3 : 5}
					spellcheck="false"
					value={draft}
					{placeholder}
					oninput={(e) => onInput(e.currentTarget.value)}
					onkeydown={(e) =>
						handleMarkdownTextareaKeydown(
							e,
							() => draft,
							(next) => onInput(next),
							toggleMode
						)}
				></textarea>
			</div>
		</div>

		{#if !draft.trim()}
			<div class="os-template-row" aria-label="Quick note templates">
				<span class="os-template-label">Templates:</span>
				{#each NOTE_TEMPLATES as tpl (tpl.id)}
					<button
						type="button"
						class="os-template-chip"
						onclick={() => applyTemplate(tpl.content)}
					>
						+ {tpl.label}
					</button>
				{/each}
			</div>
		{/if}
	{:else}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="os-note-preview" ondblclick={handlePreviewDblClick}>
			{#if draft.trim()}
				{@html previewHtml}
			{:else}
				<p class="os-note-empty-copy">
					No notes written yet.
					<button type="button" class="os-link-inline" onclick={() => switchMode('write', true)}>
						Start writing
					</button>
				</p>
			{/if}
		</div>
	{/if}

	<div class="os-note-foot">
		<div class="os-tag-row" role="group" aria-label="Note tags">
			{#each PRESET_NOTE_TAGS as tag}
				<button
					type="button"
					class="os-chip"
					aria-pressed={tags.includes(tag)}
					onclick={() => toggleTag(tag)}
				>
					#{tag}
				</button>
			{/each}
			{#each customTags as tag (tag)}
				<button
					type="button"
					class="os-chip os-chip--custom"
					aria-pressed="true"
					title={`Remove #${tag}`}
					onclick={() => toggleTag(tag)}
				>
					<span>#{tag}</span>
					<span aria-hidden="true" class="os-chip-x">×</span>
				</button>
			{/each}
			{#if addingTag}
				<input
					bind:this={tagInputEl}
					type="text"
					class="os-tag-input"
					maxlength="24"
					bind:value={customTagInput}
					placeholder="tag…"
					aria-label="Add custom tag"
					onkeydown={handleCustomTagKeydown}
					onblur={() => commitCustomTag(true)}
				/>
			{:else}
				<button
					type="button"
					class="os-chip os-chip--add"
					aria-label="Add custom tag"
					onclick={openCustomTagInput}
				>
					+ Tag
				</button>
			{/if}
		</div>

		<div class="os-note-meta-right" role="status" aria-live="polite">
			{#if undoSnapshot}
				<span class="os-note-undo">
					Cleared ·
					<button type="button" class="os-link-inline" onclick={restoreClearedNote}>Undo</button>
				</span>
			{:else if mode === 'preview' && draft.trim()}
				<span class="os-note-words">Double-click to edit · {wordCount}w</span>
			{:else if draft.trim()}
				<span class="os-note-words">{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
			{:else}
				<span class="os-note-words">Auto-saves locally</span>
			{/if}
		</div>
	</div>
</div>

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
