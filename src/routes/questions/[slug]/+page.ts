import { error } from '@sveltejs/kit';
import { QUESTION_ENTRIES, questionEntryBySlug } from '$lib/seo/catalog';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => {
	return QUESTION_ENTRIES.map((e) => ({ slug: e.slug }));
};

export const load: PageLoad = ({ params }) => {
	const entry = questionEntryBySlug(params.slug);
	if (!entry) {
		throw error(404, 'Question not found');
	}
	return { entry };
};
