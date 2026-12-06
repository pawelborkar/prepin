<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import StarRating from '$lib/components/StarRating.svelte';
	import { DATA_STRUCTURE_ENTRIES } from '$lib/seo/catalog';
	import { buildTaxonomyIndexJsonLd } from '$lib/seo/head';

	const title = 'DSA Data Structures — Interview Problem Hubs | Prepin';
	const description = `Explore all ${DATA_STRUCTURE_ENTRIES.length} core data structures (Array, String, Hash Table, Tree, Stack, Matrix, Heap, Linked List, Graph, Trie, Queue, Segment Tree) across 338 unique DSA interview problems.`;

	const jsonLd = buildTaxonomyIndexJsonLd({
		path: '/data-structures',
		title,
		description,
		breadcrumbs: [
			{ name: 'Home', path: '/' },
			{ name: 'Data Structures', path: '/data-structures' }
		],
		entries: DATA_STRUCTURE_ENTRIES
	});
</script>

<SeoHead
	{title}
	{description}
	path="/data-structures"
	keywords={[
		'data structures interview questions',
		'hash table leetcode',
		'binary tree interview problems',
		'heap priority queue problems',
		'graph trie problems'
	]}
	{jsonLd}
/>

<AppShell activePath="/data-structures">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<a href="/dsa">DSA</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Data Structures</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<div class="cr-intro">
			<div class="cr-heading-row">
				<div class="cr-title-group">
					<h1 class="cr-h1" id="cr-title" tabindex="-1">DSA Data Structures</h1>
					<SectionInfoTip
						text="Drill problems organized by underlying data structure—from Arrays and Hash Tables to Trees, Heaps, Graphs, Tries, and Segment Trees."
						label="About DSA Data Structures"
					/>
				</div>
				<a class="cr-btn cr-btn--primary" href="/patterns">Browse Algorithm Patterns</a>
			</div>
		</div>

		<div class="cr-hub-grid">
			{#each DATA_STRUCTURE_ENTRIES as ds}
				<a class="cr-hub-card cr-glass" href={ds.path}>
					<div class="cr-hub-card-top">
						<h2 class="cr-hub-card-title">{ds.name}</h2>
						<span class="cr-tag cr-tag--p0">{ds.problems.length} problems</span>
					</div>
					<div class="cr-hub-card-meta">
						<span class="cr-tag cr-tag--xs cr-diff--easy">Easy {ds.easyCount}</span>
						<span class="cr-tag cr-tag--xs cr-diff--medium">Med {ds.mediumCount}</span>
						<span class="cr-tag cr-tag--xs cr-diff--hard">Hard {ds.hardCount}</span>
						<span>·</span>
						<StarRating rating={ds.avgStars} prefix="Avg" />
					</div>
				</a>
			{/each}
		</div>
	{/snippet}
</AppShell>
