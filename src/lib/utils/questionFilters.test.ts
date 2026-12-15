import { describe, expect, it } from 'vitest';
import { allQuestions } from '$lib/data/interviewQuestions';
import { PATTERN_ENTRIES, DATA_STRUCTURE_ENTRIES } from '$lib/seo/catalog';
import { matchesDifficulty, sortByQuestionOrder } from './questionFilters';

describe('questionFilters', () => {
	it('filters items by difficulty across all values', () => {
		const easy = { difficulty: 'Easy' as const };
		const medium = { difficulty: 'Medium' as const };
		const hard = { difficulty: 'Hard' as const };

		expect(matchesDifficulty(easy, 'all')).toBe(true);
		expect(matchesDifficulty(medium, 'all')).toBe(true);
		expect(matchesDifficulty(hard, 'all')).toBe(true);

		expect(matchesDifficulty(easy, 'Easy')).toBe(true);
		expect(matchesDifficulty(medium, 'Easy')).toBe(false);
		expect(matchesDifficulty(hard, 'Hard')).toBe(true);
	});

	it('sorts non-DSA items by difficulty while preserving relative order on ties', () => {
		const machineItems = allQuestions.filter((q) => q.moduleId === 'machine-essential');
		expect(machineItems.length).toBeGreaterThan(5);

		const asc = sortByQuestionOrder(machineItems, 'diff-asc', (q) => q);
		const desc = sortByQuestionOrder(machineItems, 'diff-desc', (q) => q);
		const def = sortByQuestionOrder(machineItems, 'default', (q) => q);

		expect(def.map((q) => q.id)).toEqual(machineItems.map((q) => q.id));

		const rank = { Easy: 1, Medium: 2, Hard: 3 };
		for (let i = 1; i < asc.length; i++) {
			expect(rank[asc[i - 1].difficulty]).toBeLessThanOrEqual(rank[asc[i].difficulty]);
		}
		for (let i = 1; i < desc.length; i++) {
			expect(rank[desc[i - 1].difficulty]).toBeGreaterThanOrEqual(rank[desc[i].difficulty]);
		}

		// Relative order preserved for equal-difficulty non-DSA items
		const origMediumIds = machineItems
			.filter((q) => q.difficulty === 'Medium')
			.map((q) => q.id);
		const ascMediumIds = asc.filter((q) => q.difficulty === 'Medium').map((q) => q.id);
		expect(ascMediumIds).toEqual(origMediumIds);
	});

	it('sorts DSA and topic items by difficulty (with score tie-breaker) and frequency', () => {
		const dpTopic = PATTERN_ENTRIES.find((p) => p.slug === 'dynamic-programming');
		expect(dpTopic).toBeDefined();

		const diffAsc = sortByQuestionOrder(dpTopic!.problems, 'diff-asc', (p) => p.item);
		const diffDesc = sortByQuestionOrder(dpTopic!.problems, 'diff-desc', (p) => p.item);
		const freqAsc = sortByQuestionOrder(dpTopic!.problems, 'freq-asc', (p) => p.item);
		const freqDesc = sortByQuestionOrder(dpTopic!.problems, 'freq-desc', (p) => p.item);

		const rank = { Easy: 1, Medium: 2, Hard: 3 };
		for (let i = 1; i < diffAsc.length; i++) {
			expect(rank[diffAsc[i - 1].item.difficulty]).toBeLessThanOrEqual(
				rank[diffAsc[i].item.difficulty]
			);
		}
		for (let i = 1; i < diffDesc.length; i++) {
			expect(rank[diffDesc[i - 1].item.difficulty]).toBeGreaterThanOrEqual(
				rank[diffDesc[i].item.difficulty]
			);
		}
		for (let i = 1; i < freqAsc.length; i++) {
			expect(freqAsc[i - 1].item.stars || 0).toBeLessThanOrEqual(freqAsc[i].item.stars || 0);
		}
		for (let i = 1; i < freqDesc.length; i++) {
			expect(freqDesc[i - 1].item.stars || 0).toBeGreaterThanOrEqual(freqDesc[i].item.stars || 0);
		}

		const arrayDs = DATA_STRUCTURE_ENTRIES.find((d) => d.slug === 'array');
		expect(arrayDs).toBeDefined();
		const hardOnly = arrayDs!.problems.filter((p) => matchesDifficulty(p.item, 'Hard'));
		expect(hardOnly.length).toBe(arrayDs!.hardCount);
	});

	it('sorts by title, pattern, done, notes, and status via metadata', () => {
		const sample = [
			{
				title: 'Two Sum',
				pattern: 'Arrays & Hashing',
				difficulty: 'Easy' as const,
				stars: 5,
				score: 90,
				done: true,
				hasNote: false,
				statusRank: 4
			},
			{
				title: 'Valid Anagram',
				pattern: 'Arrays & Hashing',
				difficulty: 'Easy' as const,
				stars: 4,
				score: 80,
				done: false,
				hasNote: true,
				statusRank: 0
			},
			{
				title: 'LRU Cache',
				pattern: 'Linked List',
				difficulty: 'Medium' as const,
				stars: 5,
				score: 95,
				done: false,
				hasNote: true,
				statusRank: 2
			}
		];

		const meta = {
			getPattern: (r: (typeof sample)[number]) => r.pattern,
			isDone: (r: (typeof sample)[number]) => r.done,
			hasNote: (r: (typeof sample)[number]) => r.hasNote,
			getStatusRank: (r: (typeof sample)[number]) => r.statusRank
		};

		expect(sortByQuestionOrder(sample, 'title-asc', (r) => r, meta).map((r) => r.title)).toEqual([
			'LRU Cache',
			'Two Sum',
			'Valid Anagram'
		]);
		expect(sortByQuestionOrder(sample, 'title-desc', (r) => r, meta).map((r) => r.title)).toEqual([
			'Valid Anagram',
			'Two Sum',
			'LRU Cache'
		]);
		expect(
			sortByQuestionOrder(sample, 'pattern-asc', (r) => r, meta).map((r) => r.title)
		).toEqual(['Two Sum', 'Valid Anagram', 'LRU Cache']);
		expect(
			sortByQuestionOrder(sample, 'pattern-desc', (r) => r, meta).map((r) => r.title)
		).toEqual(['LRU Cache', 'Two Sum', 'Valid Anagram']);
		expect(sortByQuestionOrder(sample, 'done-desc', (r) => r, meta).map((r) => r.done)).toEqual([
			true,
			false,
			false
		]);
		expect(sortByQuestionOrder(sample, 'done-asc', (r) => r, meta).map((r) => r.done)).toEqual([
			false,
			false,
			true
		]);
		expect(
			sortByQuestionOrder(sample, 'notes-desc', (r) => r, meta).map((r) => r.hasNote)
		).toEqual([true, true, false]);
		expect(
			sortByQuestionOrder(sample, 'notes-asc', (r) => r, meta).map((r) => r.hasNote)
		).toEqual([false, true, true]);
		expect(
			sortByQuestionOrder(sample, 'status-asc', (r) => r, meta).map((r) => r.title)
		).toEqual(['Valid Anagram', 'LRU Cache', 'Two Sum']);
		expect(
			sortByQuestionOrder(sample, 'status-desc', (r) => r, meta).map((r) => r.title)
		).toEqual(['Two Sum', 'LRU Cache', 'Valid Anagram']);
	});
});
