import { error } from '@sveltejs/kit';
import { DATA_STRUCTURE_ENTRIES, dataStructureEntryBySlug } from '$lib/seo/catalog';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => {
	return DATA_STRUCTURE_ENTRIES.filter((d) => d.indexable).map((d) => ({ slug: d.slug }));
};

export const load: PageLoad = ({ params }) => {
	const entry = dataStructureEntryBySlug(params.slug);
	if (!entry || !entry.indexable) {
		throw error(404, 'Data structure not found');
	}
	return { entry };
};
