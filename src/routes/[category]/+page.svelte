<script lang="ts">
	import RoadmapWorkbench from '$lib/components/RoadmapWorkbench.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<RoadmapWorkbench routeMeta={data.routeMeta} />
