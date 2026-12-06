<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import StarRating from '$lib/components/StarRating.svelte';
	import { PATTERN_ENTRIES } from '$lib/seo/catalog';
	import { buildTaxonomyIndexJsonLd } from '$lib/seo/head';

	const indexablePatterns = PATTERN_ENTRIES.filter((p) => p.indexable);
	const nichePatterns = PATTERN_ENTRIES.filter((p) => !p.indexable);

	const title = 'DSA Patterns & Algorithms — Interview Problem Hubs | Prepin';
	const description = `Explore ${indexablePatterns.length} core DSA interview patterns (Dynamic Programming, DFS, BFS, Two Pointers, Binary Search, Sliding Window, Backtracking, Union Find) with problem counts and difficulty breakdowns.`;

	const jsonLd = buildTaxonomyIndexJsonLd({
		path: '/patterns',
		title,
		description,
		breadcrumbs: [
			{ name: 'Home', path: '/' },
			{ name: 'DSA Patterns', path: '/patterns' }
		],
		entries: indexablePatterns
	});
</script>

<SeoHead
	{title}
	{description}
	path="/patterns"
	keywords={[
		'dsa patterns',
		'coding interview patterns',
		'leetcode patterns',
		'dynamic programming problems',
		'sliding window problems'
	]}
	{jsonLd}
/>

<AppShell activePath="/patterns">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<a href="/dsa">DSA</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Patterns &amp; Algorithms</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<div class="cr-intro">
			<div class="cr-heading-row">
				<div class="cr-title-group">
					<h1 class="cr-h1" id="cr-title" tabindex="-1">DSA Patterns &amp; Algorithms</h1>
					<SectionInfoTip
						text="Master coding interviews by pattern. Each hub groups unique problems from Blind 75, NeetCode 150, and MeetAPro FG 300 ranked by real company frequency."
						label="About DSA Patterns & Algorithms"
					/>
				</div>
				<a class="cr-btn cr-btn--primary" href="/data-structures">Browse Data Structures</a>
			</div>
		</div>

		<div class="cr-hub-grid">
			{#each indexablePatterns as pat}
				<a class="cr-hub-card cr-glass" href={pat.path}>
					<div class="cr-hub-card-top">
						<h2 class="cr-hub-card-title">{pat.name}</h2>
						<span class="cr-tag cr-tag--p0">{pat.problems.length} problems</span>
					</div>
					<div class="cr-hub-card-meta">
						<span class="cr-tag cr-tag--xs cr-diff--easy">Easy {pat.easyCount}</span>
						<span class="cr-tag cr-tag--xs cr-diff--medium">Med {pat.mediumCount}</span>
						<span class="cr-tag cr-tag--xs cr-diff--hard">Hard {pat.hardCount}</span>
						<span>·</span>
						<StarRating rating={pat.avgStars} prefix="Avg" />
					</div>
				</a>
			{/each}
		</div>

		{#if nichePatterns.length > 0}
			<section class="cr-taxonomy-strip cr-glass" aria-label="Additional specialized topics">
				<div class="cr-taxonomy-strip-row">
					<span class="cr-taxonomy-strip-label">Specialized tags:</span>
					{#each nichePatterns as pat}
						{#if pat.problems[0]}
							<a class="cr-tag cr-tag--link" href={pat.problems[0].path}>
								{pat.name}: {pat.problems[0].item.title}
							</a>
						{/if}
					{/each}
				</div>
			</section>
		{/if}
	{/snippet}
</AppShell>
