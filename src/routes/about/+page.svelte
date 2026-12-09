<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import {
		CATEGORY_ROUTES,
		DATA_STRUCTURE_ENTRIES,
		DATE_PUBLISHED,
		LAST_MODIFIED,
		PATTERN_ENTRIES,
		QUESTION_ENTRIES,
		SITE_NAME,
		SITE_URL
	} from '$lib/seo/catalog';
	import { buildBreadcrumbNode } from '$lib/seo/head';

	const title = 'About Prepin — Methodology, Curriculum & Author';
	const description =
		'Learn how Prepin structures 591 technical interview questions, Blind 75, NeetCode 150, MeetAPro FG 300, FSRS spaced repetition, and 80/20 backend engineering.';

	const indexablePatterns = PATTERN_ENTRIES.filter((p) => p.indexable).length;
	const answeredCount = QUESTION_ENTRIES.filter((q) => q.indexable).length;

	const jsonLd = {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'AboutPage',
				'@id': `${SITE_URL}/about#webpage`,
				url: `${SITE_URL}/about`,
				name: title,
				description,
				datePublished: DATE_PUBLISHED,
				dateModified: LAST_MODIFIED,
				inLanguage: 'en',
				breadcrumb: { '@id': `${SITE_URL}/about#breadcrumb` }
			},
			buildBreadcrumbNode(`${SITE_URL}/about#breadcrumb`, [
				{ name: 'Home', path: '/' },
				{ name: 'About', path: '/about' }
			]),
			{
				'@type': 'Person',
				'@id': `${SITE_URL}/#author`,
				name: 'Pawel',
				url: 'https://os.pawel.in/',
				sameAs: ['https://os.pawel.in/']
			},
			{
				'@type': 'WebSite',
				'@id': `${SITE_URL}/#website`,
				name: SITE_NAME,
				url: `${SITE_URL}/`,
				publisher: { '@id': `${SITE_URL}/#author` }
			}
		]
	};
</script>

<SeoHead {title} {description} path="/about" {jsonLd} />

<AppShell activePath="/about">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">About</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<article class="cr-question-page">
			<header class="cr-qp-header cr-glass">
				<h1 class="cr-h1" id="cr-title" tabindex="-1">About Prepin</h1>
				<p class="cr-qp-brief">
					Prepin is an open, local-first technical interview preparation workbench built by Pawel
					(<a href="https://os.pawel.in/" target="_blank" rel="noopener noreferrer">os.pawel.in</a>)
					to combine high-frequency problem curation, active recall, Markdown study notes, and
					FSRS spaced repetition in one fast workspace.
				</p>
			</header>

			<section class="cr-qp-card cr-glass" aria-labelledby="about-curriculum-heading">
				<h2 id="about-curriculum-heading">Curriculum &amp; Curation Methodology</h2>
				<p class="cr-qp-answer-text">
					Prepin organizes {QUESTION_ENTRIES.length} unique interview prompts across {CATEGORY_ROUTES.length}
					track views: short-term frontend &amp; DSA sprints (JavaScript, React, Machine Coding,
					Blind 75, NeetCode 150, MeetAPro FG 300) and long-term 80/20 backend &amp; AI systems
					depth (Python &amp; FastAPI, PostgreSQL &amp; Redis, Applied AI &amp; RAG, and System
					Design).
				</p>
				<ul>
					<li>
						<strong>{answeredCount} in-depth Q&amp;A guides</strong> with model explanations, output
						prediction traces, evaluation points, and follow-up interview prompts.
					</li>
					<li>
						<strong>{indexablePatterns} DSA algorithm pattern hubs</strong> and
						<strong>{DATA_STRUCTURE_ENTRIES.length} data structure hubs</strong> ranked by
						company interview frequency across Blind 75, NeetCode 150, and MeetAPro FG 300.
					</li>
					<li>
						<strong>FSRS spaced repetition (ts-fsrs)</strong> and local IndexedDB persistence with
						optional encrypted cloud sync via Google, GitHub, and Notion.
					</li>
				</ul>
			</section>

			<section class="cr-qp-card cr-glass" aria-labelledby="about-links-heading">
				<h2 id="about-links-heading">Start Exploring</h2>
				<div class="cr-qp-actions">
					<a class="cr-btn cr-btn--primary" href="/">Frontend Hub</a>
					<a class="cr-btn" href="/patterns">DSA Patterns</a>
					<a class="cr-btn" href="/questions">All Questions</a>
					<a class="cr-btn" href="/privacy">Privacy Policy</a>
					<a class="cr-btn" href="/terms">Terms of Use</a>
				</div>
			</section>
		</article>
	{/snippet}
</AppShell>
