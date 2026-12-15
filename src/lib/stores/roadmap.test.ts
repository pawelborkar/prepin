import { afterEach, describe, expect, it } from 'vitest';
import { allQuestions } from '$lib/data/interviewQuestions';
import {
	KEY_LAST_SECTION,
	isRememberableSection,
	normalizeSectionPath,
	roadmapStore
} from '$lib/stores/roadmap.svelte';
import { studyStore } from '$lib/stores/study.svelte';

function makeStorageMock(initial: Record<string, string> = {}) {
	const map = new Map<string, string>(Object.entries(initial));
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => {
			map.set(k, v);
		},
		removeItem: (k: string) => {
			map.delete(k);
		}
	};
}

describe('Last visited section persistence', () => {
	const origWindow = globalThis.window;

	afterEach(() => {
		if (origWindow === undefined) {
			delete (globalThis as { window?: unknown }).window;
		} else {
			(globalThis as { window?: unknown }).window = origWindow;
		}
	});

	it('normalizes and validates rememberable study sections', () => {
		expect(normalizeSectionPath('/neetcode-150/')).toBe('/neetcode-150');
		expect(normalizeSectionPath('/?q=bfs')).toBe('/');

		expect(isRememberableSection('/')).toBe(true);
		expect(isRememberableSection('/frontend')).toBe(true);
		expect(isRememberableSection('/blind-75/')).toBe(true);
		expect(isRememberableSection('/patterns/sliding-window')).toBe(true);
		expect(isRememberableSection('/data-structures/trie')).toBe(true);
		expect(isRememberableSection('/dashboard')).toBe(true);
		expect(isRememberableSection('/notes')).toBe(true);

		expect(isRememberableSection('/privacy')).toBe(false);
		expect(isRememberableSection('/terms')).toBe(false);
		expect(isRememberableSection('/about')).toBe(false);
		expect(isRememberableSection('/patterns/not-a-real-pattern')).toBe(false);
		expect(isRememberableSection('/nonexistent-route')).toBe(false);
	});

	it('redirects from / to the saved last visited section once per session', () => {
		const localStorage = makeStorageMock({ [KEY_LAST_SECTION]: '/neetcode-150' });
		const sessionStorage = makeStorageMock();
		(globalThis as { window?: unknown }).window = { localStorage, sessionStorage };
		(roadmapStore as unknown as { sessionLanded: boolean }).sessionLanded = false;

		expect(roadmapStore.consumeInitialSectionRedirect('/', '', '')).toBe('/neetcode-150');
		// Subsequent calls in the same session do not fight in-app navigation to /
		expect(roadmapStore.consumeInitialSectionRedirect('/', '', '')).toBeNull();
	});

	it('respects explicit search queries or deep links without redirecting', () => {
		const localStorage = makeStorageMock({ [KEY_LAST_SECTION]: '/python' });
		const sessionStorage = makeStorageMock();
		(globalThis as { window?: unknown }).window = { localStorage, sessionStorage };
		(roadmapStore as unknown as { sessionLanded: boolean }).sessionLanded = false;

		expect(roadmapStore.consumeInitialSectionRedirect('/', '?q=two-sum', '')).toBeNull();

		const sessionStorage2 = makeStorageMock();
		(globalThis as { window?: unknown }).window = { localStorage, sessionStorage: sessionStorage2 };
		(roadmapStore as unknown as { sessionLanded: boolean }).sessionLanded = false;

		expect(roadmapStore.consumeInitialSectionRedirect('/react', '', '')).toBeNull();
	});

	it('records valid visited sections and ignores non-section pages', () => {
		const localStorage = makeStorageMock();
		const sessionStorage = makeStorageMock();
		(globalThis as { window?: unknown }).window = { localStorage, sessionStorage };

		roadmapStore.recordVisitedSection('/blind-75/');
		expect(localStorage.getItem(KEY_LAST_SECTION)).toBe('/blind-75');
		expect(roadmapStore.lastVisitedSection).toBe('/blind-75');

		roadmapStore.recordVisitedSection('/privacy');
		expect(localStorage.getItem(KEY_LAST_SECTION)).toBe('/blind-75');

		roadmapStore.recordVisitedSection('/');
		expect(localStorage.getItem(KEY_LAST_SECTION)).toBe('/');
	});

	it('automatically enrolls solved problems into FSRS review queue without duplicates', async () => {
		const localStorage = makeStorageMock();
		const sessionStorage = makeStorageMock();
		(globalThis as { window?: unknown }).window = {
			localStorage,
			sessionStorage,
			dispatchEvent: () => true
		};

		const sampleItem = allQuestions.find((q) => q.track === 'short' && q.category === 'dsa')!;
		expect(sampleItem).toBeDefined();

		roadmapStore.checks = {};
		studyStore.cardsByKey = new Map();
		studyStore.loaded = true;

		roadmapStore.setCheck(sampleItem, true, 'workbench');
		await new Promise((r) => setTimeout(r, 10));

		expect(roadmapStore.isChecked(sampleItem)).toBe(true);
		expect(studyStore.hasCard(sampleItem.pKey)).toBe(true);

		const enrolledCard = studyStore.cardsByKey.get(sampleItem.pKey);
		expect(enrolledCard?.title).toBe(sampleItem.title);
		expect(enrolledCard?.card.reps).toBe(1);
		expect(studyStore.isDue(sampleItem.pKey)).toBe(false);
		expect(new Date(enrolledCard!.card.due).getTime()).toBeGreaterThan(Date.now());

		// Unchecking an unreviewed auto-enrolled card removes it cleanly
		roadmapStore.setCheck(sampleItem, false, 'workbench');
		await new Promise((r) => setTimeout(r, 10));
		expect(roadmapStore.isChecked(sampleItem)).toBe(false);
		expect(studyStore.hasCard(sampleItem.pKey)).toBe(false);
	});
});
