/*
 * One slide's Markdown, read into the blocks the screen lays out. A slide is short, so this
 * reads the part of Markdown a slide needs and nothing more: headings, bullets and numbered
 * items (nested twice), one quote, fenced code, paragraphs; in a line bold, italic, code and
 * links. What it does not know stays as the characters typed, so nothing a person writes is
 * lost. A picture of the workspace (`![what it shows](picture:…)`) is a block of its own, wherever
 * in the words it stands. One with an address elsewhere is not loaded (every viewer would fetch
 * it from there): it reads as its description.
 *
 * Plain functions, no screen: the screen, the search text and the file all read a slide here.
 */

import { readRef, type PictureRef } from '../../pictures/ref.ts';

/** A run of text in one line, with the marks it carries. */
export type Inline = { text: string; bold?: true; italic?: true; code?: true; href?: string };

export type SlideBlock =
	| { type: 'heading'; level: 1 | 2 | 3; inline: Inline[] }
	| { type: 'paragraph'; inline: Inline[] }
	| { type: 'list'; ordered: boolean; items: ListItem[] }
	| { type: 'quote'; inline: Inline[] }
	| { type: 'code'; text: string }
	| { type: 'picture'; picture: PictureRef; alt: string };

/**
 * One point of a list. `number` is the number written in front of it („3.“), kept as written:
 * a list that starts at 3, or goes on after a nested point, shows what its writer wrote.
 */
export type ListItem = { inline: Inline[]; depth: 0 | 1 | 2; number?: number };

/** How a slide is laid out, picked from what is written on it. */
export type SlideLayout =
	'empty' | 'title' | 'statement' | 'content' | 'figure' | 'picture' | 'headed' | 'beside';

const PICTURE = /!\[((?:\\.|[^\]\\])*)\]\( *<?(picture:[a-z0-9]+-\d+x\d+)>?(?: [^)]*)?\)/g;

/** A line without its pictures, and the pictures. */
function takePictures(line: string): { rest: string; pictures: SlideBlock[] } {
	if (!line.includes('picture:')) return { rest: line, pictures: [] };
	const pictures: SlideBlock[] = [];
	const rest = line.replace(PICTURE, (whole, alt: string, ref: string) => {
		const picture = readRef(ref);
		if (!picture) return whole;
		const said = parseInline(alt).map((run) => run.text);
		pictures.push({ type: 'picture', picture, alt: said.join('').trim() });
		return ' ';
	});
	return pictures.length > 0 ? { rest: rest.trimEnd(), pictures } : { rest: line, pictures };
}

// ── Lines ─────────────────────────────────────────────────────────────────────────────────

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * Follows fenced code through a text, line by line: `open` and `close` for a fence's two
 * edges, `inside` for the lines between, null for every other line. Whatever stands in a fence
 * is code, never a heading or a slide separator; the deck file (deck.ts) reads fences the same
 * way.
 */
export function fenceTracker(): (line: string) => 'open' | 'inside' | 'close' | null {
	let marker: string | null = null;
	return (line) => {
		if (marker === null) {
			const open = FENCE_OPEN.exec(line);
			// A backtick fence's first line holds no further backtick (that is code in a line).
			if (!open || (open[1][0] === '`' && open[2].includes('`'))) return null;
			marker = open[1];
			return 'open';
		}
		const close = FENCE_CLOSE.exec(line);
		if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
			marker = null;
			return 'close';
		}
		return 'inside';
	};
}

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const ITEM = /^([ \t]*)(?:[-*+]|(\d{1,9})[.)])(?:[ \t]+(.*))?$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/** How far a line is indented: a space counts one, a tab runs to the next stop of four. */
function indentOf(space: string): number {
	let width = 0;
	for (const c of space) width = c === '\t' ? width + 4 - (width % 4) : width + 1;
	return width;
}

type OpenList = {
	ordered: boolean;
	items: { parts: string[]; depth: 0 | 1 | 2; number?: number }[];
	/** The indent of the item that opened each depth so far. */
	stack: number[];
};

/** A slide's Markdown as blocks, top to bottom; its pictures last. */
export function parseSlide(text: string): SlideBlock[] {
	const blocks: SlideBlock[] = [];
	const pictures: SlideBlock[] = [];
	const fence = fenceTracker();
	let paragraph: string[] = [];
	let quote: string[] = [];
	let code: string[] | null = null;
	let list: OpenList | null = null;
	// A blank line came just before: a plain line then starts a paragraph, not more of a bullet.
	let blank = false;
	/** The whole slide's share of emphasis pairing (see PAIRING_WORK). */
	const work: Work = { left: PAIRING_WORK };
	const inlineOf = (line: string) => inlineAt(line, 0, work);

	const endParagraph = () => {
		const inline = inlineOf(paragraph.join(' '));
		if (inline.length > 0) blocks.push({ type: 'paragraph', inline });
		paragraph = [];
	};
	const endQuote = () => {
		const inline = inlineOf(quote.join(' '));
		if (inline.length > 0) blocks.push({ type: 'quote', inline });
		quote = [];
	};
	const endList = () => {
		if (!list) return;
		const items = list.items.flatMap(({ parts, depth, number }): ListItem[] => {
			const inline = inlineOf(parts.join(' '));
			if (inline.length === 0) return [];
			return [number === undefined ? { inline, depth } : { inline, depth, number }];
		});
		if (items.length > 0) blocks.push({ type: 'list', ordered: list.ordered, items });
		list = null;
	};
	const endAll = () => {
		endParagraph();
		endQuote();
		endList();
	};

	for (const written of text.replace(/\r\n?/g, '\n').split('\n')) {
		let line = written;
		const fenced = fence(line);
		if (fenced === 'open') {
			endAll();
			code = [];
			continue;
		}
		if (fenced === 'inside') {
			code?.push(line);
			continue;
		}
		if (fenced === 'close') {
			blocks.push({ type: 'code', text: (code ?? []).join('\n') });
			code = null;
			continue;
		}
		const taken = takePictures(line);
		line = taken.rest;
		pictures.push(...taken.pictures);
		if (!line.trim()) {
			endParagraph();
			endQuote();
			blank = true;
			continue;
		}
		// A rule has no place on a slide; it only ends what came before it.
		if (RULE.test(line)) {
			endAll();
			blank = false;
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading) {
			endAll();
			const inline = inlineOf((heading[2] ?? '').replace(/(^|[ \t]+)#+[ \t]*$/, '').trim());
			const level = Math.min(heading[1].length, 3) as 1 | 2 | 3;
			if (inline.length > 0) blocks.push({ type: 'heading', level, inline });
			blank = false;
			continue;
		}
		const quoted = QUOTE.exec(line);
		if (quoted) {
			endParagraph();
			endList();
			if (quoted[1].trim()) quote.push(quoted[1].trim());
			blank = false;
			continue;
		}
		const item = ITEM.exec(line);
		if (item) {
			endParagraph();
			endQuote();
			const indent = indentOf(item[1]);
			const ordered = item[2] !== undefined;
			if (list) {
				while (list.stack.length > 1 && indent < list.stack[list.stack.length - 1] - 1) {
					list.stack.pop();
				}
				const deeper = indent >= list.stack[list.stack.length - 1] + 2;
				// A top-level item of the other sort starts a list of its own.
				if (!deeper && list.stack.length === 1 && list.ordered !== ordered) endList();
				else if (deeper && list.stack.length < 3) list.stack.push(indent);
			}
			list ??= { ordered, items: [], stack: [indent] };
			const depth = (list.stack.length - 1) as 0 | 1 | 2;
			// A marker with nothing after it yet (a bullet being typed) is no item.
			if (item[3]?.trim()) {
				list.items.push({
					parts: [item[3].trim()],
					depth,
					...(ordered ? { number: Number(item[2]) } : {})
				});
			}
			blank = false;
			continue;
		}
		// A plain line right under a bullet is more of that bullet.
		if (list && !blank && list.items.length > 0) {
			list.items[list.items.length - 1].parts.push(line.trim());
			continue;
		}
		endList();
		endQuote();
		paragraph.push(line.trim());
		blank = false;
	}
	// A fence nobody closed runs to the end of the slide.
	if (code !== null) blocks.push({ type: 'code', text: (code as string[]).join('\n') });
	endAll();
	// The layout gives pictures their own room beside the words: they come after them.
	return [...blocks, ...pictures];
}

// ── Inside a line ─────────────────────────────────────────────────────────────────────────

type Delimiter = { mark: '*' | '_'; count: number; opens: boolean; closes: boolean };
type Piece = Inline | Delimiter;

const isDelimiter = (piece: Piece): piece is Delimiter => 'mark' in piece;
const PUNCTUATION = /[\p{P}\p{S}]/u;
const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

/** Where a link goes, if it is one a slide may carry: the web or a mail address. */
function safeHref(url: string): string | undefined {
	const href = url.trim();
	return /^(https?:|mailto:)/i.test(href) ? href : undefined;
}

/** The index of the run of exactly `count` backticks that closes a code span, or -1. */
function closingTicks(src: string, from: number, count: number): number {
	for (let i = from; i < src.length; i++) {
		if (src[i] !== '`') continue;
		let n = 1;
		while (src[i + n] === '`') n++;
		if (n === count) return i;
		i += n - 1;
	}
	return -1;
}

/** How far a link's text and its address may each run. Past it, the bracket is a character. */
const LINK_TEXT = 1000;
const LINK_URL = 2100;
/** How deep links may stand in links' texts; deeper, the text is taken as it is written. */
const LINK_DEPTH = 6;

/**
 * `[text](url)` starting at the bracket at `at`: its text, its address and where it ends. It
 * looks ahead a bounded way only, so a slide of brackets nobody closed is read in one pass.
 */
function readLink(
	src: string,
	at: number,
	/** Where the line's last `)` stands: past it, nothing closes an address. */
	lastParen: number
): { text: string; url: string; end: number } | null {
	let depth = 0;
	let i = at;
	const stop = Math.min(src.length, at + LINK_TEXT);
	for (; i < stop; i++) {
		const c = src[i];
		if (c === '\\') i++;
		else if (c === '`') {
			let n = 1;
			while (src[i + n] === '`') n++;
			const close = closingTicks(src, i + n, n);
			i = close === -1 ? i + n - 1 : close + n - 1;
		} else if (c === '[') depth++;
		else if (c === ']' && --depth === 0) break;
	}
	if (i >= stop || src[i + 1] !== '(' || i + 1 >= lastParen) return null;
	const text = src.slice(at + 1, i);
	let j = i + 2;
	while (src[j] === ' ') j++;
	const last = Math.min(src.length, j + LINK_URL);
	let url: string;
	if (src[j] === '<') {
		const close = src.indexOf('>', j);
		if (close === -1 || close > last) return null;
		url = src.slice(j + 1, close);
		j = close + 1;
	} else {
		let parens = 0;
		const start = j;
		for (; j < last; j++) {
			const c = src[j];
			if (c === '\\') j++;
			else if (c === '(') parens++;
			else if (c === ')') {
				if (parens === 0) break;
				parens--;
			} else if (c === ' ' || c === '\t' || c === '\n') break;
		}
		url = src.slice(start, j).replace(/\\([!-/:-@[-`{-~])/g, '$1');
	}
	while (src[j] === ' ') j++;
	// A title in quotes after the address is allowed and not kept.
	if (src[j] === '"' || src[j] === "'") {
		const close = src.indexOf(src[j], j + 1);
		if (close === -1) return null;
		j = close + 1;
		while (src[j] === ' ') j++;
	}
	return src[j] === ')' ? { text, url, end: j + 1 } : null;
}

/** A line cut into text, code, links and the runs of `*` and `_` that may mark emphasis. */
function pieces(src: string, depth: number, work: Work): Piece[] {
	const out: Piece[] = [];
	let plain = '';
	const flush = () => {
		if (plain) out.push({ text: plain });
		plain = '';
	};
	const lastParen = src.lastIndexOf(')');
	let i = 0;
	while (i < src.length) {
		const c = src[i];
		if (c === '\\' && i + 1 < src.length && ASCII_PUNCTUATION.test(src[i + 1])) {
			plain += src[i + 1];
			i += 2;
		} else if (c === '`') {
			let n = 1;
			while (src[i + n] === '`') n++;
			const close = closingTicks(src, i + n, n);
			if (close === -1) {
				plain += src.slice(i, i + n);
				i += n;
				continue;
			}
			let inner = src.slice(i + n, close);
			if (inner.length > 1 && inner.startsWith(' ') && inner.endsWith(' ') && inner.trim()) {
				inner = inner.slice(1, -1);
			}
			flush();
			if (inner) out.push({ text: inner, code: true });
			i = close + n;
		} else if (c === '*' || c === '_') {
			let n = 1;
			while (src[i + n] === c) n++;
			const before = src[i - 1];
			const after = src[i + n];
			const punctBefore = before !== undefined && PUNCTUATION.test(before);
			const punctAfter = after !== undefined && PUNCTUATION.test(after);
			const left = !isSpace(after) && (!punctAfter || isSpace(before) || punctBefore);
			const right = !isSpace(before) && (!punctBefore || isSpace(after) || punctAfter);
			flush();
			out.push({
				mark: c,
				count: n,
				// An underscore inside a word (snake_case) marks nothing.
				opens: c === '*' ? left : left && (!right || punctBefore),
				closes: c === '*' ? right : right && (!left || punctAfter)
			});
			i += n;
		} else if (c === '[' || (c === '!' && src[i + 1] === '[')) {
			const picture = c === '!';
			const link = readLink(src, picture ? i + 1 : i, lastParen);
			if (!link) {
				plain += c;
				i++;
				continue;
			}
			flush();
			const href = picture ? undefined : safeHref(link.url);
			// A link in a link's text in a link's text …: read a few deep, then taken as written.
			const runs =
				depth < LINK_DEPTH ? inlineAt(link.text, depth + 1, work) : [{ text: link.text }];
			for (const run of runs) {
				if (picture) out.push({ text: run.text });
				else if (href) out.push({ ...run, href });
				else out.push({ ...run, href: undefined });
			}
			i = link.end;
		} else if (c === '<') {
			const auto = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(src.slice(i));
			if (!auto) {
				plain += c;
				i++;
				continue;
			}
			flush();
			out.push({ text: auto[1], href: auto[1] });
			i += auto[0].length;
		} else {
			plain += c;
			i++;
		}
	}
	flush();
	return out;
}

/**
 * How much pairing of emphasis marks one slide's text gets, counted in pieces looked at and
 * marked. A slide a person writes uses a few thousand; the bound keeps text made to be slow
 * (it is read on every screen that shows the slide) to a few hundredths of a second.
 */
const PAIRING_WORK = 1_000_000;
type Work = { left: number };

/** One line of Markdown as runs of text with their marks. */
export function parseInline(text: string): Inline[] {
	return inlineAt(text, 0, { left: PAIRING_WORK });
}

function inlineAt(text: string, depth: number, work: Work): Inline[] {
	const all = pieces(text, depth, work);
	// Emphasis, the way CommonMark pairs it: every closing run looks back for the nearest run
	// of the same character that can open; what stands between them takes the mark. The looking
	// back and the marking are counted against the slide's `work`: once it is used up (text
	// made to be slow: thousands of marks nobody opened, or nested thousands deep), the marks
	// left are the characters typed.
	for (let c = 0; c < all.length && work.left > 0; c++) {
		const closer = all[c];
		if (!isDelimiter(closer) || !closer.closes || closer.count === 0) continue;
		let o = c - 1;
		for (; o >= 0; o--) {
			const opener = all[o];
			if (!isDelimiter(opener) || opener.mark !== closer.mark) continue;
			if (!opener.opens || opener.count === 0) continue;
			const both = opener.closes || closer.opens;
			const sum = opener.count + closer.count;
			if (both && sum % 3 === 0 && !(opener.count % 3 === 0 && closer.count % 3 === 0)) continue;
			break;
		}
		work.left -= c - Math.max(o, 0);
		if (o < 0) continue;
		const opener = all[o] as Delimiter;
		const strong = opener.count >= 2 && closer.count >= 2;
		const mark = strong ? { bold: true as const } : { italic: true as const };
		for (let k = o + 1; k < c; k++) {
			const between = all[k];
			// A run that found no partner in here is the characters typed.
			all[k] = isDelimiter(between)
				? { text: between.mark.repeat(between.count), ...mark }
				: { ...between, ...mark };
		}
		work.left -= c - o;
		const used = strong ? 2 : 1;
		opener.count -= used;
		closer.count -= used;
		if (closer.count > 0) c--;
	}

	const runs: Inline[] = [];
	for (const piece of all) {
		const run: Inline = isDelimiter(piece) ? { text: piece.mark.repeat(piece.count) } : piece;
		if (!run.text) continue;
		const last = runs[runs.length - 1];
		if (
			last &&
			last.bold === run.bold &&
			last.italic === run.italic &&
			last.code === run.code &&
			last.href === run.href
		) {
			last.text += run.text;
		} else {
			// Only the marks a run carries are keys of it.
			runs.push({
				text: run.text,
				...(run.bold ? { bold: true as const } : {}),
				...(run.italic ? { italic: true as const } : {}),
				...(run.code ? { code: true as const } : {}),
				...(run.href ? { href: run.href } : {})
			});
		}
	}
	return runs;
}

// ── What a slide says ─────────────────────────────────────────────────────────────────────

const words = (inline: Inline[]) => inline.map((run) => run.text).join('');

function blockText(block: SlideBlock): string {
	if (block.type === 'code') return block.text;
	if (block.type === 'picture') return block.alt;
	if (block.type === 'list') return block.items.map((item) => words(item.inline)).join('\n');
	return words(block.inline);
}

/** A slide's words without Markdown's marks, block by block, one per line. */
export function plainText(text: string): string {
	return parseSlide(text)
		.map(blockText)
		.filter((line) => line.trim())
		.join('\n');
}

/** What a slide is called in a list: its first heading, else its first line; '' when empty. */
export function slideTitle(text: string): string {
	const blocks = parseSlide(text);
	const heading = blocks.find((block) => block.type === 'heading');
	if (heading) return blockText(heading).trim();
	const first = blocks.find((block) => block.type !== 'picture' || block.alt);
	if (!first) return '';
	if (first.type === 'picture') return first.alt;
	if (first.type === 'code') {
		return (first.text.split('\n').find((line) => line.trim()) ?? '').trim();
	}
	for (const line of text.split(/\r\n?|\n/)) {
		const said = plainText(line).split('\n')[0]?.trim();
		if (said) return said;
	}
	return '';
}

/**
 * The layout for a slide, from what is written on it: nothing at all is `empty`; a table or
 * chart makes it a `figure`; headings alone (with at most one line under them) a `title`; one
 * quote (with at most one line under it, who said it) a `statement`; anything else `content`.
 * With pictures: they alone are a `picture`; under a heading they take the room (`headed`); with
 * more words, or a table or a chart, they stand `beside` them.
 */
export function slideLayout(all: SlideBlock[], hasData: boolean): SlideLayout {
	const blocks = all.filter((block) => block.type !== 'picture');
	if (blocks.length < all.length) {
		if (hasData) return 'beside';
		if (blocks.length === 0) return 'picture';
		return blocks.every((block) => block.type === 'heading') ? 'headed' : 'beside';
	}
	if (hasData) return 'figure';
	if (blocks.length === 0) return 'empty';
	const count = (type: SlideBlock['type']) => blocks.filter((b) => b.type === type).length;
	const headings = count('heading');
	const paragraphs = count('paragraph');
	if (headings > 0 && paragraphs <= 1 && headings + paragraphs === blocks.length) return 'title';
	if (
		blocks[0].type === 'quote' &&
		(blocks.length === 1 || (blocks.length === 2 && blocks[1].type === 'paragraph'))
	) {
		return 'statement';
	}
	return 'content';
}
