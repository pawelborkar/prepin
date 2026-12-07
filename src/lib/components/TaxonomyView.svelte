<script lang="ts">
	import { untrack } from 'svelte';
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import EnrollButton from '$lib/components/EnrollButton.svelte';
	import SectionInfoTip from '$lib/components/SectionInfoTip.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import StarRating from '$lib/components/StarRating.svelte';
	import { questionToCardSeed } from '$lib/data/interviewQuestions';
	import { getNoteSnippet } from '$lib/markdown/render';
	import {
		DATA_STRUCTURE_ENTRIES,
		PATTERN_ENTRIES,
		categoryRouteByCategory,
		type TaxonomyEntry
	} from '$lib/seo/catalog';
	import { buildTaxonomyJsonLd } from '$lib/seo/head';
	import { formatFocusDuration, trackGroupForCategory } from '$lib/focus/protocol';
	import { focusStore } from '$lib/stores/focus.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import {
		matchesDifficulty,
		sortByQuestionOrder,
		type DifficultyFilter,
		type QuestionSortOption
	} from '$lib/utils/questionFilters';

	interface Props {
		entry: TaxonomyEntry;
	}

	let { entry }: Props = $props();

	let diffFilter = $state<DifficultyFilter>('all');
	let sortBy = $state<QuestionSortOption>('default');
	let search = $state('');
	let filterTrackTimer: ReturnType<typeof setTimeout> | undefined;

	function scheduleFilterTracking() {
		clearTimeout(filterTrackTimer);
		filterTrackTimer = setTimeout(() => {
			if (!hasActiveFilters) return;
			trackEvent('taxonomy_filters_changed', {
				kind: entry.kind,
				slug: entry.slug,
				difficulty: diffFilter,
				sort_by: sortBy,
				has_search: search.trim().length > 0,
				results_count: filteredProblems.length
			});
		}, 700);
	}

	function resetFilters(trackReset = true) {
		const hadFilters = hasActiveFilters;
		clearTimeout(filterTrackTimer);
		diffFilter = 'all';
		sortBy = 'default';
		search = '';
		if (trackReset && hadFilters) {
			trackEvent('taxonomy_filters_reset', { kind: entry.kind, slug: entry.slug });
		}
	}

	let lastEntryPath = untrack(() => entry.path);
	$effect(() => {
		if (entry.path !== lastEntryPath) {
			lastEntryPath = entry.path;
			resetFilters(false);
		}
	});

	const hasActiveFilters = $derived(
		search.trim() !== '' || diffFilter !== 'all' || sortBy !== 'default'
	);

	const isPattern = $derived(entry.kind === 'pattern');
	const indexLabel = $derived(isPattern ? 'DSA Patterns' : 'Data Structures');
	const indexPath = $derived(isPattern ? '/patterns' : '/data-structures');

	const title = $derived(
		isPattern
			? `${entry.name} LeetCode Problems (${entry.problems.length}) | Prepin`
			: `${entry.name} DSA Problems (${entry.problems.length}) | Prepin`
	);
	const description = $derived(
		`Practice ${entry.problems.length} ${entry.name} coding interview problems (${entry.easyCount} Easy, ${entry.mediumCount} Medium, ${entry.hardCount} Hard) across Blind 75, NeetCode 150, and MeetAPro FG 300 with company frequency and FSRS review.`
	);

	const jsonLd = $derived(
		buildTaxonomyJsonLd({
			path: entry.path,
			title,
			description,
			breadcrumbs: [
				{ name: 'Home', path: '/' },
				{ name: indexLabel, path: indexPath },
				{ name: entry.name, path: entry.path }
			],
			problems: entry.problems
		})
	);

	const filteredProblems = $derived.by(() => {
		const term = search.trim().toLowerCase();
		const matched = entry.problems.filter((p) => {
			if (!matchesDifficulty(p.item, diffFilter)) return false;
			if (!term) return true;
			return [p.item.title, p.item.freqSummary, ...p.tech, ...p.ds, ...p.lists]
				.filter(Boolean)
				.join(' ')
				.toLowerCase()
				.includes(term);
		});
		return sortByQuestionOrder(matched, sortBy, (p) => p.item);
	});

	const completedCount = $derived(
		entry.problems.filter((p) => roadmapStore.isChecked(p.item)).length
	);
	const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);
	const diffClass = (d: string) =>
		d === 'Easy' ? 'cr-diff--easy' : d === 'Medium' ? 'cr-diff--medium' : d === 'Hard' ? 'cr-diff--hard' : '';

	const siblingEntries = $derived(
		(isPattern ? PATTERN_ENTRIES : DATA_STRUCTURE_ENTRIES)
			.filter((x) => x.indexable && x.slug !== entry.slug)
			.slice(0, 12)
	);
</script>

<SeoHead
	{title}
	{description}
	path={entry.path}
	keywords={[
		`${entry.name} leetcode problems`,
		`${entry.name} interview questions`,
		'blind 75',
		'neetcode 150',
		'dsa patterns'
	]}
	{jsonLd}
/>

<AppShell activePath={entry.path}>
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<a href={indexPath}>{indexLabel}</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">{entry.name}</span>
		</nav>
	{/snippet}

	{#snippet children({ openReviewDialog, openNotesDrawer, activeNoteKey })}
		<div class="cr-intro">
			<div class="cr-heading-row">
				<div class="cr-title-group">
					<h1 class="cr-h1" id="cr-title" tabindex="-1">{entry.name} Interview Problems</h1>
					<SectionInfoTip
						text={`${entry.problems.length} curated ${entry.name} coding interview problems across Blind 75, NeetCode 150, and MeetAPro FG 300. Filter by difficulty, track your completion, and add high-frequency problems to Daily Review.`}
						label={`About ${entry.name}`}
					/>
				</div>
				<a class="cr-btn cr-btn--primary" href="/dsa">Browse all FG 300</a>
			</div>
		</div>

		<div class="cr-stats" aria-label={`${entry.name} problem summary`}>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">Total problems</div>
				<div class="cr-stat-number">{entry.problems.length}</div>
				<div class="cr-stat-note cr-diff-pills">
					<span class="cr-tag cr-tag--xs cr-diff--easy">Easy {entry.easyCount}</span>
					<span class="cr-tag cr-tag--xs cr-diff--medium">Med {entry.mediumCount}</span>
					<span class="cr-tag cr-tag--xs cr-diff--hard">Hard {entry.hardCount}</span>
				</div>
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">Completed</div>
				<div class="cr-stat-number">{completedCount}</div>
				<div class="cr-stat-note cr-stat-note--accent">
					{pct(completedCount, entry.problems.length)}% complete
				</div>
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">Avg frequency</div>
				<div class="cr-stat-number">{entry.avgStars.toFixed(1)}</div>
				<div class="cr-stat-note">
					<StarRating rating={entry.avgStars} showValue={false} size="md" />
				</div>
			</div>
			<div class="cr-stat cr-glass">
				<div class="cr-stat-label">Lists covered</div>
				<div class="cr-stat-number">3</div>
				<div class="cr-stat-note">Blind 75 · NeetCode 150 · FG 300</div>
			</div>
		</div>

		<search class="cr-filters">
			<label class="cr-search">
				<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-search" /></svg>
				<input
					type="search"
					bind:value={search}
					placeholder={`Filter ${entry.name} problems…`}
					aria-label={`Filter ${entry.name} problems`}
					autocomplete="off"
					oninput={() => scheduleFilterTracking()}
				/>
			</label>
			<select
				class="cr-select"
				bind:value={diffFilter}
				aria-label="Filter difficulty"
				onchange={() => scheduleFilterTracking()}
			>
				<option value="all">All difficulties ({entry.problems.length})</option>
				<option value="Easy">Easy ({entry.easyCount})</option>
				<option value="Medium">Medium ({entry.mediumCount})</option>
				<option value="Hard">Hard ({entry.hardCount})</option>
			</select>
			<select
				class="cr-select"
				bind:value={sortBy}
				aria-label="Sort problems"
				onchange={() => scheduleFilterTracking()}
			>
				<option value="default">Frequency (High → Low)</option>
				<option value="freq-asc">Frequency (Low → High)</option>
				<option value="diff-asc">Difficulty (Easy → Hard)</option>
				<option value="diff-desc">Difficulty (Hard → Easy)</option>
			</select>
			{#if hasActiveFilters}
				<button type="button" class="cr-btn cr-btn--sm" onclick={() => resetFilters()}>
					Reset filters
				</button>
			{/if}
			<span class="cr-filter-note" aria-live="polite">
				{filteredProblems.length} {filteredProblems.length === 1 ? 'problem' : 'problems'} shown
			</span>
		</search>

		<div class="cr-module-stack">
			{#if filteredProblems.length === 0}
				<div class="cr-empty cr-glass">
					<div class="cr-empty-icon">
						<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-search" /></svg>
					</div>
					<h3>No problems found</h3>
					<p>Try a different keyword or difficulty filter.</p>
					<button type="button" class="cr-btn" onclick={() => resetFilters()}>Clear filters</button>
				</div>
			{:else}
			<article class="cr-module">
				<div class="cr-module-header">
					<div class="cr-module-icon">
						<svg class="cr-ico" aria-hidden="true"><use href="#cr-i-activity" /></svg>
					</div>
					<div class="cr-module-labels">
						<h2 class="cr-module-name">{entry.name} Problem List</h2>
						<div class="cr-module-desc">Ranked by interview frequency score across top tech companies</div>
					</div>
					<div class="cr-module-progress">
						<div class="cr-module-count">{completedCount}/{entry.problems.length} done</div>
						<div class="cr-progress">
							<span style="width:{pct(completedCount, entry.problems.length)}%"></span>
						</div>
					</div>
				</div>

				<div class="cr-question-list">
					{#each filteredProblems as prob (prob.slug)}
						{@const completed = roadmapStore.isChecked(prob.item)}
						{@const qFocusMs = focusStore.getQuestionFocusMs(prob.item.pKey)}
						{@const qTaskId = `${prob.item.pKey}:solve`}
						{@const qFocusing = focusStore.isContextActive(qTaskId)}
						{@const itemNoteKey = `item:${prob.pKey}`}
						{@const hasNote = studyStore.hasNote(itemNoteKey)}
						{@const noteSnippet = hasNote
							? getNoteSnippet(studyStore.getNote(itemNoteKey)?.markdown ?? '')
							: ''}
						<div class="cr-question" id={`cr-q-${prob.item.id}`}>
							<div class="cr-question-row">
								<label class="cr-checkbox">
									<input
										type="checkbox"
										checked={completed}
										aria-label={`Mark ${prob.item.title} completed`}
										onchange={(e) => roadmapStore.setCheck(prob.item, e.currentTarget.checked, 'taxonomy')}
									/>
									<span class="cr-check-ui"
										><svg class="cr-ico" aria-hidden="true"><use href="#cr-i-check" /></svg></span
									>
								</label>

								<div class="cr-question-main cr-question-link">
									<span class="cr-q-head">
										<span class="cr-q-title-row">
											<a class="cr-q-title" class:cr-completed={completed} href={prob.path}
												>{prob.item.title}</a
											>
											{#if prob.item.ref}
												<a
													class="cr-q-ext-link"
													href={prob.item.ref}
													target="_blank"
													rel="noopener noreferrer"
													title={`Solve ${prob.item.title} on LeetCode`}
													aria-label={`Solve ${prob.item.title} on LeetCode`}
												>
													<svg class="cr-ico cr-ico--xs" aria-hidden="true"
														><use href="#cr-i-external" /></svg
													>
												</a>
											{/if}
										</span>
										{#if prob.item.freqSummary}
											<span class="cr-q-sub">{prob.item.freqSummary}</span>
										{/if}
									</span>
									<span class="cr-q-meta">
										{#each prob.lists as listName}
											{@const catKey =
												listName === 'Blind 75'
													? 'blind75'
													: listName === 'NeetCode 150'
														? 'neetcode150'
														: 'dsa'}
											<span class="cr-tag cr-tag--list" title={`In ${listName}`}>
												{categoryRouteByCategory(catKey).navLabel}
											</span>
										{/each}
										<span class={`cr-tag ${diffClass(prob.item.difficulty)}`}
											>{prob.item.difficulty}</span
										>
										{#if qFocusMs > 0}
											<span class="cr-tag cr-tag--focus" title="Focus time spent on this problem">
												⏱ {formatFocusDuration(qFocusMs)}
											</span>
										{/if}
										{#if prob.item.stars}
											<span class="cr-stars" title={`Frequency ${prob.item.stars}/5`}>
												<span class="cr-stars-on">{'★'.repeat(prob.item.stars)}</span>
												<span class="cr-stars-off">{'★'.repeat(5 - prob.item.stars)}</span>
											</span>
										{/if}
									</span>
								</div>

								<div class="cr-row-actions">
									<button
										type="button"
										class="cr-note-btn cr-note-btn--icon"
										class:cr-note-btn--filled={hasNote}
										aria-pressed={activeNoteKey === itemNoteKey}
										title={noteSnippet
											? `Note: ${noteSnippet}`
											: `Add personal note for ${prob.item.title}`}
										aria-label={hasNote
											? `Edit personal note for ${prob.item.title}`
											: `Add personal note for ${prob.item.title}`}
										onclick={() =>
											openNotesDrawer({
												noteKey: itemNoteKey,
												scope: 'item',
												page: 'interview-questions',
												title: prob.item.title,
												href: prob.path,
												subtitle: entry.name
											})}
									>
										<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-note" /></svg>
									</button>
									<EnrollButton
										seed={questionToCardSeed(prob.item)}
										onOpenReview={(k) => openReviewDialog('review', k)}
										onToggled={(added) =>
											roadmapStore.showToast(
												added ? 'Added to Daily Review' : 'Removed from Daily Review'
											)}
									/>
									<button
										type="button"
										class="cr-note-btn"
										class:cr-note-btn--focus={qFocusing}
										aria-pressed={qFocusing}
										title={qFocusing
											? `Focusing on ${prob.item.title}`
											: `Start Pomodoro focus timer on ${prob.item.title}`}
										onclick={() =>
											focusStore.requestFocus({
												source: 'prepin',
												trackGroup: trackGroupForCategory(prob.item.category),
												topicId: prob.item.category,
												topicLabel: entry.name,
												questionKey: prob.item.pKey,
												questionTitle: prob.item.title,
												taskId: qTaskId,
												taskKind: 'solve',
												taskLabel: prob.item.title
											})}
									>
										<svg class="cr-ico cr-ico--xs" aria-hidden="true"><use href="#cr-i-timer" /></svg>
										<span>{qFocusing ? focusStore.formattedRemaining : 'Focus'}</span>
									</button>
								</div>
							</div>
						</div>
					{/each}
				</div>
			</article>
			{/if}
		</div>

		<section class="cr-taxonomy-strip cr-glass" aria-label={`Related ${indexLabel}`}>
			<div class="cr-taxonomy-strip-row">
				<span class="cr-taxonomy-strip-label">More {indexLabel}:</span>
				{#each siblingEntries as sib}
					<a class="cr-tag cr-tag--link" href={sib.path}>{sib.name} ({sib.problems.length})</a>
				{/each}
				<a class="cr-tag cr-tag--link cr-tag--p0" href={indexPath}>View all →</a>
			</div>
		</section>
	{/snippet}
</AppShell>
