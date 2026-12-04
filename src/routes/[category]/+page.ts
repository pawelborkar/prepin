import { error } from '@sveltejs/kit';
import { CATEGORY_ROUTES, categoryRouteBySlug } from '$lib/seo/catalog';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => {
	return CATEGORY_ROUTES.filter((r) => r.slug !== '').map((r) => ({ category: r.slug }));
};

export const load: PageLoad = ({ params }) => {
	const routeMeta = categoryRouteBySlug(params.category);
	if (!routeMeta || routeMeta.slug === '') {
		throw error(404, 'Category not found');
	}
	return { routeMeta };
};
