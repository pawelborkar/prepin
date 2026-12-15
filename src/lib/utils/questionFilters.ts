import type { QuestionItem } from '$lib/data/types';

export type DifficultyFilter = 'all' | 'Easy' | 'Medium' | 'Hard';
export type QuestionSortOption =
	| 'default'
	| 'diff-asc'
	| 'diff-desc'
	| 'freq-desc'
	| 'freq-asc'
	| 'title-asc'
	| 'title-desc'
	| 'pattern-asc'
	| 'pattern-desc'
	| 'done-desc'
	| 'done-asc'
	| 'notes-desc'
	| 'notes-asc'
	| 'status-asc'
	| 'status-desc';

export interface QuestionSortMeta<T> {
	getPattern?: (entry: T) => string;
	isDone?: (entry: T) => boolean;
	hasNote?: (entry: T) => boolean;
	/** Lower rank = higher priority when sorting ascending (e.g., 0=overdue, 1=due, 2=recommended, 3=unsolved, 4=completed) */
	getStatusRank?: (entry: T) => number;
}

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
	getItem: (entry: T) => Pick<QuestionItem, 'difficulty' | 'stars' | 'score'> & Partial<Pick<QuestionItem, 'title' | 'pattern'>>,
	meta?: QuestionSortMeta<T>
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
	} else if (sortBy === 'title-asc') {
		copy.sort((a, b) => (getItem(a).title || '').localeCompare(getItem(b).title || ''));
	} else if (sortBy === 'title-desc') {
		copy.sort((a, b) => (getItem(b).title || '').localeCompare(getItem(a).title || ''));
	} else if (sortBy === 'pattern-asc') {
		copy.sort((a, b) => {
			const pa = meta?.getPattern ? meta.getPattern(a) : (getItem(a).pattern || '');
			const pb = meta?.getPattern ? meta.getPattern(b) : (getItem(b).pattern || '');
			return pa.localeCompare(pb) || (getItem(a).title || '').localeCompare(getItem(b).title || '');
		});
	} else if (sortBy === 'pattern-desc') {
		copy.sort((a, b) => {
			const pa = meta?.getPattern ? meta.getPattern(a) : (getItem(a).pattern || '');
			const pb = meta?.getPattern ? meta.getPattern(b) : (getItem(b).pattern || '');
			return pb.localeCompare(pa) || (getItem(a).title || '').localeCompare(getItem(b).title || '');
		});
	} else if (sortBy === 'done-desc') {
		copy.sort((a, b) => Number(Boolean(meta?.isDone?.(b))) - Number(Boolean(meta?.isDone?.(a))));
	} else if (sortBy === 'done-asc') {
		copy.sort((a, b) => Number(Boolean(meta?.isDone?.(a))) - Number(Boolean(meta?.isDone?.(b))));
	} else if (sortBy === 'notes-desc') {
		copy.sort((a, b) => Number(Boolean(meta?.hasNote?.(b))) - Number(Boolean(meta?.hasNote?.(a))));
	} else if (sortBy === 'notes-asc') {
		copy.sort((a, b) => Number(Boolean(meta?.hasNote?.(a))) - Number(Boolean(meta?.hasNote?.(b))));
	} else if (sortBy === 'status-asc') {
		copy.sort((a, b) => (meta?.getStatusRank?.(a) ?? 99) - (meta?.getStatusRank?.(b) ?? 99));
	} else if (sortBy === 'status-desc') {
		copy.sort((a, b) => (meta?.getStatusRank?.(b) ?? 99) - (meta?.getStatusRank?.(a) ?? 99));
	}

	return copy;
}
