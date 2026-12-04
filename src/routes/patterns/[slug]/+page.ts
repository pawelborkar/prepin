import { error } from '@sveltejs/kit';
import { PATTERN_ENTRIES, patternEntryBySlug } from '$lib/seo/catalog';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => {
	return PATTERN_ENTRIES.filter((p) => p.indexable).map((p) => ({ slug: p.slug }));
};

export const load: PageLoad = ({ params }) => {
	const entry = patternEntryBySlug(params.slug);
	if (!entry || !entry.indexable) {
		throw error(404, 'DSA pattern not found');
	}
	return { entry };
};
