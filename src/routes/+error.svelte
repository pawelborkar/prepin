<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { trackEvent } from '$lib/analytics/posthog';
	import AppShell from '$lib/components/AppShell.svelte';
	import { CATEGORY_ROUTES } from '$lib/seo/catalog';

	onMount(() => {
		trackEvent('error_page_viewed', {
			status: page.status,
			path: page.url.pathname,
			message: page.error?.message || undefined
		});
	});
</script>

<svelte:head>
	<title>{page.status} — Page Not Found | Prepin</title>
	<meta name="robots" content="noindex,follow" />
	<meta
		name="description"
		content="The requested interview prep page could not be found. Browse Prepin tracks for JavaScript, React, DSA, Python, PostgreSQL, Applied AI, and System Design."
	/>
</svelte:head>

<AppShell activePath="">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">{page.status}</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<section class="cr-empty cr-glass" style="margin-top: 12px;">
			<h1 class="cr-h1" id="cr-title" tabindex="-1">{page.status} · Page not found</h1>
			<p style="margin-top: 8px;">
				{page.error?.message || 'That interview topic or question URL does not exist.'}
			</p>
			<div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin-top:16px;">
				<a class="cr-btn cr-btn--primary" href="/">Go to Frontend Hub</a>
				<a class="cr-btn" href="/questions">Browse all questions</a>
				<a class="cr-btn" href="/blind-75">Blind 75</a>
				<a class="cr-btn" href="/neetcode-150">NeetCode 150</a>
			</div>
			<nav class="cr-tech-tags" aria-label="Popular interview tracks" style="margin-top:20px; justify-content:center;">
				{#each CATEGORY_ROUTES.filter((r) => r.slug !== '') as route}
					<a class="cr-tag cr-tag--link" href={route.path}>{route.navLabel}</a>
				{/each}
			</nav>
		</section>
	{/snippet}
</AppShell>
