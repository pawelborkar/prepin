<script lang="ts">
	import { DEFAULT_OG_IMAGE, SITE_NAME } from '$lib/seo/catalog';
	import { buildCanonical, clampDescription, serializeJsonLd } from '$lib/seo/head';

	interface Props {
		title: string;
		description: string;
		path: string;
		ogTitle?: string;
		ogDescription?: string;
		ogType?: 'website' | 'article';
		ogImage?: string;
		ogImageAlt?: string;
		noindex?: boolean;
		keywords?: string[];
		jsonLd?: Record<string, unknown>;
	}

	let {
		title,
		description,
		path,
		ogTitle,
		ogDescription,
		ogType = 'website',
		ogImage = DEFAULT_OG_IMAGE,
		ogImageAlt = 'Prepin — Technical Interview Prep',
		noindex = false,
		keywords = [],
		jsonLd
	}: Props = $props();

	const canonical = $derived(buildCanonical(path));
	const clampedDescription = $derived(clampDescription(description, 160));
	const robotsContent = $derived(
		noindex
			? 'noindex,follow'
			: 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
	);
	const resolvedOgTitle = $derived(ogTitle || title);
	const resolvedOgDescription = $derived(clampDescription(ogDescription || description, 180));
	const jsonLdTag = $derived(jsonLd ? serializeJsonLd(jsonLd) : '');
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={clampedDescription} />
	{#if keywords.length > 0}
		<meta name="keywords" content={keywords.join(', ')} />
	{/if}
	<meta name="author" content="Pawel" />
	<meta name="robots" content={robotsContent} />
	<meta name="theme-color" content="#0d1117" />
	<link rel="canonical" href={canonical} />
	<meta property="og:type" content={ogType} />
	<meta property="og:locale" content="en_US" />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:url" content={canonical} />
	<meta property="og:title" content={resolvedOgTitle} />
	<meta property="og:description" content={resolvedOgDescription} />
	<meta property="og:image" content={ogImage} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={ogImageAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={resolvedOgTitle} />
	<meta name="twitter:description" content={resolvedOgDescription} />
	<meta name="twitter:image" content={ogImage} />
	<meta name="twitter:image:alt" content={ogImageAlt} />
	{#if jsonLdTag}
		{@html jsonLdTag}
	{/if}
</svelte:head>
