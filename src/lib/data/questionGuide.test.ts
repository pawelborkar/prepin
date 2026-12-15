import { describe, expect, it } from 'vitest';
import { allQuestions } from '$lib/data/interviewQuestions';
import { buildCustomQuestionGuide } from './questionGuide';

describe('buildCustomQuestionGuide', () => {
	it('builds customized question and pattern playbooks for all 18 core patterns', () => {
		const nc150 = allQuestions.filter((q) => q.track === 'short' && q.category === 'neetcode150');
		expect(nc150.length).toBe(150);

		const seenPatterns = new Set<string>();
		for (const item of nc150) {
			const pat = item.pattern || 'Arrays & Hashing';
			seenPatterns.add(pat);
			const guide = buildCustomQuestionGuide(item, pat);

			expect(guide.patternPlaybook.name).toBe(pat);
			expect(guide.patternPlaybook.recognition.length).toBeGreaterThan(20);
			expect(guide.patternPlaybook.mentalModel.length).toBeGreaterThan(20);
			expect(guide.strategySteps.length).toBeGreaterThanOrEqual(3);
			expect(guide.strategySteps[0]).toContain(item.title);
			expect(guide.edgeCases.length).toBeGreaterThanOrEqual(1);
		}

		expect(seenPatterns.size).toBe(18);
	});

	it('resolves technique-based playbooks for FG 300 extended items without explicit pattern', () => {
		const ext = allQuestions.find(
			(q) => q.track === 'short' && q.category === 'dsa' && !q.pattern && (q.tech?.length ?? 0) > 0
		);
		expect(ext).toBeDefined();

		const guide = buildCustomQuestionGuide(ext!, 'MeetAPro FG 300 · Extended High-Frequency');
		expect(guide.patternPlaybook.name).not.toBe('');
		expect(guide.questionFocus).toContain(ext!.freqSummary ? ext!.freqSummary : ext!.title);
		expect(guide.edgeCases.length).toBeGreaterThanOrEqual(1);
	});
});
