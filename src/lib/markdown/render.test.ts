import { describe, expect, it } from 'vitest';
import {
	addNoteTag,
	computeMarkdownFormatEdit,
	countNoteWords,
	formatRelativeNoteTime,
	getNoteSnippet,
	normalizeNoteTag
} from './render';

describe('markdown formatting & note helpers', () => {
	it('wraps bold, inline code, code blocks, and links cleanly with selection positions', () => {
		const boldEmpty = computeMarkdownFormatEdit('hello ', 6, 6, 'bold');
		expect(boldEmpty).toEqual({ next: 'hello **text**', selectionStart: 8, selectionEnd: 12 });

		const boldSel = computeMarkdownFormatEdit('use hash map', 4, 12, 'bold');
		expect(boldSel).toEqual({ next: 'use **hash map**', selectionStart: 6, selectionEnd: 14 });

		const codeSel = computeMarkdownFormatEdit('call map()', 5, 10, 'code');
		expect(codeSel).toEqual({ next: 'call `map()`', selectionStart: 6, selectionEnd: 11 });

		const linkSel = computeMarkdownFormatEdit('see docs here', 4, 8, 'link');
		expect(linkSel.next).toBe('see [docs](https://) here');
		expect(linkSel.selectionStart).toBe(11);
		expect(linkSel.selectionEnd).toBe(19);

		const blockInline = computeMarkdownFormatEdit('Note: const x = 1;', 6, 18, 'codeblock');
		expect(blockInline.next).toBe('Note: \n```\nconst x = 1;\n```');
	});

	it('toggles bullet lists and checklists across multi-line selections', () => {
		const source = 'first\nsecond';
		const bullet = computeMarkdownFormatEdit(source, 0, source.length, 'list');
		expect(bullet.next).toBe('- first\n- second');

		const toggledOff = computeMarkdownFormatEdit(bullet.next, 0, bullet.next.length, 'list');
		expect(toggledOff.next).toBe(source);

		const convertedToChecklist = computeMarkdownFormatEdit(
			bullet.next,
			0,
			bullet.next.length,
			'checklist'
		);
		expect(convertedToChecklist.next).toBe('- [ ] first\n- [ ] second');

		const checklistOff = computeMarkdownFormatEdit(
			convertedToChecklist.next,
			0,
			convertedToChecklist.next.length,
			'checklist'
		);
		expect(checklistOff.next).toBe(source);
	});

	it('normalizes, deduplicates, and caps custom note tags', () => {
		expect(normalizeNoteTag('  #Edge Case!! ')).toBe('edge-case');
		expect(normalizeNoteTag('###')).toBe('');

		let tags: string[] = [];
		tags = addNoteTag(tags, '#DP');
		tags = addNoteTag(tags, 'dp');
		tags = addNoteTag(tags, 'System Design');
		expect(tags).toEqual(['dp', 'system-design']);

		const capped = addNoteTag(
			['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
			'overflow'
		);
		expect(capped).toHaveLength(12);
	});

	it('computes clean snippets, word counts, and relative timestamps', () => {
		expect(
			getNoteSnippet('## Approach\nUse **two pointers** with `O(1)` space.\n```js\nlet l = 0;\n```', 84)
		).toBe('Approach Use two pointers with O(1) space. code');
		expect(getNoteSnippet('## Approach\nUse **two pointers** with `O(1)` space.', 41)).toBe(
			'Approach Use two pointers with O(1) spac…'
		);
		expect(countNoteWords('  one   two\nthree  ')).toBe(3);
		expect(countNoteWords('   ')).toBe(0);

		const now = 1_700_000_000_000;
		expect(formatRelativeNoteTime(now - 10_000, now)).toBe('just now');
		expect(formatRelativeNoteTime(now - 5 * 60_000, now)).toBe('5m ago');
		expect(formatRelativeNoteTime(now - 3 * 3600_000, now)).toBe('3h ago');
		expect(formatRelativeNoteTime(now - 2 * 86400_000, now)).toBe('2d ago');
	});
});
