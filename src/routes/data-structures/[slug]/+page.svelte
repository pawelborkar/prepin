<script lang="ts">
	import TaxonomyView from '$lib/components/TaxonomyView.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<TaxonomyView entry={data.entry} />
