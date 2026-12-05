<script lang="ts">
	import { tick } from 'svelte';
	import type { NoteScope } from '$lib/db/dexie';
	import NoteEditor from '$lib/components/NoteEditor.svelte';

	export interface NoteDrawerTarget {
		noteKey: string;
		scope: NoteScope;
		page: string;
		title: string;
		href?: string;
		subtitle?: string;
	}

	interface Props {
		open: boolean;
		target: NoteDrawerTarget | null;
		activePath?: string;
		onClose: () => void;
	}

	let { open, target, activePath = '', onClose }: Props = $props();

	let closeBtnEl = $state<HTMLButtonElement | undefined>();
	let lastFocusedEl: HTMLElement | null = null;
	let wasOpen = false;

	$effect(() => {
		if (open && !wasOpen) {
			wasOpen = true;
			lastFocusedEl =
				typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
					? document.activeElement
					: null;
			void tick().then(() => {
				// If NoteEditor didn't autofocus textarea (e.g. Preview mode), focus Done button on drawer open
				if (typeof document !== 'undefined' && !document.activeElement?.closest('.os-side-drawer')) {
					closeBtnEl?.focus({ preventScroll: true });
				}
			});
		} else if (!open && wasOpen) {
			wasOpen = false;
			const toRestore = lastFocusedEl;
			lastFocusedEl = null;
			if (toRestore && toRestore.isConnected) {
				queueMicrotask(() => toRestore.focus({ preventScroll: true }));
			}
		}
	});

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			// Let active custom tag input handle Escape first if open
			if (document.activeElement?.classList.contains('os-tag-input')) return;
			e.preventDefault();
			e.stopPropagation();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	class="os-side-scrim"
	data-open={String(open)}
	aria-hidden="true"
	onclick={onClose}
></div>

<aside
	class="os-side-drawer"
	data-open={String(open)}
	aria-label={target ? `Notes for ${target.title}` : 'Personal notes'}
	aria-hidden={!open}
>
	{#if open && target}
		<div class="os-side-drawer-head">
			<div class="os-side-drawer-meta">
				<span class="os-side-drawer-kicker">
					{target.scope === 'module' ? 'Topic Cheat Sheet' : 'Personal Note'}
					{#if target.subtitle}
						· {target.subtitle}
					{/if}
				</span>
				<h2 class="os-side-drawer-title">{target.title}</h2>
			</div>
			<div class="os-side-drawer-actions">
				{#if target.href && target.href !== activePath}
					<a class="os-note-btn" href={target.href} onclick={onClose}>
						Guide →
					</a>
				{/if}
				<button
					bind:this={closeBtnEl}
					type="button"
					class="os-note-btn"
					onclick={onClose}
					title="Close notes drawer (Esc)"
				>
					Done
				</button>
			</div>
		</div>

		<div class="os-side-drawer-body">
			<NoteEditor
				noteKey={target.noteKey}
				scope={target.scope}
				page={target.page}
				title={target.title}
				variant="integrated"
				autoFocus={true}
			/>
		</div>
	{/if}
</aside>
