<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { trackEvent } from '$lib/analytics/posthog';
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
		estimateNoteReadMinutes,
		formatRelativeNoteTime,
		handleMarkdownTextareaKeydown,
		renderNotePreview,
		type MarkdownFormatAction
	} from '$lib/markdown/render';
	import type { CardSeedInput } from '$lib/srs/fsrs';
	import { studyStore } from '$lib/stores/study.svelte';
	import { attachPopoverToggle, handleToolbarArrowKeydown } from '$lib/utils/popoverAnchor';

	interface Props {
		noteKey: string;
		scope: NoteScope;
		page: string;
		title: string;
		cardSeed?: CardSeedInput;
		placeholder?: string;
		compact?: boolean;
		variant?: 'card' | 'integrated' | 'drawer';
		heading?: string;
		autoFocus?: boolean;
		expanded?: boolean;
		onToggleExpand?: () => void;
		onPopOut?: () => void;
	}

	let {
		noteKey,
		scope,
		page,
		title,
		cardSeed: _cardSeed,
		placeholder = 'Start writing… or choose a template to make a start.',
		compact = false,
		variant = 'card',
		heading,
		autoFocus = false,
		expanded = false,
		onToggleExpand,
		onPopOut
	}: Props = $props();

	const instanceId = $props.id();

	let mode = $state<'write' | 'preview'>('write');
	let userToggledMode = $state(false);
	let languageOverride = $state<string>('auto');
	let draft = $state('');
	let tags = $state<string[]>([]);
	let confidence = $state<1 | 2 | 3 | undefined>(undefined);
	let saveStatus = $state<'idle' | 'saving' | 'saved' | 'cleared'>('idle');
	let copyFeedback = $state<string | null>(null);
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let undoTimer: ReturnType<typeof setTimeout> | undefined;
	let copyTimer: ReturnType<typeof setTimeout> | undefined;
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

	let moreFmtTriggerEl = $state<HTMLButtonElement | undefined>();
	let moreFmtPopoverEl = $state<HTMLDivElement | undefined>();
	let templateTriggerEl = $state<HTMLButtonElement | undefined>();
	let templatePopoverEl = $state<HTMLDivElement | undefined>();
	let optionsTriggerEl = $state<HTMLButtonElement | undefined>();
	let optionsPopoverEl = $state<HTMLDivElement | undefined>();

	const QUICK_NOTE_SNIPPETS = [
		{ id: 'insight', label: '+ Insight', text: 'Key Insight: ' },
		{ id: 'complexity', label: '+ Complexity', text: 'Time: O(n) | Space: O(1)\n' },
		{
			id: 'edge-cases',
			label: '+ Edge Cases',
			text: 'Edge cases: empty input, duplicates, single element\n'
		},
		{ id: 'pitfall', label: '+ Pitfall', text: 'Mistake to avoid: ' },
		{ id: 'approach', label: '+ Approach', text: 'Approach: ' },
		{ id: 'followup', label: '+ Follow-up', text: 'Follow-up: ' }
	] as const;

	let pendingPayload: {
		key: string;
		scope: NoteScope;
		page: string;
		title: string;
		markdown: string;
		tags: string[];
		confidence: 1 | 2 | 3 | null;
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
		clearTimeout(copyTimer);
		flushPendingSave();
	});

	$effect(() => {
		const cleanups = [
			attachPopoverToggle(moreFmtPopoverEl, moreFmtTriggerEl, { align: 'start' }),
			attachPopoverToggle(templatePopoverEl, templateTriggerEl, { align: 'end' }),
			attachPopoverToggle(optionsPopoverEl, optionsTriggerEl, { align: 'end' })
		];
		return () => {
			for (const fn of cleanups) fn();
		};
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
			confidence = existing?.confidence;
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
			confidence = existing?.confidence;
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
	const readMinutes = $derived(estimateNoteReadMinutes(wordCount));
	const existingRecord = $derived(studyStore.getNote(noteKey));
	const customTags = $derived(
		tags.filter((t) => !(PRESET_NOTE_TAGS as readonly string[]).includes(t))
	);
	const hasContent = $derived(draft.trim().length > 0 || tags.length > 0);
	const headingLabel = $derived(heading ?? (scope === 'module' ? 'Topic Cheat Sheet' : 'Notes'));

	function scheduleSave(
		nextMarkdown: string,
		nextTags: string[],
		nextConfidence: 1 | 2 | 3 | undefined = confidence
	) {
		hasLocalDirty = true;
		saveStatus = 'saving';
		clearTimeout(saveTimer);
		const payload = {
			key: noteKey,
			scope,
			page,
			title,
			markdown: nextMarkdown,
			tags: [...nextTags],
			confidence: nextConfidence ?? null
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
		scheduleSave(value, tags, confidence);
	}

	async function insertNoteSnippet(snippet: string, snippetId: string) {
		trackEvent('note_editor_action', {
			action: 'quick_snippet',
			template_id: snippetId,
			scope,
			variant
		});
		if (mode !== 'write') {
			switchMode('write', true);
			await tick();
		}
		const prefix = draft && !draft.endsWith('\n') ? '\n' : '';
		const next = `${draft}${prefix}${snippet}`;
		onInput(next);
		void tick().then(() => {
			if (!textareaEl) return;
			textareaEl.focus({ preventScroll: true });
			const pos = next.length;
			textareaEl.selectionStart = textareaEl.selectionEnd = pos;
		});
	}

	function setPerceivedDifficulty(level: 1 | 2 | 3) {
		undoSnapshot = null;
		const next = confidence === level ? undefined : level;
		confidence = next;
		scheduleSave(draft, tags, next);
		trackEvent('note_editor_action', {
			action: 'perceived_difficulty',
			scope,
			variant
		});
	}

	function switchMode(next: 'write' | 'preview', shouldFocus = false) {
		if (mode !== next) {
			trackEvent('note_editor_action', {
				action: 'mode_switch',
				mode: next,
				scope,
				variant
			});
		}
		userToggledMode = true;
		mode = next;
		if (next === 'write' && shouldFocus) {
			void tick().then(() => textareaEl?.focus({ preventScroll: true }));
		}
	}

	function toggleMode() {
		switchMode(mode === 'write' ? 'preview' : 'write', mode === 'preview');
	}

	function closePopover(el: HTMLElement | undefined) {
		try {
			if (el && el.matches(':popover-open')) el.hidePopover();
		} catch {
			// Ignore if unsupported
		}
	}

	async function runFormat(action: MarkdownFormatAction, fromPopover?: HTMLElement) {
		closePopover(fromPopover);
		trackEvent('note_editor_action', {
			action: 'format',
			format_action: action,
			scope,
			variant
		});
		if (mode !== 'write') {
			switchMode('write', true);
			await tick();
		}
		if (!textareaEl) return;
		applyMarkdownFormat(
			textareaEl,
			action,
			() => draft,
			(next) => onInput(next)
		);
	}

	async function applyTemplate(content: string, templateId?: string) {
		closePopover(templatePopoverEl);
		trackEvent('note_editor_action', {
			action: 'template_inserted',
			template_id: templateId ?? 'custom',
			scope,
			variant
		});
		if (mode !== 'write') {
			switchMode('write', true);
			await tick();
		}
		const next = draft.trim() ? `${draft.trimEnd()}\n\n${content}` : content;
		onInput(next);
		void tick().then(() => {
			if (!textareaEl) return;
			textareaEl.focus({ preventScroll: true });
			const caretPos = next.length;
			textareaEl.selectionStart = textareaEl.selectionEnd = caretPos;
		});
	}

	function toggleTag(tag: string) {
		undoSnapshot = null;
		const adding = !tags.includes(tag);
		const next = adding ? [...tags, tag] : tags.filter((t) => t !== tag);
		tags = next;
		scheduleSave(draft, next);
		trackEvent('note_editor_action', {
			action: 'tag_toggled',
			tag,
			added: adding,
			scope,
			variant
		});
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
			trackEvent('note_editor_action', {
				action: 'custom_tag_added',
				tags_count: next.length,
				scope,
				variant
			});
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
		closePopover(optionsPopoverEl);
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
		trackEvent('note_editor_action', { action: 'cleared', scope, variant });
	}

	function restoreClearedNote() {
		if (!undoSnapshot) return;
		const snap = undoSnapshot;
		undoSnapshot = null;
		clearTimeout(undoTimer);
		draft = snap.markdown;
		tags = [...snap.tags];
		scheduleSave(draft, tags);
		trackEvent('note_editor_action', { action: 'undo_clear', scope, variant });
		void tick().then(() => textareaEl?.focus({ preventScroll: true }));
	}

	async function copyNoteMarkdown() {
		closePopover(optionsPopoverEl);
		if (!draft.trim()) return;
		try {
			await navigator.clipboard.writeText(draft);
			copyFeedback = 'Copied Markdown';
			trackEvent('note_editor_action', { action: 'copied_markdown', scope, variant });
		} catch {
			copyFeedback = 'Copy failed';
		}
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => {
			copyFeedback = null;
		}, 2400);
	}

	function downloadSingleNote() {
		closePopover(optionsPopoverEl);
		if (!draft.trim()) return;
		const slug = (title || noteKey)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 48);
		const tagLine = tags.length ? `\n\nTags: ${tags.map((t) => `#${t}`).join(' ')}` : '';
		const content = `# ${title || noteKey}\n\n${draft.trim()}${tagLine}\n`;
		const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${slug || 'prepin-note'}.md`;
		a.click();
		URL.revokeObjectURL(url);
		trackEvent('note_editor_action', { action: 'downloaded_md', scope, variant });
	}

	function handlePreviewDblClick(e: MouseEvent) {
		const target = e.target as HTMLElement | null;
		if (target?.closest('a, button, pre, code')) return;
		switchMode('write', true);
	}
</script>

<div
	class="os-note-box"
	class:os-note-box--integrated={variant === 'integrated'}
	class:os-note-box--drawer={variant === 'drawer'}
>
	{#if variant !== 'drawer'}
		<div class="os-note-head">
			<div class="os-note-heading-group">
				<span class="os-note-title">
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
					</svg>
					<span>{headingLabel}</span>
				</span>
				{#if activeLanguage !== 'markdown'}
					<span class="os-note-pill-status">
						{formatLanguageLabel(activeLanguage)}
					</span>
				{/if}
			</div>
		</div>
	{/if}

	<div class="os-note-toolbar-row">
		<div
			bind:this={toolbarEl}
			class="os-md-toolbar"
			role="toolbar"
			aria-label="Markdown formatting"
			aria-controls={`note-ta-${instanceId}`}
			{...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
			onkeydown={(e) => handleToolbarArrowKeydown(e, toolbarEl, (i) => (toolbarActiveIndex = i))}
		>
			<div class="os-md-toolbar-group" role="group" aria-label="Text style">
				<button
					type="button"
					class="os-md-tool os-md-tool--glyph"
					tabindex={toolbarActiveIndex === 0 ? 0 : -1}
					title="Heading"
					aria-label="Heading"
					onfocus={() => (toolbarActiveIndex = 0)}
					onclick={() => runFormat('heading')}
				>
					<span>H</span>
				</button>
				<button
					type="button"
					class="os-md-tool os-md-tool--glyph"
					tabindex={toolbarActiveIndex === 1 ? 0 : -1}
					title="Bold (Cmd/Ctrl+B)"
					aria-label="Bold"
					onfocus={() => (toolbarActiveIndex = 1)}
					onclick={() => runFormat('bold')}
				>
					<strong>B</strong>
				</button>
				<button
					type="button"
					class="os-md-tool os-md-tool--glyph"
					tabindex={toolbarActiveIndex === 2 ? 0 : -1}
					title="Italic (Cmd/Ctrl+I)"
					aria-label="Italic"
					onfocus={() => (toolbarActiveIndex = 2)}
					onclick={() => runFormat('italic')}
				>
					<em>I</em>
				</button>
			</div>

			<div class="os-md-toolbar-group" role="group" aria-label="Lists and blocks">
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 3 ? 0 : -1}
					title="Bullet list"
					aria-label="Bullet list"
					onfocus={() => (toolbarActiveIndex = 3)}
					onclick={() => runFormat('list')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M9 6h11M9 12h11M9 18h11" />
						<circle cx="4.5" cy="6" r="1.1" fill="currentColor" stroke="none" />
						<circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
						<circle cx="4.5" cy="18" r="1.1" fill="currentColor" stroke="none" />
					</svg>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 4 ? 0 : -1}
					title="Numbered list"
					aria-label="Numbered list"
					onfocus={() => (toolbarActiveIndex = 4)}
					onclick={() => runFormat('ordered-list')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M10 6h10M10 12h10M10 18h10M4 5h1.5v4M3.5 9h3M3.5 14a1.5 1.5 0 0 1 2.8.8c0 1-2.8 2-2.8 3.2h3" />
					</svg>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 5 ? 0 : -1}
					title="Task checklist"
					aria-label="Checklist"
					onfocus={() => (toolbarActiveIndex = 5)}
					onclick={() => runFormat('checklist')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m3.5 7 1.8 1.8L8.5 5.5M12 7h8.5M3.5 14.5l1.8 1.8 3.2-3.3M12 15h8.5" />
					</svg>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 6 ? 0 : -1}
					title="Blockquote"
					aria-label="Blockquote"
					onfocus={() => (toolbarActiveIndex = 6)}
					onclick={() => runFormat('quote')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.5-1.5 4.2-4 5M19 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.5-1.5 4.2-4 5" />
					</svg>
				</button>
			</div>

			<div class="os-md-toolbar-group" role="group" aria-label="Links, code, and tables">
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 7 ? 0 : -1}
					title="Insert link"
					aria-label="Insert link"
					onfocus={() => (toolbarActiveIndex = 7)}
					onclick={() => runFormat('link')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
						<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
					</svg>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 8 ? 0 : -1}
					title="Inline code (Cmd/Ctrl+E)"
					aria-label="Inline code"
					onfocus={() => (toolbarActiveIndex = 8)}
					onclick={() => runFormat('code')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m8 17-5-5 5-5M16 7l5 5-5 5M14 4l-4 16" />
					</svg>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 9 ? 0 : -1}
					title="Code block"
					aria-label="Code block"
					onfocus={() => (toolbarActiveIndex = 9)}
					onclick={() => runFormat('codeblock')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M8 4a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2M16 4a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2" />
					</svg>
				</button>
				<button
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 10 ? 0 : -1}
					title="Insert table"
					aria-label="Insert table"
					onfocus={() => (toolbarActiveIndex = 10)}
					onclick={() => runFormat('table')}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<rect x="3" y="4" width="18" height="16" rx="2" />
						<path d="M3 10h18M9 4v16" />
					</svg>
				</button>
				<button
					bind:this={moreFmtTriggerEl}
					type="button"
					class="os-md-tool"
					tabindex={toolbarActiveIndex === 11 ? 0 : -1}
					title="More formatting"
					aria-label="More formatting"
					aria-expanded="false"
					popovertarget={`fmt-more-${instanceId}`}
					onfocus={() => (toolbarActiveIndex = 11)}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
						<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
						<circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
					</svg>
				</button>
				<div
					bind:this={moreFmtPopoverEl}
					id={`fmt-more-${instanceId}`}
					class="os-note-popover"
					popover="auto"
				>
					<div class="os-note-popover-list" role="group" aria-label="Additional formatting">
						<button
							type="button"
							class="os-note-popover-item"
							onclick={() => runFormat('strike', moreFmtPopoverEl)}
						>
							<span class="os-note-popover-glyph"><s>S</s></span>
							<span>Strikethrough</span>
						</button>
						<button
							type="button"
							class="os-note-popover-item"
							onclick={() => runFormat('hr', moreFmtPopoverEl)}
						>
							<span class="os-note-popover-glyph">—</span>
							<span>Divider line</span>
						</button>
					</div>
				</div>
			</div>
		</div>

		<div class="os-note-toolbar-right">
			<div class="os-note-anchor-wrap">
				<button
					bind:this={templateTriggerEl}
					type="button"
					class="os-note-pill-ctrl"
					aria-expanded="false"
					popovertarget={`tpl-menu-${instanceId}`}
					title="Insert a structured interview note template"
				>
					<span aria-hidden="true">+</span>
					<span>Template</span>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m6 9 6 6 6-6" />
					</svg>
				</button>
				<div
					bind:this={templatePopoverEl}
					id={`tpl-menu-${instanceId}`}
					class="os-note-popover os-note-popover--end"
					popover="auto"
				>
					<div class="os-note-popover-head">Insert Prepin template</div>
					<div class="os-note-popover-list" role="group" aria-label="Note templates">
						{#each NOTE_TEMPLATES as tpl (tpl.id)}
							<button
								type="button"
								class="os-note-popover-item"
								onclick={() => applyTemplate(tpl.content, tpl.id)}
							>
								<span class="os-note-popover-glyph">+</span>
								<span>{tpl.label}</span>
							</button>
						{/each}
					</div>
				</div>
			</div>

			{#if onToggleExpand}
				<button
					type="button"
					class="os-md-tool os-note-expand-btn"
					aria-pressed={expanded}
					aria-label={expanded ? 'Restore drawer size' : 'Expand drawer'}
					title={expanded ? 'Restore drawer size' : 'Expand drawer'}
					onclick={onToggleExpand}
				>
					{#if expanded}
						<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
							<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7" />
						</svg>
					{:else}
						<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
							<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
						</svg>
					{/if}
				</button>
			{:else if onPopOut}
				<button
					type="button"
					class="os-md-tool os-note-expand-btn"
					title="Open in notes drawer"
					aria-label="Open in notes drawer"
					onclick={onPopOut}
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
					</svg>
				</button>
			{/if}

			<div class="os-note-segment" role="group" aria-label="Editor mode">
				<button
					type="button"
					class="os-note-seg-btn"
					aria-pressed={mode === 'write'}
					onclick={() => switchMode('write', true)}
				>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m8 17-5-5 5-5M16 7l5 5-5 5M14 4l-4 16" />
					</svg>
					<span>Edit</span>
				</button>
				<button
					type="button"
					class="os-note-seg-btn"
					aria-pressed={mode === 'preview'}
					onclick={() => switchMode('preview')}
				>
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
						<circle cx="12" cy="12" r="2.5" />
					</svg>
					<span>Preview</span>
				</button>
			</div>

			<div class="os-note-anchor-wrap">
				<button
					bind:this={optionsTriggerEl}
					type="button"
					class="os-md-tool"
					aria-label="Note options"
					aria-expanded="false"
					popovertarget={`opt-menu-${instanceId}`}
					title="Language, export, and clear"
				>
					<svg class="os-note-ico" viewBox="0 0 24 24" aria-hidden="true">
						<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
						<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
						<circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
					</svg>
				</button>
				<div
					bind:this={optionsPopoverEl}
					id={`opt-menu-${instanceId}`}
					class="os-note-popover os-note-popover--end os-note-popover--wide"
					popover="auto"
				>
					<div class="os-note-popover-field">
						<label class="os-note-popover-label" for={`note-lang-${instanceId}`}>
							Syntax highlighting
						</label>
						<select
							id={`note-lang-${instanceId}`}
							class="os-note-select os-note-select--full"
							bind:value={languageOverride}
						>
							<option value="auto">Auto · {detectedLabel}</option>
							{#each NOTE_EDITOR_LANGUAGES as lang (lang.id)}
								<option value={lang.id}>{lang.label}</option>
							{/each}
						</select>
					</div>
					<div class="os-note-popover-sep"></div>
					<div class="os-note-popover-list">
						<button
							type="button"
							class="os-note-popover-item"
							disabled={!draft.trim()}
							onclick={copyNoteMarkdown}
						>
							<span>Copy Markdown</span>
						</button>
						<button
							type="button"
							class="os-note-popover-item"
							disabled={!draft.trim()}
							onclick={downloadSingleNote}
						>
							<span>Download .md</span>
						</button>
						<button
							type="button"
							class="os-note-popover-item os-note-popover-item--danger"
							disabled={!hasContent}
							onclick={clearNote}
						>
							<span>Clear note</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	</div>

	<div class="os-note-quick-bar">
		<div class="os-note-quick-chips" role="group" aria-label="Quick note snippets">
			<span class="os-note-quick-lbl">Insert:</span>
			{#each QUICK_NOTE_SNIPPETS as snip (snip.id)}
				<button
					type="button"
					class="os-note-quick-chip"
					onclick={() => insertNoteSnippet(snip.text, snip.id)}
				>
					{snip.label}
				</button>
			{/each}
		</div>
		<div class="os-note-diff-group" role="group" aria-label="Perceived difficulty">
			<span class="os-note-quick-lbl">Difficulty:</span>
			<button
				type="button"
				class="os-note-diff-btn is-easy"
				aria-pressed={confidence === 3}
				title="Felt easy / confident"
				onclick={() => setPerceivedDifficulty(3)}
			>
				Easy
			</button>
			<button
				type="button"
				class="os-note-diff-btn is-medium"
				aria-pressed={confidence === 2}
				title="Felt medium / need occasional review"
				onclick={() => setPerceivedDifficulty(2)}
			>
				Med
			</button>
			<button
				type="button"
				class="os-note-diff-btn is-hard"
				aria-pressed={confidence === 1}
				title="Felt hard / tricky — revisit soon"
				onclick={() => setPerceivedDifficulty(1)}
			>
				Hard
			</button>
		</div>
	</div>

	{#if mode === 'write'}
		<label class="visually-hidden" for={`note-ta-${instanceId}`}>Notes for {title}</label>
		<div class="os-hl-editor" class:is-compact={compact}>
			<div class="os-hl-grid">
				<pre class="os-hl-backdrop" aria-hidden="true"><code class={`hljs language-${activeLanguage}`}>{@html highlightedDraft.html}</code></pre>
				<textarea
					bind:this={textareaEl}
					id={`note-ta-${instanceId}`}
					class="os-note-textarea os-hl-input"
					rows={compact ? 3 : 6}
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

	<div class="os-note-tags-bar">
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
	</div>

	<div class="os-note-foot">
		<div class="os-note-status-left" role="status" aria-live="polite">
			{#if undoSnapshot}
				<span class="os-note-undo">
					Cleared ·
					<button type="button" class="os-link-inline" onclick={restoreClearedNote}>Undo</button>
				</span>
			{:else if copyFeedback}
				<span class="os-note-saved-copy">
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m5 12 5 5L20 7" />
					</svg>
					<span>{copyFeedback}</span>
				</span>
			{:else if saveStatus === 'saving'}
				<span class="os-note-saving-copy">Saving…</span>
			{:else}
				<span class="os-note-saved-copy">
					<svg class="os-note-ico os-note-ico--xs" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m5 12 5 5L20 7" />
					</svg>
					<span>Saved on this device</span>
					{#if existingRecord?.updatedAt && hasContent}
						<span class="os-note-rel-time">· {formatRelativeNoteTime(existingRecord.updatedAt)}</span>
					{/if}
				</span>
			{/if}
		</div>

		<div class="os-note-meta-right">
			{#if mode === 'preview' && draft.trim()}
				<span class="os-note-hint-muted">Double-click to edit</span>
				<span aria-hidden="true">·</span>
			{/if}
			<span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
			<span>{readMinutes} min read</span>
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
