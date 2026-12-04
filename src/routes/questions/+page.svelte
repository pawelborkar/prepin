<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import {
		CATEGORY_ROUTES,
		QUESTION_ENTRIES,
		type CategoryRouteMeta,
		type QuestionSeoEntry
	} from '$lib/seo/catalog';
	import { buildTaxonomyIndexJsonLd } from '$lib/seo/head';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';

	let search = $state('');
	let selectedCat = $state('all');

	const categoryTabs = CATEGORY_ROUTES.filter((r) => r.slug !== '');

	const filteredEntries = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return QUESTION_ENTRIES.filter((entry) => {
			if (
				selectedCat !== 'all' &&
				!entry.appearances.some((a) => a.category === selectedCat)
			) {
				return false;
			}
			if (!q) return true;
			return [
				entry.item.title,
				entry.item.brief,
				entry.primaryCategory.navLabel,
				...entry.tech,
				...entry.ds,
				...entry.lists
			]
				.filter(Boolean)
				.join(' ')
				.toLowerCase()
				.includes(q);
		});
	});

	const groupedByCategory = $derived.by(() => {
		const groups: Array<{ route: CategoryRouteMeta; items: QuestionSeoEntry[] }> = [];
		const byCat = new Map<string, QuestionSeoEntry[]>();
		for (const entry of filteredEntries) {
			const cat = entry.primaryCategory.category;
			const list = byCat.get(cat) ?? [];
			list.push(entry);
			byCat.set(cat, list);
		}
		for (const route of categoryTabs) {
			const items = byCat.get(route.category);
			if (items && items.length > 0) {
				groups.push({ route, items });
			}
		}
		return groups;
	});

	const title = `All ${QUESTION_ENTRIES.length} Technical Interview Questions & DSA Problems | Prepin`;
	const description = `Complete searchable directory of all ${QUESTION_ENTRIES.length} unique JavaScript, React, Frontend Machine Coding, Blind 75, NeetCode 150, MeetAPro FG 300, Python, PostgreSQL, Redis, Applied AI, and System Design interview questions.`;

	const jsonLd = buildTaxonomyIndexJsonLd({
		path: '/questions',
		title,
		description,
		breadcrumbs: [
			{ name: 'Home', path: '/' },
			{ name: 'All Questions', path: '/questions' }
		],
		entries: []
	});

	const diffClass = (d: string) =>
		d === 'Easy' ? 'cr-diff--easy' : d === 'Medium' ? 'cr-diff--medium' : d === 'Hard' ? 'cr-diff--hard' : '';
</script>

<SeoHead
	{title}
	{description}
	path="/questions"
	keywords={[
		'interview questions directory',
		'javascript react dsa python system design questions',
		'leetcode problem index'
	]}
	{jsonLd}
/>

<AppShell activePath="/questions">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">All Questions ({QUESTION_ENTRIES.length})</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<div class="cr-intro">
			<div class="cr-heading-row">
				<h1 class="cr-h1" id="cr-title" tabindex="-1">
					All Interview Questions &amp; DSA Problems
				</h1>
				<a class="cr-btn cr-btn--primary" href="/">Open Workbench</a>
			</div>
			<p class="cr-intro-copy">
				Browse all {QUESTION_ENTRIES.length} unique interview questions, coding challenges, and
				algorithmic problems across frontend, backend, DSA, AI, and system design.
			</p>
		</div>

		<search class="cr-filters">
			<label class="cr-search">
				<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-search" /></svg>
				<input
					type="search"
					bind:value={search}
					placeholder={`Search all ${QUESTION_ENTRIES.length} questions…`}
					aria-label="Search all questions"
					autocomplete="off"
				/>
			</label>
			<select class="cr-select" bind:value={selectedCat} aria-label="Filter category">
				<option value="all">All categories ({QUESTION_ENTRIES.length})</option>
				{#each categoryTabs as cat}
					<option value={cat.category}>{cat.navLabel}</option>
				{/each}
			</select>
			<span class="cr-filter-note" aria-live="polite">
				{filteredEntries.length} {filteredEntries.length === 1 ? 'question' : 'questions'}
			</span>
		</search>

		<div class="cr-module-stack">
			{#each groupedByCategory as { route, items }}
				<section class="cr-module" aria-labelledby={`dir-cat-${route.category}`}>
					<div class="cr-module-header">
						<div class="cr-module-labels">
							<h2 class="cr-module-name" id={`dir-cat-${route.category}`}>
								<a href={route.path}>{route.h1}</a>
							</h2>
							<div class="cr-module-desc">{route.description}</div>
						</div>
						<a class="cr-note-btn cr-detail-link" href={route.path}>{items.length} items →</a>
					</div>
					<div class="cr-question-list">
						{#each items as entry (entry.slug)}
							{@const completed = roadmapStore.isChecked(entry.item)}
							<div class="cr-question">
								<div class="cr-question-row">
									<a class="cr-question-main cr-question-link" href={entry.path}>
										<span class="cr-q-head">
											<span class="cr-q-title" class:cr-completed={completed}>
												{entry.item.title}
											</span>
											<span class="cr-q-sub">
												{entry.isDsa
													? [...entry.tech, ...entry.ds].join(' · ') || entry.item.brief
													: entry.item.brief}
											</span>
										</span>
										<span class="cr-q-meta">
											{#if !entry.isDsa}
												<span class="cr-tag" class:cr-tag--p0={entry.item.priority === 'P0'}>
													{entry.item.priority}
												</span>
											{/if}
											<span class={`cr-tag ${diffClass(entry.item.difficulty)}`}>
												{entry.item.difficulty}
											</span>
											{#if entry.item.stars}
												<span class="cr-stars">
													<span class="cr-stars-on">{'★'.repeat(entry.item.stars)}</span>
													<span class="cr-stars-off">{'★'.repeat(5 - entry.item.stars)}</span>
												</span>
											{/if}
										</span>
									</a>
								</div>
							</div>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	{/snippet}
</AppShell>
