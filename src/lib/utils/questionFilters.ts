import type { QuestionItem } from '$lib/data/types';

export type DifficultyFilter = 'all' | 'Easy' | 'Medium' | 'Hard';
export type QuestionSortOption = 'default' | 'diff-asc' | 'diff-desc' | 'freq-desc' | 'freq-asc';

export const DIFFICULTY_RANK: Record<string, number> = {
	Easy: 1,
	Medium: 2,
	Hard: 3
};

/**
 * Returns whether an item matches the active difficulty filter.
 */
export function matchesDifficulty(
	item: Pick<QuestionItem, 'difficulty'>,
	filter: DifficultyFilter
): boolean {
	return filter === 'all' || item.difficulty === filter;
}

/**
 * Returns a new array ordered according to the selected sort option.
 * Preserves relative input order for ties when score/stars are equal or absent.
 */
export function sortByQuestionOrder<T>(
	items: readonly T[],
	sortBy: QuestionSortOption,
	getItem: (entry: T) => Pick<QuestionItem, 'difficulty' | 'stars' | 'score'>
): T[] {
	const copy = [...items];
	if (sortBy === 'default') return copy;

	if (sortBy === 'freq-desc') {
		copy.sort((a, b) => {
			const ia = getItem(a);
			const ib = getItem(b);
			return (ib.stars || 0) - (ia.stars || 0) || (ib.score || 0) - (ia.score || 0);
		});
	} else if (sortBy === 'freq-asc') {
		copy.sort((a, b) => {
			const ia = getItem(a);
			const ib = getItem(b);
			return (ia.stars || 0) - (ib.stars || 0) || (ia.score || 0) - (ib.score || 0);
		});
	} else if (sortBy === 'diff-asc') {
		copy.sort((a, b) => {
			const ia = getItem(a);
			const ib = getItem(b);
			return (
				(DIFFICULTY_RANK[ia.difficulty] || 0) - (DIFFICULTY_RANK[ib.difficulty] || 0) ||
				(ib.score || 0) - (ia.score || 0)
			);
		});
	} else if (sortBy === 'diff-desc') {
		copy.sort((a, b) => {
			const ia = getItem(a);
			const ib = getItem(b);
			return (
				(DIFFICULTY_RANK[ib.difficulty] || 0) - (DIFFICULTY_RANK[ia.difficulty] || 0) ||
				(ib.score || 0) - (ia.score || 0)
			);
		});
	}

	return copy;
}
