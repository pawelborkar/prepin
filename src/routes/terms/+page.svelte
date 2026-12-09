<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import { LAST_MODIFIED } from '$lib/seo/catalog';

	const title = 'Terms of Use — Prepin';
	const description =
		'Terms of use for the Prepin technical interview workbench, curated question guides, local/cloud sync features, and third-party problem links.';
</script>

<SeoHead {title} {description} path="/terms" />

<AppShell activePath="/terms">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Terms</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<article class="cr-question-page">
			<header class="cr-qp-header cr-glass">
				<h1 class="cr-h1" id="cr-title" tabindex="-1">Terms of Use</h1>
				<p class="cr-qp-brief">Last updated: {LAST_MODIFIED}</p>
			</header>

			<section class="cr-qp-card cr-glass" aria-labelledby="terms-use-heading">
				<h2 id="terms-use-heading">1. Educational Use</h2>
				<p class="cr-qp-answer-text">
					Prepin provides educational interview preparation prompts, study notes, and spaced-repetition
					scheduling as-is without warranties of interview outcomes. External links (such as
					LeetCode, MDN, Python docs, and BFE.dev) belong to their respective owners and are
					subject to their own terms.
				</p>
			</section>

			<section class="cr-qp-card cr-glass" aria-labelledby="terms-sync-heading">
				<h2 id="terms-sync-heading">2. User Notes &amp; Backups</h2>
				<p class="cr-qp-answer-text">
					You retain ownership of all Markdown notes and study data you create. While Prepin offers
					optional cloud sync and Notion integration, you are encouraged to keep periodic JSON or
					Markdown exports via Export &amp; Restore.
				</p>
			</section>
		</article>
	{/snippet}
</AppShell>
