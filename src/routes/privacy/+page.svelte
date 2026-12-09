<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import { LAST_MODIFIED } from '$lib/seo/catalog';

	const title = 'Privacy Policy — Prepin';
	const description =
		'How Prepin handles local-first browser storage (IndexedDB), optional Google or GitHub sign-in, Cloudflare D1 cloud sync, and Notion note syncing.';
</script>

<SeoHead {title} {description} path="/privacy" />

<AppShell activePath="/privacy">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Privacy</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<article class="cr-question-page">
			<header class="cr-qp-header cr-glass">
				<h1 class="cr-h1" id="cr-title" tabindex="-1">Privacy Policy</h1>
				<p class="cr-qp-brief">Last updated: {LAST_MODIFIED}</p>
			</header>

			<section class="cr-qp-card cr-glass" aria-labelledby="privacy-local-heading">
				<h2 id="privacy-local-heading">1. Local-First by Default</h2>
				<p class="cr-qp-answer-text">
					Prepin works completely offline without an account. Question completion state, FSRS
					flashcards, review logs, focus session timers, and Markdown notes are stored locally on
					your device using browser IndexedDB and localStorage.
				</p>
			</section>

			<section class="cr-qp-card cr-glass" aria-labelledby="privacy-sync-heading">
				<h2 id="privacy-sync-heading">2. Optional Cloud Sync &amp; OAuth</h2>
				<p class="cr-qp-answer-text">
					If you choose to sign in with Google or GitHub, Prepin stores only the account identifier,
					display name, avatar URL, and encrypted session cookie needed to sync your study state
					to Cloudflare D1 across your devices. If you connect Notion, OAuth access tokens are
					encrypted at rest and used solely to sync notes with the Notion database you select.
				</p>
			</section>

			<section class="cr-qp-card cr-glass" aria-labelledby="privacy-control-heading">
				<h2 id="privacy-control-heading">3. Data Export &amp; Disconnection</h2>
				<p class="cr-qp-answer-text">
					You can export all local notes, flashcards, and progress as JSON/Markdown at any time
					from Export &amp; Restore, disconnect Notion from the Cloud Backup dialog, or clear
					local browser storage directly.
				</p>
			</section>
		</article>
	{/snippet}
</AppShell>
