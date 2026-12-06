/*
 * A slide's Markdown as the document the slide's editor works on, and back. The slide is
 * written on the slide itself (slide-editor.svelte), but what is kept stays Markdown: agents,
 * the deck file, a shared copy and search all read `text`.
 *
 *   text ── parseSlide ──▶ blocks ── docOf ──▶ the editor's document ── textOf ──▶ text
 *
 * The editor holds what a slide's layout knows: headings, paragraphs, bullets and numbers
 * (nested twice), a quote, code, and bold, italic, code and links in a line. Pictures are not
 * part of its document: the slide shows them beside the words, and `textOf` writes them back
 * after the words. A slide whose Markdown would not come back the same from the editor (a list
 * numbered 1, 1, 1, a link around code) is not `held`: it is shown and edited as text, and
 * never rewritten.
 *
 * Plain functions, no screen and no editor: the document is ProseMirror's JSON.
 */

import { parseSlide, type Inline, type ListItem, type SlideBlock } from './markdown.ts';

/** A mark on a run of text, as the editor's document writes it. */
export type DocMark = { type: string; attrs?: Record<string, unknown> };

/** A node of the editor's document (ProseMirror JSON). */
export type DocNode = {
	type: string;
	attrs?: Record<string, unknown>;
	content?: DocNode[];
	text?: string;
	marks?: DocMark[];
};

export type SlideDoc = { type: 'doc'; content: DocNode[] };

/** A picture a slide names: its reference and what it shows. */
export type SlidePicture = { ref: string; alt: string };

// ── Markdown's blocks as the editor's document ──────────────────────────────────────────────

function runsOf(inline: Inline[]): DocNode[] {
	return inline.map((run) => {
		// Code stands alone: the editor's code mark takes no other mark beside it.
		const marks: DocMark[] = run.code
			? [{ type: 'code' }]
			: [
					...(run.href ? [{ type: 'link', attrs: { href: run.href } }] : []),
					...(run.bold ? [{ type: 'bold' }] : []),
					...(run.italic ? [{ type: 'italic' }] : [])
				];
		return marks.length > 0
			? { type: 'text', text: run.text, marks }
			: { type: 'text', text: run.text };
	});
}

const paragraph = (inline: Inline[]): DocNode =>
	inline.length > 0 ? { type: 'paragraph', content: runsOf(inline) } : { type: 'paragraph' };

/**
 * A list's flat items (each with its depth) as nested lists. Items at one depth that change
 * from numbered to not (or back) start a list of their own.
 */
function listsOf(
	items: ListItem[],
	from: number,
	depth: number
): { nodes: DocNode[]; next: number } {
	const nodes: DocNode[] = [];
	let i = from;
	let open: { ordered: boolean; node: DocNode } | null = null;
	while (i < items.length && items[i].depth >= depth) {
		const item = items[i];
		const ordered = item.number !== undefined;
		if (!open || open.ordered !== ordered) {
			const node: DocNode = ordered
				? { type: 'orderedList', attrs: { start: item.number }, content: [] }
				: { type: 'bulletList', content: [] };
			open = { ordered, node };
			nodes.push(node);
		}
		const entry: DocNode = { type: 'listItem', content: [paragraph(item.inline)] };
		i++;
		if (i < items.length && items[i].depth > depth) {
			const nested = listsOf(items, i, depth + 1);
			entry.content!.push(...nested.nodes);
			i = nested.next;
		}
		open.node.content!.push(entry);
	}
	return { nodes, next: i };
}

/** What an empty slide's editor starts with: a heading waiting for its words. */
export const emptySlideDoc = (): SlideDoc => ({
	type: 'doc',
	content: [{ type: 'heading', attrs: { level: 1 } }]
});

/** A slide's blocks (markdown.ts) as the editor's document; its pictures are left out. */
export function docOf(blocks: SlideBlock[]): SlideDoc {
	const content: DocNode[] = [];
	for (const block of blocks) {
		if (block.type === 'heading') {
			content.push({
				type: 'heading',
				attrs: { level: block.level },
				content: runsOf(block.inline)
			});
		} else if (block.type === 'paragraph') {
			content.push(paragraph(block.inline));
		} else if (block.type === 'quote') {
			content.push({ type: 'blockquote', content: [paragraph(block.inline)] });
		} else if (block.type === 'code') {
			content.push(
				block.text
					? { type: 'codeBlock', content: [{ type: 'text', text: block.text }] }
					: { type: 'codeBlock' }
			);
		} else if (block.type === 'list') {
			content.push(...listsOf(block.items, 0, 0).nodes);
		}
	}
	return content.length > 0 ? { type: 'doc', content } : emptySlideDoc();
}

/** The pictures among a slide's blocks, in the order they are written. */
export function picturesOf(blocks: SlideBlock[]): SlidePicture[] {
	return blocks.flatMap((block) =>
		block.type === 'picture' ? [{ ref: block.picture.ref, alt: block.alt }] : []
	);
}

// ── The editor's document as Markdown ───────────────────────────────────────────────────────

const WORD = /[\p{L}\p{N}]/u;
const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;

/**
 * A run's words with a backslash before what Markdown would read as a mark, and only there, so
 * that what an agent or a file reads stays plain: an underscore inside a word (snake_case), a
 * `<` that opens no address and a backslash before a letter stand as they are.
 */
function escaped(text: string): string {
	return text.replace(/[\\`*_[\]<]/g, (c, at: number) => {
		const next = text[at + 1];
		if (c === '_') return WORD.test(text[at - 1] ?? '') && WORD.test(next ?? '') ? c : '\\_';
		if (c === '<') return /^<(?:https?:\/\/|mailto:)/i.test(text.slice(at)) ? '\\<' : c;
		if (c === '\\') return next === undefined || ASCII_PUNCTUATION.test(next) ? '\\\\' : c;
		return `\\${c}`;
	});
}

/** Code in a line: fenced by more backticks than it holds, with room where it needs it. */
function codeSpan(text: string): string {
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
	const fence = '`'.repeat(longest + 1);
	const padded =
		text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' '));
	return padded ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

const markOf = (node: DocNode, type: string) => node.marks?.find((mark) => mark.type === type);

/** A link's address as Markdown takes it: in angle brackets when it holds a space or a bracket. */
function address(href: string): string {
	const url = href.replace(/[\n<>]/g, '');
	return /[\s()]/.test(url) ? `<${url}>` : url;
}

/** One line's runs as Markdown. Space at the edge of a marked run stands outside the mark. */
function lineOf(nodes: DocNode[] | undefined): string {
	let out = '';
	for (const node of nodes ?? []) {
		if (node.type !== 'text' || !node.text) continue;
		const text = node.text.replace(/\s*\n\s*/g, ' ');
		const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
		if (!core) {
			out += text;
			continue;
		}
		let said: string;
		if (markOf(node, 'code')) said = codeSpan(core);
		else {
			const bold = !!markOf(node, 'bold');
			const italic = !!markOf(node, 'italic');
			const stars = '*'.repeat((bold ? 2 : 0) + (italic ? 1 : 0));
			said = `${stars}${escaped(core)}${stars}`;
		}
		const href = markOf(node, 'link')?.attrs?.href;
		if (typeof href === 'string' && /^(https?:|mailto:)/i.test(href.trim())) {
			said = `[${said}](${address(href.trim())})`;
		}
		out += lead + said + trail;
	}
	return out.trim();
}

/** A paragraph's line, kept from being read as a heading, a quote, a point, a rule or a fence. */
function plainLine(line: string): string {
	if (/^(#{1,6}([ \t]|$)|>|[-+]([ \t]|$)|~~~|-{3,}[ \t]*$)/.test(line)) return `\\${line}`;
	return line.replace(/^(\d{1,9})([.)])([ \t]|$)/, '$1\\$2$3');
}

/** A heading's words, with `#` at their end kept from closing the heading. */
const headingLine = (line: string) => line.replace(/#+$/, (marks) => marks.replace(/#/g, '\\#'));

function fenced(text: string): string {
	const longest = Math.max(
		2,
		...(text.match(/^ {0,3}`{3,}/gm) ?? []).map((run) => run.trim().length)
	);
	const fence = '`'.repeat(longest + 1);
	return `${fence}\n${text}\n${fence}`;
}

/** The lines of every text block under a node (a quote's paragraphs), top to bottom. */
function linesUnder(node: DocNode): string[] {
	if (node.type === 'paragraph' || node.type === 'heading') return [lineOf(node.content)];
	if (node.type === 'codeBlock') return (node.content?.[0]?.text ?? '').split('\n');
	return (node.content ?? []).flatMap(linesUnder);
}

const isList = (node: DocNode) => node.type === 'bulletList' || node.type === 'orderedList';

/**
 * A list's lines. A slide nests twice; anything deeper stands at the second step in. A point
 * with nothing on it yet is not written, and takes no number.
 */
function listLines(list: DocNode, depth: number, lines: string[]) {
	const ordered = list.type === 'orderedList';
	let number = typeof list.attrs?.start === 'number' ? list.attrs.start : 1;
	const indent = '    '.repeat(Math.min(depth, 2));
	for (const item of list.content ?? []) {
		// More paragraphs in a point are more of that point.
		const line = (item.content ?? [])
			.filter((part) => !isList(part))
			.map((part) => linesUnder(part).join(' ').trim())
			.filter(Boolean)
			.join(' ');
		if (line) lines.push(`${indent}${ordered ? `${number++}.` : '-'} ${line}`);
		for (const part of item.content ?? []) if (isList(part)) listLines(part, depth + 1, lines);
	}
}

/** A picture's line. What it shows is kept clear of the bracket that ends it. */
const pictureLine = ({ ref, alt }: SlidePicture) => `![${escaped(alt)}](${ref})`;

/**
 * The editor's document as a slide's Markdown, its pictures after the words. Empty blocks (a
 * line nobody wrote on yet) are not written.
 */
export function textOf(doc: SlideDoc, pictures: SlidePicture[] = []): string {
	const blocks: string[] = [];
	for (const node of doc.content ?? []) {
		if (node.type === 'heading') {
			const line = headingLine(lineOf(node.content));
			const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 3);
			if (line) blocks.push(`${'#'.repeat(level)} ${line}`);
		} else if (node.type === 'paragraph') {
			const line = lineOf(node.content);
			if (line) blocks.push(plainLine(line));
		} else if (node.type === 'blockquote') {
			const lines = linesUnder(node).filter((line) => line.trim());
			if (lines.length > 0) blocks.push(lines.map((line) => `> ${line}`).join('\n'));
		} else if (node.type === 'codeBlock') {
			blocks.push(fenced(node.content?.[0]?.text ?? ''));
		} else if (isList(node)) {
			const lines: string[] = [];
			listLines(node, 0, lines);
			if (lines.length > 0) blocks.push(lines.join('\n'));
		}
	}
	return [...blocks, ...pictures.map(pictureLine)].join('\n\n');
}

// ── Whether the editor can hold a slide ─────────────────────────────────────────────────────

/** Runs as the slide draws them: code takes no bold or italic, space at a mark's edge has none. */
function drawn(inline: Inline[]): Inline[] {
	const runs: Inline[] = [];
	const push = (run: Inline) => {
		if (!run.text) return;
		const last = runs[runs.length - 1];
		if (
			last &&
			last.bold === run.bold &&
			last.italic === run.italic &&
			last.code === run.code &&
			last.href === run.href
		) {
			last.text += run.text;
		} else runs.push({ ...run });
	};
	for (const run of inline) {
		if (run.code) {
			push({ text: run.text, code: true, ...(run.href ? { href: run.href } : {}) });
			continue;
		}
		if (!run.bold && !run.italic) {
			push(run);
			continue;
		}
		const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text)!;
		const bare = run.href ? { href: run.href } : {};
		push({ text: lead, ...bare });
		push({ ...run, text: core });
		push({ text: trail, ...bare });
	}
	// The words at a line's two ends carry no space.
	if (runs.length > 0) {
		runs[0].text = runs[0].text.trimStart();
		runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
	}
	return runs.filter((run) => run.text);
}

function drawnBlocks(blocks: SlideBlock[]): unknown[] {
	return blocks.map((block) => {
		if (block.type === 'list') {
			return {
				...block,
				items: block.items.map((item) => ({ ...item, inline: drawn(item.inline) }))
			};
		}
		if (block.type === 'code' || block.type === 'picture') return block;
		return { ...block, inline: drawn(block.inline) };
	});
}

/**
 * Whether the editor can hold this slide: what it would write back draws the same slide. A
 * slide that is not held is edited as text and never rewritten by the editor.
 */
export function held(text: string): boolean {
	const blocks = parseSlide(text);
	// Code that is also a link is drawn as the link; the editor's code takes no link.
	const runs = blocks.flatMap((block) =>
		block.type === 'list'
			? block.items.flatMap((item) => item.inline)
			: block.type === 'code' || block.type === 'picture'
				? []
				: block.inline
	);
	if (runs.some((run) => run.code && run.href)) return false;
	const again = parseSlide(textOf(docOf(blocks), picturesOf(blocks)));
	return JSON.stringify(drawnBlocks(blocks)) === JSON.stringify(drawnBlocks(again));
}

/** The text the editor would write for this slide as it is: what `held` compares, for the screen. */
export function rewritten(text: string): string {
	const blocks = parseSlide(text);
	return textOf(docOf(blocks), picturesOf(blocks));
}
