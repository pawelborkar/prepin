import { Marked, type Tokens } from 'marked';
import DOMPurify from 'dompurify';
import { escapeHljsHtml, highlightCode, sanitizeHljsMarkup } from './highlight';

const markdownParser = new Marked({
	gfm: true,
	breaks: true,
	renderer: {
		code({ text, lang }: Tokens.Code): string {
			const { html, language } = highlightCode(text, lang);
			return `<pre><code class="hljs language-${escapeHljsHtml(language)}">${html}</code></pre>\n`;
		}
	}
});

let purifyHookRegistered = false;

function ensurePurifyLinkHook(): void {
	if (purifyHookRegistered || typeof window === 'undefined' || typeof DOMPurify?.addHook !== 'function') {
		return;
	}
	purifyHookRegistered = true;
	DOMPurify.addHook('afterSanitizeAttributes', (node) => {
		if (node.tagName === 'A') {
			const href = node.getAttribute('href') ?? '';
			if (/^https?:\/\//i.test(href)) {
				node.setAttribute('target', '_blank');
				node.setAttribute('rel', 'noopener noreferrer');
			}
		}
	});
}

/**
 * Validates that an external link uses a safe HTTP(S) scheme, rejecting `javascript:` / `data:` URIs.
 */
export function safeExternalUrl(raw?: string | null): string | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;
	try {
		const parsed = new URL(trimmed);
		return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
	} catch {
		return null;
	}
}

export function escapeHtml(str: string): string {
	return escapeHljsHtml(str);
}

/**
 * Render GFM markdown with Highlight.js syntax-highlighted code blocks into strictly sanitized HTML.
 * Safe in SSR/prerender (falls back to escaped text when DOMPurify lacks a DOM window).
 */
export function renderSafeMarkdown(markdown: string): string {
	if (!markdown.trim()) return '';
	const rawHtml = markdownParser.parse(markdown, { async: false }) as string;
	if (typeof window === 'undefined') {
		return `<p>${escapeHtml(markdown)}</p>`;
	}
	ensurePurifyLinkHook();
	return DOMPurify.sanitize(rawHtml, {
		USE_PROFILES: { html: true },
		FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form'],
		FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
		ALLOW_DATA_ATTR: false,
		ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i
	});
}

/**
 * Render note preview for either Markdown (with auto-detected fenced code blocks)
 * or a directly detected/selected code language.
 */
export function renderNotePreview(source: string, language: string = 'markdown'): string {
	if (!source.trim()) return '';
	if (language === 'markdown') {
		return renderSafeMarkdown(source);
	}
	const { html, language: resolved } = highlightCode(source, language, { autoDetect: false });
	const safe = sanitizeHljsMarkup(html);
	return `<pre><code class="hljs language-${escapeHljsHtml(resolved)}">${safe}</code></pre>`;
}

/**
 * Toggle or insert indentation / markdown formatting inside a <textarea>.
 */
export type MarkdownFormatAction =
	| 'heading'
	| 'bold'
	| 'italic'
	| 'strike'
	| 'code'
	| 'codeblock'
	| 'list'
	| 'ordered-list'
	| 'checklist'
	| 'quote'
	| 'link'
	| 'table'
	| 'hr';

export interface NoteTemplate {
	id: string;
	label: string;
	content: string;
}

export const NOTE_TEMPLATES: readonly NoteTemplate[] = [
	{
		id: 'approach',
		label: 'Approach & Complexity',
		content: '**Approach:** \n\n**Time:** O() · **Space:** O()\n\n**Edge cases:**\n- '
	},
	{
		id: 'takeaways',
		label: 'Key Takeaways',
		content: '- **Rule:** \n- **Gotcha:** \n- **Fix:** '
	},
	{
		id: 'followup',
		label: 'Interview Follow-up',
		content: '**Asked / Context:** \n\n**Follow-up:** '
	}
] as const;

export const PRESET_NOTE_TAGS = ['tricky', 'asked', 'revisit'] as const;

export function normalizeNoteTag(raw: string): string {
	return raw
		.trim()
		.replace(/^#+/, '')
		.toLowerCase()
		.replace(/\s+/g, '-')
		.replace(/[^a-z0-9_-]/g, '')
		.slice(0, 24);
}

export function addNoteTag(
	existing: readonly string[],
	raw: string,
	maxTags = 12
): string[] {
	const clean = normalizeNoteTag(raw);
	if (!clean || existing.includes(clean) || existing.length >= maxTags) {
		return [...existing];
	}
	return [...existing, clean];
}

export function getNoteSnippet(markdown: string, maxLen = 84): string {
	const clean = markdown
		.replace(/```[\s\S]*?```/g, ' [code] ')
		.replace(/[`*_>#~[\]]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!clean) return '';
	return clean.length > maxLen ? `${clean.slice(0, maxLen - 1).trimEnd()}…` : clean;
}

export function countNoteWords(markdown: string): number {
	const trimmed = markdown.trim();
	if (!trimmed) return 0;
	return trimmed.split(/\s+/).length;
}

export function estimateNoteReadMinutes(wordCount: number): number {
	return Math.max(1, Math.ceil(wordCount / 200));
}

export function formatRelativeNoteTime(updatedAt: number, now = Date.now()): string {
	const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
	if (diffSec < 45) return 'just now';
	const diffMin = Math.floor(diffSec / 60);
	if (diffMin < 60) return `${diffMin}m ago`;
	const diffHr = Math.floor(diffMin / 60);
	if (diffHr < 24) return `${diffHr}h ago`;
	const diffDay = Math.floor(diffHr / 24);
	if (diffDay < 30) return `${diffDay}d ago`;
	return new Date(updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const INLINE_WRAPPERS: Partial<Record<MarkdownFormatAction, { delim: string; placeholder: string }>> = {
	bold: { delim: '**', placeholder: 'text' },
	italic: { delim: '*', placeholder: 'text' },
	strike: { delim: '~~', placeholder: 'text' },
	code: { delim: '`', placeholder: 'code' }
};

export function computeMarkdownFormatEdit(
	val: string,
	start: number,
	end: number,
	action: MarkdownFormatAction
): { next: string; selectionStart: number; selectionEnd: number } {
	const selected = val.slice(start, end);

	const inline = INLINE_WRAPPERS[action];
	if (inline) {
		const inner = selected || inline.placeholder;
		const next = `${val.slice(0, start)}${inline.delim}${inner}${inline.delim}${val.slice(end)}`;
		const offset = inline.delim.length;
		return { next, selectionStart: start + offset, selectionEnd: start + offset + inner.length };
	}

	if (action === 'link') {
		const label = selected || 'link text';
		const url = 'https://';
		const inserted = `[${label}](${url})`;
		const next = `${val.slice(0, start)}${inserted}${val.slice(end)}`;
		const urlStart = start + label.length + 3;
		return { next, selectionStart: urlStart, selectionEnd: urlStart + url.length };
	}

	if (action === 'codeblock') {
		const needsLeadingNl = start > 0 && val[start - 1] !== '\n';
		const needsTrailingNl = end < val.length && val[end] !== '\n';
		const lead = needsLeadingNl ? '\n' : '';
		const trail = needsTrailingNl ? '\n' : '';
		const body = selected || '';
		const open = `${lead}\`\`\`\n`;
		const close = `\n\`\`\`${trail}`;
		const next = `${val.slice(0, start)}${open}${body}${close}${val.slice(end)}`;
		const bodyStart = start + open.length;
		return { next, selectionStart: bodyStart, selectionEnd: bodyStart + body.length };
	}

	if (action === 'table') {
		const needsLeadingNl = start > 0 && val[start - 1] !== '\n';
		const needsTrailingNl = end < val.length && val[end] !== '\n';
		const lead = needsLeadingNl ? '\n\n' : start > 0 && val[start - 2] !== '\n' ? '\n' : '';
		const trail = needsTrailingNl ? '\n' : '';
		const tpl = '| Column 1 | Column 2 |\n| --- | --- |\n|  |  |';
		const next = `${val.slice(0, start)}${lead}${tpl}${trail}${val.slice(end)}`;
		const firstCellStart = start + lead.length + 2;
		return { next, selectionStart: firstCellStart, selectionEnd: firstCellStart + 'Column 1'.length };
	}

	if (action === 'hr') {
		const needsLeadingNl = start > 0 && val[start - 1] !== '\n';
		const lead = needsLeadingNl ? '\n\n' : start > 0 ? '\n' : '';
		const insert = `${lead}---\n\n`;
		const next = `${val.slice(0, start)}${insert}${val.slice(end)}`;
		const caret = start + insert.length;
		return { next, selectionStart: caret, selectionEnd: caret };
	}

	// Line-prefix actions: 'heading' | 'quote' | 'list' | 'ordered-list' | 'checklist'
	const lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
	const rawLineEnd = val.indexOf('\n', end);
	const lineEnd = rawLineEnd === -1 ? val.length : rawLineEnd;
	const block = val.slice(lineStart, lineEnd);
	const lines = block.split('\n');

	const checkRe = /^(\s*)- \[[ xX]\] /;
	const listRe = /^(\s*)[-*+] /;
	const orderedRe = /^(\s*)\d+\. /;
	const headingRe = /^(\s*)#{1,6} /;
	const quoteRe = /^(\s*)> /;

	let transformed: string[];

	if (action === 'heading') {
		const allHeadings = lines.every((l) => headingRe.test(l));
		transformed = lines.map((line) =>
			allHeadings ? line.replace(headingRe, '$1') : `## ${line.replace(headingRe, '$1')}`
		);
	} else if (action === 'quote') {
		const allQuotes = lines.every((l) => quoteRe.test(l));
		transformed = lines.map((line) =>
			allQuotes ? line.replace(quoteRe, '$1') : `> ${line}`
		);
	} else if (action === 'ordered-list') {
		const allOrdered = lines.every((l) => orderedRe.test(l));
		transformed = lines.map((line, idx) => {
			if (allOrdered) return line.replace(orderedRe, '$1');
			if (checkRe.test(line)) return line.replace(checkRe, `$1${idx + 1}. `);
			if (listRe.test(line)) return line.replace(listRe, `$1${idx + 1}. `);
			return `${idx + 1}. ${line}`;
		});
	} else {
		const prefix = action === 'checklist' ? '- [ ] ' : '- ';
		const allHaveTarget =
			action === 'checklist'
				? lines.every((l) => checkRe.test(l))
				: lines.every((l) => listRe.test(l) && !checkRe.test(l));

		transformed = lines.map((line) => {
			if (allHaveTarget) {
				return action === 'checklist' ? line.replace(checkRe, '$1') : line.replace(listRe, '$1');
			}
			if (action === 'checklist') {
				if (checkRe.test(line)) return line;
				if (orderedRe.test(line)) return line.replace(orderedRe, '$1- [ ] ');
				if (listRe.test(line)) return line.replace(listRe, '$1- [ ] ');
				return `${prefix}${line}`;
			}
			if (checkRe.test(line)) return line.replace(checkRe, '$1- ');
			if (orderedRe.test(line)) return line.replace(orderedRe, '$1- ');
			if (listRe.test(line)) return line;
			return `${prefix}${line}`;
		});
	}

	const replaced = transformed.join('\n');
	const next = `${val.slice(0, lineStart)}${replaced}${val.slice(lineEnd)}`;
	const delta = replaced.length - block.length;
	const nextPos = Math.max(lineStart, end + delta);
	return { next, selectionStart: nextPos, selectionEnd: nextPos };
}

export function applyMarkdownFormat(
	target: HTMLTextAreaElement,
	action: MarkdownFormatAction,
	getValue: () => string,
	setValue: (next: string) => void
): void {
	const edit = computeMarkdownFormatEdit(
		getValue(),
		target.selectionStart,
		target.selectionEnd,
		action
	);
	setValue(edit.next);
	queueMicrotask(() => {
		target.focus();
		target.selectionStart = edit.selectionStart;
		target.selectionEnd = edit.selectionEnd;
	});
}

/**
 * Insert indentation or wrap selection inside a <textarea> without breaking undo history cleanly.
 */
export function handleMarkdownTextareaKeydown(
	event: KeyboardEvent,
	getValue: () => string,
	setValue: (next: string) => void,
	onTogglePreview?: () => void
): void {
	const target = event.currentTarget;
	if (!(target instanceof HTMLTextAreaElement)) return;

	if (event.key === 'Tab') {
		event.preventDefault();
		const start = target.selectionStart;
		const end = target.selectionEnd;
		const val = getValue();
		if (event.shiftKey) {
			const lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
			if (val.slice(lineStart, lineStart + 2) === '  ') {
				const next = val.slice(0, lineStart) + val.slice(lineStart + 2);
				setValue(next);
				queueMicrotask(() => {
					const pos = Math.max(lineStart, start - 2);
					target.selectionStart = target.selectionEnd = pos;
				});
			}
			return;
		}
		const next = val.slice(0, start) + '  ' + val.slice(end);
		setValue(next);
		queueMicrotask(() => {
			target.selectionStart = target.selectionEnd = start + 2;
		});
		return;
	}

	if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
		event.preventDefault();
		applyMarkdownFormat(target, 'bold', getValue, setValue);
	} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'i') {
		event.preventDefault();
		applyMarkdownFormat(target, 'italic', getValue, setValue);
	} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'e') {
		event.preventDefault();
		applyMarkdownFormat(target, 'code', getValue, setValue);
	} else if (
		onTogglePreview &&
		(event.metaKey || event.ctrlKey) &&
		event.shiftKey &&
		event.key.toLowerCase() === 'p'
	) {
		event.preventDefault();
		onTogglePreview();
	}
}
