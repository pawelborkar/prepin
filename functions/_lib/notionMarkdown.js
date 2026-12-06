/**
 * Bidirectional Markdown <-> Notion Block converter.
 * Uses `marked.lexer` for GFM parsing and enforces Notion API limits
 * (2,000-char rich_text chunks, 100-item rich_text arrays, safe HTTP(S) links,
 * normalized code languages, and max 2-level nested list children).
 */
import { Marked } from 'marked';

const mdLexer = new Marked({ gfm: true, breaks: true });
const MAX_RICH_TEXT_CHARS = 2000;
const MAX_RICH_TEXT_ITEMS = 100;

const NOTION_CODE_LANGS = new Set([
	'abap',
	'agda',
	'arduino',
	'ascii art',
	'assembly',
	'bash',
	'basic',
	'bnf',
	'c',
	'c#',
	'c++',
	'clojure',
	'coffeescript',
	'coq',
	'css',
	'dart',
	'dhall',
	'diff',
	'docker',
	'ebnf',
	'elixir',
	'elm',
	'erlang',
	'f#',
	'flow',
	'fortran',
	'gherkin',
	'glsl',
	'go',
	'graphql',
	'groovy',
	'haskell',
	'hcl',
	'html',
	'idris',
	'java',
	'javascript',
	'json',
	'julia',
	'kotlin',
	'latex',
	'less',
	'lisp',
	'livescript',
	'llvm ir',
	'lua',
	'makefile',
	'markdown',
	'markup',
	'matlab',
	'mathematica',
	'mermaid',
	'nix',
	'notion formula',
	'objective-c',
	'ocaml',
	'pascal',
	'perl',
	'php',
	'plain text',
	'powershell',
	'prolog',
	'protobuf',
	'purescript',
	'python',
	'r',
	'racket',
	'reason',
	'ruby',
	'rust',
	'sass',
	'scala',
	'scheme',
	'scss',
	'shell',
	'smalltalk',
	'solidity',
	'sql',
	'swift',
	'toml',
	'typescript',
	'vb.net',
	'verilog',
	'vhdl',
	'visual basic',
	'webassembly',
	'xml',
	'yaml',
	'java/c/c++/c#'
]);

/** @type {Record<string, string>} */
const CODE_LANG_ALIASES = {
	js: 'javascript',
	jsx: 'javascript',
	mjs: 'javascript',
	cjs: 'javascript',
	ts: 'typescript',
	tsx: 'typescript',
	py: 'python',
	sh: 'bash',
	zsh: 'bash',
	yml: 'yaml',
	cpp: 'c++',
	cc: 'c++',
	cxx: 'c++',
	cs: 'c#',
	csharp: 'c#',
	dockerfile: 'docker',
	md: 'markdown',
	rs: 'rust',
	rb: 'ruby',
	kt: 'kotlin',
	tex: 'latex',
	txt: 'plain text',
	text: 'plain text',
	plaintext: 'plain text'
};

/** @param {string | undefined} rawLang */
export function normalizeNotionCodeLanguage(rawLang) {
	const cleaned = String(rawLang || '')
		.trim()
		.toLowerCase();
	if (!cleaned) return 'plain text';
	if (NOTION_CODE_LANGS.has(cleaned)) return cleaned;
	const mapped = CODE_LANG_ALIASES[cleaned];
	if (mapped && NOTION_CODE_LANGS.has(mapped)) return mapped;
	return 'plain text';
}

/** @param {string | undefined | null} rawUrl */
function safeHttpUrl(rawUrl) {
	if (typeof rawUrl !== 'string') return null;
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	try {
		const u = new URL(trimmed);
		return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
	} catch {
		return null;
	}
}

/**
 * Splits text into chunks <= MAX_RICH_TEXT_CHARS and returns Notion rich_text objects.
 * @param {string} text
 * @param {{ bold?: boolean; italic?: boolean; strikethrough?: boolean; code?: boolean; href?: string | null }} [style]
 */
function buildRichTextParts(text, style = {}) {
	if (!text) return [];
	const safeUrl = safeHttpUrl(style.href);
	const annotations = {};
	if (style.bold) annotations.bold = true;
	if (style.italic) annotations.italic = true;
	if (style.strikethrough) annotations.strikethrough = true;
	if (style.code) annotations.code = true;
	const hasAnnotations = Object.keys(annotations).length > 0;

	const out = [];
	for (let i = 0; i < text.length; i += MAX_RICH_TEXT_CHARS) {
		const chunk = text.slice(i, i + MAX_RICH_TEXT_CHARS);
		/** @type {any} */
		const item = {
			type: 'text',
			text: safeUrl ? { content: chunk, link: { url: safeUrl } } : { content: chunk }
		};
		if (hasAnnotations) item.annotations = { ...annotations };
		out.push(item);
	}
	return out;
}

/**
 * Converts inline Marked tokens into an array of Notion rich_text items.
 * @param {any[] | undefined} tokens
 * @param {{ bold?: boolean; italic?: boolean; strikethrough?: boolean; code?: boolean; href?: string | null }} [style]
 * @returns {any[]}
 */
function inlineTokensToRichText(tokens, style = {}) {
	if (!Array.isArray(tokens) || tokens.length === 0) return [];
	const out = [];
	for (const tok of tokens) {
		if (!tok) continue;
		switch (tok.type) {
			case 'strong':
				out.push(...inlineTokensToRichText(tok.tokens, { ...style, bold: true }));
				break;
			case 'em':
				out.push(...inlineTokensToRichText(tok.tokens, { ...style, italic: true }));
				break;
			case 'del':
				out.push(...inlineTokensToRichText(tok.tokens, { ...style, strikethrough: true }));
				break;
			case 'codespan':
				out.push(...buildRichTextParts(tok.text || '', { ...style, code: true }));
				break;
			case 'link': {
				const safeUrl = safeHttpUrl(tok.href);
				if (safeUrl) {
					if (Array.isArray(tok.tokens) && tok.tokens.length > 0) {
						out.push(...inlineTokensToRichText(tok.tokens, { ...style, href: safeUrl }));
					} else {
						out.push(...buildRichTextParts(tok.text || safeUrl, { ...style, href: safeUrl }));
					}
				} else {
					out.push(...buildRichTextParts(tok.raw || tok.text || '', style));
				}
				break;
			}
			case 'image': {
				const safeUrl = safeHttpUrl(tok.href);
				const label = tok.text || safeUrl || 'image';
				out.push(...buildRichTextParts(label, { ...style, href: safeUrl }));
				break;
			}
			case 'br':
				out.push(...buildRichTextParts('\n', style));
				break;
			case 'escape':
				out.push(...buildRichTextParts(tok.text || '', style));
				break;
			case 'text':
				if (Array.isArray(tok.tokens) && tok.tokens.length > 0) {
					out.push(...inlineTokensToRichText(tok.tokens, style));
				} else {
					out.push(...buildRichTextParts(tok.text || '', style));
				}
				break;
			default:
				if (Array.isArray(tok.tokens) && tok.tokens.length > 0) {
					out.push(...inlineTokensToRichText(tok.tokens, style));
				} else if (typeof tok.text === 'string' && tok.text) {
					out.push(...buildRichTextParts(tok.text, style));
				} else if (typeof tok.raw === 'string' && tok.raw) {
					out.push(...buildRichTextParts(tok.raw, style));
				}
		}
	}
	return out;
}

/**
 * Splits a potentially large rich_text array into <= MAX_RICH_TEXT_ITEMS chunks.
 * @param {any[]} richText
 * @returns {any[][]}
 */
function chunkRichTextArray(richText) {
	if (!richText.length) return [[]];
	const chunks = [];
	for (let i = 0; i < richText.length; i += MAX_RICH_TEXT_ITEMS) {
		chunks.push(richText.slice(i, i + MAX_RICH_TEXT_ITEMS));
	}
	return chunks;
}

/**
 * @param {string} type
 * @param {any[]} richText
 * @param {Record<string, any>} [extra]
 */
function makeTextBlocks(type, richText, extra = {}) {
	const chunks = chunkRichTextArray(richText);
	return chunks.map((chunk, idx) => ({
		object: 'block',
		type,
		[type]: {
			rich_text: chunk,
			...(idx === 0 ? extra : {})
		}
	}));
}

/**
 * @param {any} listToken
 * @param {number} depth
 * @returns {any[]}
 */
function convertListToken(listToken, depth = 0) {
	const blocks = [];
	for (const item of listToken.items || []) {
		const isTask = Boolean(item.task);
		const blockType = isTask
			? 'to_do'
			: listToken.ordered
				? 'numbered_list_item'
				: 'bulleted_list_item';

		const primaryTokens = [];
		const nestedBlocks = [];

		for (const sub of item.tokens || []) {
			if (!sub) continue;
			if (sub.type === 'list') {
				nestedBlocks.push(...convertListToken(sub, depth + 1));
			} else if (sub.type === 'paragraph' || sub.type === 'text') {
				if (primaryTokens.length === 0) {
					if (Array.isArray(sub.tokens) && sub.tokens.length > 0) {
						primaryTokens.push(...sub.tokens);
					} else if (sub.text) {
						primaryTokens.push({ type: 'text', text: sub.text, raw: sub.text });
					}
				} else {
					const extraRich = Array.isArray(sub.tokens)
						? inlineTokensToRichText(sub.tokens)
						: buildRichTextParts(sub.text || '');
					if (extraRich.length > 0) {
						nestedBlocks.push(...makeTextBlocks('paragraph', extraRich));
					}
				}
			} else if (sub.type === 'code') {
				nestedBlocks.push(...convertBlockToken(sub, depth + 1));
			} else if (sub.type !== 'space') {
				nestedBlocks.push(...convertBlockToken(sub, depth + 1));
			}
		}

		let richText = inlineTokensToRichText(primaryTokens);
		if (richText.length === 0 && item.text) {
			richText = buildRichTextParts(item.text);
		}
		if (richText.length > MAX_RICH_TEXT_ITEMS) {
			richText = richText.slice(0, MAX_RICH_TEXT_ITEMS);
		}

		/** @type {any} */
		const payload = { rich_text: richText };
		if (isTask) payload.checked = Boolean(item.checked);

		// Notion only allows 2 levels of nested children in a single create/append request
		if (nestedBlocks.length > 0 && depth < 1) {
			payload.children = nestedBlocks;
			blocks.push({ object: 'block', type: blockType, [blockType]: payload });
		} else {
			blocks.push({ object: 'block', type: blockType, [blockType]: payload });
			if (nestedBlocks.length > 0) {
				blocks.push(...nestedBlocks);
			}
		}
	}
	return blocks;
}

/**
 * @param {any} tok
 * @param {number} depth
 * @returns {any[]}
 */
function convertBlockToken(tok, depth = 0) {
	if (!tok || tok.type === 'space' || tok.type === 'def') return [];

	switch (tok.type) {
		case 'heading': {
			const hType = tok.depth <= 1 ? 'heading_1' : tok.depth === 2 ? 'heading_2' : 'heading_3';
			const rich = inlineTokensToRichText(tok.tokens);
			return makeTextBlocks(hType, rich.length ? rich : buildRichTextParts(tok.text || ''));
		}
		case 'paragraph': {
			const rich = inlineTokensToRichText(tok.tokens);
			if (!rich.length && !tok.text) return [];
			return makeTextBlocks('paragraph', rich.length ? rich : buildRichTextParts(tok.text || ''));
		}
		case 'code': {
			const language = normalizeNotionCodeLanguage(tok.lang);
			const rich = buildRichTextParts(tok.text || '');
			const chunks = chunkRichTextArray(rich);
			return chunks.map((chunk) => ({
				object: 'block',
				type: 'code',
				code: {
					rich_text: chunk,
					language
				}
			}));
		}
		case 'blockquote': {
			const innerRich = [];
			for (const sub of tok.tokens || []) {
				if (sub.type === 'paragraph' || sub.type === 'text') {
					if (innerRich.length > 0) innerRich.push(...buildRichTextParts('\n'));
					innerRich.push(
						...(Array.isArray(sub.tokens)
							? inlineTokensToRichText(sub.tokens)
							: buildRichTextParts(sub.text || ''))
					);
				} else if (sub.text) {
					if (innerRich.length > 0) innerRich.push(...buildRichTextParts('\n'));
					innerRich.push(...buildRichTextParts(sub.text));
				}
			}
			const fallback = innerRich.length ? innerRich : buildRichTextParts(tok.text || '');
			return makeTextBlocks('quote', fallback);
		}
		case 'list':
			return convertListToken(tok, depth);
		case 'hr':
			return [{ object: 'block', type: 'divider', divider: {} }];
		case 'table': {
			const headerRow = (tok.header || []).map((/** @type {any} */ cell) => {
				const rt = inlineTokensToRichText(cell.tokens);
				return (rt.length ? rt : buildRichTextParts(cell.text || '')).slice(0, MAX_RICH_TEXT_ITEMS);
			});
			const bodyRows = (tok.rows || []).map((/** @type {any[]} */ row) =>
				row.map((/** @type {any} */ cell) => {
					const rt = inlineTokensToRichText(cell.tokens);
					return (rt.length ? rt : buildRichTextParts(cell.text || '')).slice(0, MAX_RICH_TEXT_ITEMS);
				})
			);
			const allRows = [headerRow, ...bodyRows].filter((r) => r.length > 0);
			const width = Math.max(1, ...allRows.map((r) => r.length));
			if (!allRows.length) return [];
			const tableRows = allRows.slice(0, 100).map((cells) => {
				const padded = [...cells];
				while (padded.length < width) padded.push([]);
				return {
					object: 'block',
					type: 'table_row',
					table_row: { cells: padded.slice(0, width) }
				};
			});
			return [
				{
					object: 'block',
					type: 'table',
					table: {
						table_width: width,
						has_column_header: true,
						has_row_header: false,
						children: tableRows
					}
				}
			];
		}
		case 'html': {
			const text = String(tok.text || '').trim();
			if (!text) return [];
			return makeTextBlocks('paragraph', buildRichTextParts(text));
		}
		default: {
			if (typeof tok.text === 'string' && tok.text.trim()) {
				return makeTextBlocks('paragraph', buildRichTextParts(tok.text.trim()));
			}
			return [];
		}
	}
}

/**
 * Converts GFM Markdown string to Notion block objects.
 * @param {string} markdown
 * @returns {any[]}
 */
export function markdownToNotionBlocks(markdown) {
	const source = String(markdown || '').replace(/\r\n/g, '\n');
	if (!source.trim()) return [];
	const tokens = mdLexer.lexer(source);
	const blocks = [];
	for (const tok of tokens) {
		blocks.push(...convertBlockToken(tok, 0));
	}
	return blocks;
}

/**
 * Converts Notion rich_text array to Markdown inline text.
 * @param {any[] | undefined} richText
 * @returns {string}
 */
export function richTextToMarkdown(richText) {
	if (!Array.isArray(richText) || richText.length === 0) return '';
	let out = '';
	for (const item of richText) {
		if (!item) continue;
		const plain =
			typeof item.plain_text === 'string'
				? item.plain_text
				: typeof item.text?.content === 'string'
					? item.text.content
					: '';
		if (!plain) continue;

		const ann = item.annotations || {};
		const href = item.href || item.text?.link?.url || null;

		let segment = plain;
		if (ann.code) {
			const ticks = segment.includes('`') ? '``' : '`';
			segment = `${ticks}${segment}${ticks}`;
		} else {
			if (ann.bold) segment = `**${segment}**`;
			if (ann.italic) segment = `*${segment}*`;
			if (ann.strikethrough) segment = `~~${segment}~~`;
		}

		if (href) {
			const safe = safeHttpUrl(href);
			if (safe) segment = `[${segment}](${safe})`;
		}
		out += segment;
	}
	return out;
}

/**
 * Converts Notion block tree (with optional `.children` attached) into clean GFM Markdown.
 * @param {any[]} blocks
 * @param {number} [indent]
 * @returns {string}
 */
export function notionBlocksToMarkdown(blocks, indent = 0) {
	if (!Array.isArray(blocks) || blocks.length === 0) return '';
	const lines = [];
	const prefix = '  '.repeat(indent);

	for (let i = 0; i < blocks.length; i += 1) {
		const block = blocks[i];
		if (!block || typeof block !== 'object') continue;
		const type = block.type;
		const data = block[type] || {};
		const children = Array.isArray(block.children) ? block.children : [];

		switch (type) {
			case 'paragraph': {
				const txt = richTextToMarkdown(data.rich_text);
				lines.push(`${prefix}${txt}`);
				if (children.length) lines.push(notionBlocksToMarkdown(children, indent));
				break;
			}
			case 'heading_1':
				lines.push(`${prefix}# ${richTextToMarkdown(data.rich_text)}`);
				break;
			case 'heading_2':
				lines.push(`${prefix}## ${richTextToMarkdown(data.rich_text)}`);
				break;
			case 'heading_3':
				lines.push(`${prefix}### ${richTextToMarkdown(data.rich_text)}`);
				break;
			case 'bulleted_list_item': {
				lines.push(`${prefix}- ${richTextToMarkdown(data.rich_text)}`);
				if (children.length) lines.push(notionBlocksToMarkdown(children, indent + 1));
				break;
			}
			case 'numbered_list_item': {
				lines.push(`${prefix}1. ${richTextToMarkdown(data.rich_text)}`);
				if (children.length) lines.push(notionBlocksToMarkdown(children, indent + 1));
				break;
			}
			case 'to_do': {
				const mark = data.checked ? 'x' : ' ';
				lines.push(`${prefix}- [${mark}] ${richTextToMarkdown(data.rich_text)}`);
				if (children.length) lines.push(notionBlocksToMarkdown(children, indent + 1));
				break;
			}
			case 'quote': {
				const qText = richTextToMarkdown(data.rich_text);
				for (const line of qText.split('\n')) {
					lines.push(`${prefix}> ${line}`);
				}
				if (children.length) {
					const inner = notionBlocksToMarkdown(children, 0);
					for (const line of inner.split('\n')) {
						if (line.trim()) lines.push(`${prefix}> ${line}`);
					}
				}
				break;
			}
			case 'callout': {
				const icon = data.icon?.emoji ? `${data.icon.emoji} ` : '';
				const cText = richTextToMarkdown(data.rich_text);
				lines.push(`${prefix}> ${icon}${cText}`);
				if (children.length) {
					const inner = notionBlocksToMarkdown(children, 0);
					for (const line of inner.split('\n')) {
						if (line.trim()) lines.push(`${prefix}> ${line}`);
					}
				}
				break;
			}
			case 'code': {
				const lang = data.language && data.language !== 'plain text' ? data.language : '';
				const codeText = (data.rich_text || [])
					.map((/** @type {any} */ r) => r.plain_text ?? r.text?.content ?? '')
					.join('');
				lines.push(`${prefix}\`\`\`${lang}\n${codeText}\n${prefix}\`\`\``);
				break;
			}
			case 'divider':
				lines.push(`${prefix}---`);
				break;
			case 'toggle': {
				const title = richTextToMarkdown(data.rich_text);
				lines.push(`${prefix}**${title}**`);
				if (children.length) lines.push(notionBlocksToMarkdown(children, indent));
				break;
			}
			case 'table': {
				const rows = children.filter((/** @type {any} */ c) => c?.type === 'table_row');
				if (rows.length > 0) {
					const formattedRows = rows.map((/** @type {any} */ r) =>
						(r.table_row?.cells || []).map((/** @type {any} */ cell) =>
							richTextToMarkdown(cell).replace(/\|/g, '\\|').replace(/\n+/g, ' ')
						)
					);
					const colCount = Math.max(1, ...formattedRows.map((/** @type {string[]} */ r) => r.length));
					const padRow = (/** @type {string[]} */ r) => {
						const copy = [...r];
						while (copy.length < colCount) copy.push('');
						return `| ${copy.join(' | ')} |`;
					};
					lines.push(padRow(formattedRows[0]));
					lines.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
					for (let r = 1; r < formattedRows.length; r += 1) {
						lines.push(padRow(formattedRows[r]));
					}
				}
				break;
			}
			case 'bookmark':
			case 'embed': {
				const url = safeHttpUrl(data.url);
				if (url) {
					const cap = richTextToMarkdown(data.caption) || url;
					lines.push(`${prefix}[${cap}](${url})`);
				}
				break;
			}
			case 'image': {
				const rawUrl = data.type === 'external' ? data.external?.url : data.file?.url;
				const url = safeHttpUrl(rawUrl);
				if (url) {
					const cap = richTextToMarkdown(data.caption) || 'image';
					lines.push(`${prefix}![${cap}](${url})`);
				}
				break;
			}
			default: {
				if (Array.isArray(data.rich_text)) {
					const txt = richTextToMarkdown(data.rich_text);
					if (txt) lines.push(`${prefix}${txt}`);
				}
			}
		}
	}

	const separator = indent > 0 ? '\n' : '\n\n';
	const joined = lines.join(separator).replace(/\n{3,}/g, '\n\n');
	return indent === 0 ? joined.trim() : joined;
}
