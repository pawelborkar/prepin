<script lang="ts">
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import EnrollButton from '$lib/components/EnrollButton.svelte';
	import NoteEditor from '$lib/components/NoteEditor.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import { questionToCardSeed } from '$lib/data/interviewQuestions';
	import { highlightCode } from '$lib/markdown/highlight';
	import { inferCodeLanguage } from '$lib/srs/fsrs';
	import {
		categoryRouteByCategory,
		dataStructureEntryBySlug,
		formatKindLabel,
		patternEntryBySlug,
		slugify
	} from '$lib/seo/catalog';
	import { buildQuestionJsonLd } from '$lib/seo/head';
	import { formatFocusDuration, trackGroupForCategory } from '$lib/focus/protocol';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const entry = $derived(data.entry);
	const item = $derived(entry.item);
	const primaryCategory = $derived(entry.primaryCategory);
	const completed = $derived(roadmapStore.isChecked(item));
	const qFocusMs = $derived(focusStore.getQuestionFocusMs(item.pKey));
	const qTaskId = $derived(`${item.pKey}:solve`);
	const qFocusing = $derived(focusStore.isContextActive(qTaskId));

	const listSlugToCategory: Record<string, string> = {
		'MeetAPro FG 300': 'dsa',
		'Blind 75': 'blind75',
		'NeetCode 150': 'neetcode150'
	};

	const title = $derived.by(() => {
		if (entry.isDsa) {
			return `${item.title} (${item.difficulty}) — DSA Guide | Prepin`;
		}
		if (item.answer?.trim()) {
			return `${item.title} — ${primaryCategory.navLabel} Q&A | Prepin`;
		}
		return `${item.title} — ${primaryCategory.navLabel} Prompt | Prepin`;
	});

	const description = $derived.by(() => {
		if (entry.isDsa) {
			const meta = [
				item.difficulty,
				item.stars ? `${item.stars}/5★ frequency` : '',
				entry.tech.length ? `Patterns: ${entry.tech.join(', ')}` : '',
				entry.ds.length ? `Data structures: ${entry.ds.join(', ')}` : '',
				item.freqSummary || ''
			]
				.filter(Boolean)
				.join(' · ');
			return `${item.title} — ${meta}. Track completion, notes, and FSRS flashcards on Prepin.`;
		}
		return `${item.brief} (${primaryCategory.navLabel} · ${item.priority} · ${item.difficulty}). Practice with model guidance, personal Markdown notes, and FSRS flashcards.`;
	});

	const keywords = $derived(
		[
			item.title,
			primaryCategory.navLabel,
			item.difficulty,
			...entry.tech,
			...entry.ds,
			...entry.lists
		].filter(Boolean)
	);

	const jsonLd = $derived(buildQuestionJsonLd(entry, title, description));

	const codeLang = $derived(inferCodeLanguage(primaryCategory.category));
	const highlightedCode = $derived(item.code ? highlightCode(item.code, codeLang).html : '');
	const highlightedOutput = $derived(item.output ? highlightCode(item.output, codeLang).html : '');

	const diffClass = (d: string) =>
		d === 'Easy' ? 'cr-diff--easy' : d === 'Medium' ? 'cr-diff--medium' : d === 'Hard' ? 'cr-diff--hard' : '';

	const extractedRequirements = $derived.by(() => {
		if (entry.isDsa || item.answer?.trim()) return [];
		return item.brief
			.split(/[.;]+/)
			.map((s) => s.trim())
			.filter((s) => s.length > 6);
	});
</script>

<SeoHead
	{title}
	{description}
	path={entry.path}
	ogType="article"
	{keywords}
	{jsonLd}
/>

<AppShell activePath={primaryCategory.path}>
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<a href={primaryCategory.path}>{primaryCategory.navLabel}</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">{item.title}</span>
		</nav>
	{/snippet}

	{#snippet children({ openReviewDialog, openNotesDrawer })}
		<article class="cr-question-page">
			<header class="cr-qp-header cr-glass">
				<div class="cr-qp-badges">
					<a class="cr-tag cr-tag--link" href={primaryCategory.path}>
						{primaryCategory.h1}
					</a>
					{#if !entry.isDsa}
						<span class="cr-tag">{formatKindLabel(item.kind)}</span>
						<span class="cr-tag" class:cr-tag--p0={item.priority === 'P0'}>{item.priority}</span>
					{/if}
					<span class={`cr-tag ${diffClass(item.difficulty)}`}>{item.difficulty}</span>
					{#if qFocusMs > 0}
						<span class="cr-tag cr-tag--focus" title="Focus time spent on this question">
							⏱ {formatFocusDuration(qFocusMs)}
						</span>
					{/if}
					{#if item.stars}
						<span class="cr-stars" title={`Interview frequency ${item.stars}/5`}>
							<span class="cr-stars-on">{'★'.repeat(item.stars)}</span>
							<span class="cr-stars-off">{'★'.repeat(5 - item.stars)}</span>
						</span>
					{/if}
				</div>

				<h1 class="cr-h1" id="cr-title" tabindex="-1">{item.title}</h1>
				<p class="cr-qp-brief">{item.brief}</p>

				<div class="cr-qp-actions">
					<label class="cr-btn cr-qp-check-btn">
						<input
							type="checkbox"
							checked={completed}
							onchange={(e) => roadmapStore.setCheck(item, e.currentTarget.checked, 'question_page')}
						/>
						<span>{completed ? 'Completed ✓' : 'Mark completed'}</span>
					</label>

					<EnrollButton
						seed={questionToCardSeed(item)}
						compact={false}
						onOpenReview={(k) => openReviewDialog('review', k)}
						onToggled={(added) =>
							roadmapStore.showToast(
								added ? 'Added to Daily Review' : 'Removed from Daily Review'
							)}
					/>

					<button
						type="button"
						class="cr-btn"
						class:cr-note-btn--focus={qFocusing}
						aria-pressed={qFocusing}
						onclick={() =>
							focusStore.requestFocus({
								source: 'prepin',
								trackGroup: trackGroupForCategory(primaryCategory.category),
								topicId: primaryCategory.category,
								topicLabel: primaryCategory.navLabel,
								questionKey: item.pKey,
								questionTitle: item.title,
								taskId: qTaskId,
								taskKind: 'solve',
								taskLabel: item.title
							})}
					>
						<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-timer" /></svg>
						<span>{qFocusing ? `Focusing · ${focusStore.formattedRemaining}` : 'Focus (25m)'}</span>
					</button>

					{#if item.ref}
						<a
							class="cr-btn cr-btn--primary"
							href={item.ref}
							target="_blank"
							rel="noopener noreferrer"
							onclick={() =>
								trackEvent('question_external_link_clicked', {
									question_key: item.pKey,
									question_title: item.title,
									category: primaryCategory.category,
									is_dsa: entry.isDsa,
									source: 'question_page'
								})}
						>
							{entry.isDsa ? 'Solve on LeetCode' : 'Official Reference'}
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-external" /></svg>
						</a>
					{/if}
				</div>
			</header>

			{#if entry.isDsa}
				<section class="cr-qp-card cr-glass" aria-labelledby="dsa-breakdown-heading">
					<h2 id="dsa-breakdown-heading">Problem Breakdown &amp; Company Frequency</h2>
					<div class="cr-dsa-meta-grid">
						{#if item.freqSummary}
							<div class="cr-dsa-meta-row">
								<span class="cr-dsa-meta-label">Company Frequency</span>
								<span>
									{item.freqSummary}
									{#if item.peak}
										· {item.stars}/5★
									{/if}
								</span>
							</div>
						{/if}
						<div class="cr-dsa-meta-row">
							<span class="cr-dsa-meta-label">Techniques &amp; Algos</span>
							{#each entry.tech as t}
								{@const pat = patternEntryBySlug(slugify(t))}
								{#if pat?.indexable}
									<a class="cr-tag cr-tag--link" href={pat.path}>{t}</a>
								{:else}
									<span class="cr-tag">{t}</span>
								{/if}
							{/each}
						</div>
						<div class="cr-dsa-meta-row">
							<span class="cr-dsa-meta-label">Data Structures</span>
							{#if entry.ds.length}
								{#each entry.ds as d}
									{@const dsEntry = dataStructureEntryBySlug(slugify(d))}
									{#if dsEntry?.indexable}
										<a class="cr-tag cr-tag--link" href={dsEntry.path}>{d}</a>
									{:else}
										<span class="cr-tag">{d}</span>
									{/if}
								{/each}
							{:else}
								<span class="cr-tag cr-tag--topic">Scalar / Bits</span>
							{/if}
						</div>
						{#if entry.csvTopics.length}
							<div class="cr-dsa-meta-row">
								<span class="cr-dsa-meta-label">Topics</span>
								<span>{entry.csvTopics.join(', ')}</span>
							</div>
						{/if}
						<div class="cr-dsa-meta-row">
							<span class="cr-dsa-meta-label">Curated Lists</span>
							{#each entry.lists as listName}
								{@const listRoute = categoryRouteByCategory(listSlugToCategory[listName] || 'dsa')}
								<a class="cr-list-pill" href={listRoute.path}>
									{listName}
									<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-arrow" /></svg>
								</a>
							{/each}
						</div>
					</div>

					<div class="cr-qp-checklist">
						<h3>Self-Review Practice Checklist</h3>
						<ul>
							<li>State a brute-force baseline first along with its time and space complexity.</li>
							<li>
								Identify how {entry.tech.join(' / ') || 'the optimal pattern'} reduces redundant work
								using {entry.ds.join(' / ') || 'auxiliary state'}.
							</li>
							<li>Verify boundary inputs: empty collections, single elements, duplicates, and negative or overflow values.</li>
						</ul>
					</div>
				</section>
			{:else}
				{#if item.code}
					<section class="cr-qp-card cr-glass" aria-labelledby="code-prompt-heading">
						<h2 id="code-prompt-heading">Code Snippet</h2>
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<pre
							class="cr-source-code hljs"
							tabindex="0"
							role="region"
							aria-label="Interview question code snippet"><code>{@html highlightedCode}</code></pre>
					</section>
				{/if}

				{#if item.answer?.trim()}
					<section class="cr-qp-card cr-glass" aria-labelledby="model-answer-heading">
						<h2 id="model-answer-heading">
							{item.code && item.output ? 'Expected Output & Explanation' : 'Model Answer & Explanation'}
						</h2>
						{#if item.output}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
							<pre
								class="cr-source-code hljs"
								tabindex="0"
								role="region"
								aria-label="Expected output"><code>{@html highlightedOutput}</code></pre>
						{/if}
						<p class="cr-qp-answer-text">{item.answer}</p>

						{#if item.points?.length}
							<div class="cr-qp-checklist">
								<h3>What a Strong Answer Covers</h3>
								<ul>
									{#each item.points as point}
										<li>{point}</li>
									{/each}
								</ul>
							</div>
						{/if}

						{#if item.follow}
							<div class="cr-follow cr-qp-follow">
								<strong>Follow-up Interview Question</strong> · {item.follow}
							</div>
						{/if}
					</section>
				{:else}
					<section class="cr-qp-card cr-glass" aria-labelledby="challenge-guide-heading">
						<h2 id="challenge-guide-heading">Implementation Requirements &amp; Edge Cases</h2>
						{#if extractedRequirements.length > 0}
							<ul>
								{#each extractedRequirements as req}
									<li>{req}.</li>
								{/each}
							</ul>
						{/if}
						<div class="cr-qp-checklist">
							<h3>Interview Evaluation Criteria</h3>
							<ul>
								<li>Clarify constraints, API shape, error handling, and asynchronous edge cases upfront.</li>
								<li>Verify keyboard accessibility, clean state modeling, and zero memory/timer leaks where applicable.</li>
								<li>Discuss time/space tradeoffs and write test cases covering empty, invalid, and boundary inputs.</li>
							</ul>
						</div>
					</section>
				{/if}
			{/if}

			<section class="cr-qp-card cr-glass" aria-labelledby="module-context-heading">
				<h2 id="module-context-heading">Module Context &amp; References</h2>
				<div class="cr-qp-appearances">
					{#each entry.appearances as app}
						<div class="cr-qp-appearance-row">
							<a class="cr-list-pill" href={app.categoryPath}>{app.moduleName}</a>
							<span class="cr-qp-muted">{app.moduleDescription}</span>
						</div>
					{/each}
				</div>
				<div class="cr-q-details-bottom">
					{#if item.ref}
						<a class="cr-ref-link" href={item.ref} target="_blank" rel="noopener noreferrer">
							Primary Reference
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-external" /></svg>
						</a>
					{/if}
					{#if item.related}
						<a class="cr-ref-link" href={item.related} target="_blank" rel="noopener noreferrer">
							Related BFE.dev Quiz
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-external" /></svg>
						</a>
					{/if}
					{#if entry.appearances[0]?.moduleRef}
						<a
							class="cr-ref-link"
							href={entry.appearances[0].moduleRef}
							target="_blank"
							rel="noopener noreferrer"
						>
							{entry.appearances[0].moduleRefLabel}
							<svg class="cr-ico cr-ico--sm" aria-hidden="true"><use href="#cr-i-external" /></svg>
						</a>
					{/if}
				</div>
			</section>

			<section class="cr-qp-card cr-glass" aria-label="Personal Markdown notes">
				<NoteEditor
					noteKey={`item:${entry.pKey}`}
					scope="item"
					page="interview-questions"
					title={item.title}
					cardSeed={questionToCardSeed(item)}
					compact={false}
					onPopOut={() =>
						openNotesDrawer({
							noteKey: `item:${entry.pKey}`,
							scope: 'item',
							page: 'interview-questions',
							title: item.title,
							href: entry.path,
							subtitle: primaryCategory.navLabel
						})}
				/>
			</section>

			{#if entry.related.length > 0}
				<section class="cr-qp-card cr-glass" aria-labelledby="related-questions-heading">
					<h2 id="related-questions-heading">Related Interview Questions</h2>
					<div class="cr-hub-grid">
						{#each entry.related as rel}
							<a class="cr-hub-card cr-glass" href={rel.path}>
								<div class="cr-hub-card-top">
									<span class="cr-hub-card-title">{rel.item.title}</span>
								</div>
								<div class="cr-hub-card-meta">
									<span class={`cr-tag ${diffClass(rel.item.difficulty)}`}>
										{rel.item.difficulty}
									</span>
									<span>{rel.primaryCategory.navLabel}</span>
									{#if rel.item.stars}
										<span>{rel.item.stars}★</span>
									{:else}
										<span>{rel.item.priority}</span>
									{/if}
								</div>
							</a>
						{/each}
					</div>
				</section>
			{/if}
		</article>
	{/snippet}
</AppShell>
