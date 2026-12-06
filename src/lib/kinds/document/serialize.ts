import { putPictures } from '../../pictures/markdown.ts';
import type { Block, Run } from './blocks.ts';

/*
 * Blocks → Markdown, the way markdown.ts reads it back: what an agent reads, what the Markdown
 * field shows, what a download holds. Round trip is the rule: parsing what this writes gives
 * the same blocks (tests/document.test.ts). Text is escaped only where Markdown would read it
 * as syntax, so it stays readable.
 */

/** Marks from the outside in; a link is outermost. */
const MARK_ORDER = ['strong', 'em', 'del'] as const;
const DELIM: Record<(typeof MARK_ORDER)[number], string> = { strong: '**', em: '*', del: '~~' };

/** The separator markdown.ts puts between a table row's cells. */
export const CELL_SEPARATOR = '  ·  ';

type Open = { kind: 'link'; href: string } | { kind: (typeof MARK_ORDER)[number] };

const sameOpen = (a: Open, b: Open) =>
	a.kind === b.kind && (a.kind !== 'link' || a.href === (b as { href: string }).href);

function opensOf(run: Run): Open[] {
	const opens: Open[] = [];
	if (run.href) opens.push({ kind: 'link', href: run.href });
	for (const mark of MARK_ORDER) if (run.marks?.includes(mark)) opens.push({ kind: mark });
	return opens;
}

const openText = (o: Open) => (o.kind === 'link' ? '[' : DELIM[o.kind]);

function closeText(o: Open): string {
	if (o.kind !== 'link') return DELIM[o.kind];
	// Angle brackets keep spaces and parentheses inside a link's address.
	return /[\s()<>]/.test(o.href) && !/[<>]/.test(o.href) ? `](<${o.href}>)` : `](${o.href})`;
}

/** Text that Markdown must not read as syntax. */
function escapeText(text: string, inTable: boolean): string {
	let out = text.replace(/[\\`*[\]<~]/g, '\\$&');
	if (inTable) out = out.replace(/\|/g, '\\|');
	// An underscore at a word's edge could open emphasis; one inside a word cannot.
	const word = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
	out = out.replace(/_/g, (m, at: number, all: string) =>
		word(all[at - 1]) && word(all[at + 1]) ? m : '\\_'
	);
	return out;
}

/** What a line must not start with, or it would become another kind of block. */
function escapeLineStart(line: string): string {
	return line
		.replace(/^(\s*)(#{1,6})(?=\s|$)/, '$1\\$2')
		.replace(/^(\s*)([>+-])(?=\s|$)/, '$1\\$2')
		.replace(/^(\s*)(\d{1,9})([.)])(?=\s|$)/, '$1$2\\$3')
		.replace(/^(\s*)(=+|-{3,})\s*$/, (_, ws: string, mark: string) => `${ws}\\${mark}`);
}

function codeSpan(text: string): string {
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((s) => s.length));
	const fence = '`'.repeat(longest + 1);
	const pad = text.startsWith('`') || text.endsWith('`') || /^ .* $/.test(text) ? ' ' : '';
	return `${fence}${pad}${text}${pad}${fence}`;
}

/**
 * A block's runs as inline Markdown. Marks open and close as a stack, so a word that is bold and
 * then also italic reads `**bold *both***`, never two touching delimiters. Spaces at a mark's
 * edge move outside it (Markdown ignores a delimiter that touches a space on its inner side).
 */
export function inlineMarkdown(runs: Run[], o: { inTable?: boolean } = {}): string {
	// A run of spaces carries no visible formatting; its marks would only break the delimiters.
	const clean: Run[] = runs
		.filter((r) => r.text)
		.map((r) =>
			!r.text.trim() && !r.marks?.includes('code') ? { text: r.text, href: r.href } : r
		);
	let out = '';
	let stack: Open[] = [];
	let pendingSpace = '';
	for (const run of clean) {
		const want = opensOf(run);
		let keep = 0;
		while (keep < stack.length && keep < want.length && sameOpen(stack[keep], want[keep])) keep++;
		const closing = stack.slice(keep).reverse();
		const opening = want.slice(keep);
		out += closing.map(closeText).join('') + pendingSpace;
		const code = run.marks?.includes('code');
		const lead = code ? '' : (run.text.match(/^\s+/)?.[0] ?? '');
		const trail = code ? '' : (run.text.slice(lead.length).match(/\s+$/)?.[0] ?? '');
		const core = run.text.slice(lead.length, run.text.length - trail.length);
		out += lead + opening.map(openText).join('');
		out += code ? codeSpan(core) : escapeText(core, !!o.inTable);
		pendingSpace = trail;
		stack = want;
	}
	out += [...stack].reverse().map(closeText).join('') + pendingSpace;
	return out;
}

/** Lines of inline Markdown: a hard line break inside a block becomes `\` at a line's end. */
function lines(runs: Run[]): string[] {
	return inlineMarkdown(runs).split('\n').map(escapeLineStart);
}

function codeBlock(block: Block): string {
	const longest = Math.max(0, ...(block.text.match(/`+/g) ?? []).map((s) => s.length));
	const fence = '`'.repeat(Math.max(3, longest + 1));
	return `${fence}${block.lang ?? ''}\n${block.text}\n${fence}`;
}

function splitCells(runs: Run[]): Run[][] {
	const cells: Run[][] = [[]];
	for (const run of runs) {
		const parts = run.text.split(CELL_SEPARATOR);
		parts.forEach((text, i) => {
			if (i > 0) cells.push([]);
			if (text) cells[cells.length - 1].push({ ...run, text });
		});
	}
	return cells;
}

function tableRow(block: Block): string {
	return `| ${splitCells(block.runs)
		.map((cell) => inlineMarkdown(cell, { inTable: true }) || ' ')
		.join(' | ')} |`;
}

/** One block on its own, as an agent reads it next to its id (a list item without its nesting). */
export function blockMarkdown(block: Block): string {
	switch (block.type) {
		case 'heading': {
			const level = Math.min(6, Math.max(1, block.level ?? 1));
			return `${'#'.repeat(level)} ${inlineMarkdown(block.runs).replace(/\n/g, ' ')}`;
		}
		case 'paragraph':
			return lines(block.runs).join('\\\n');
		case 'quote':
			return lines(block.runs)
				.map((line) => `> ${line}`)
				.join('\\\n');
		case 'list-item':
			return `${block.ordered ? '1.' : '-'} ${lines(block.runs).join('\\\n   ')}`;
		case 'code':
			return codeBlock(block);
		case 'hr':
			return '---';
		case 'table-row':
			return tableRow(block);
		case 'picture':
			return `![${escapeText(block.text.replace(/\s+/g, ' ').trim(), false)}](${block.picture})`;
	}
}

/**
 * A whole document as Markdown. List items nest by their `level` (each level indented to its
 * parent's text, as Markdown requires); consecutive table rows make one table, the first row its
 * header.
 */
export function blocksToMarkdown(blocks: Block[]): string {
	const out: string[] = [];
	/** Per nesting level: where the item's text starts, and the numbering of an ordered list. */
	let list: { indent: number; width: number; ordered: boolean; n: number }[] = [];
	let i = 0;
	while (i < blocks.length) {
		const block = blocks[i];
		if (block.type === 'table-row') {
			const rows: string[] = [];
			let first = true;
			while (i < blocks.length && blocks[i].type === 'table-row') {
				const row = tableRow(blocks[i]);
				rows.push(row);
				if (first) {
					const cells = splitCells(blocks[i].runs).length;
					rows.push(`| ${Array(cells).fill('---').join(' | ')} |`);
					first = false;
				}
				i++;
			}
			out.push(rows.join('\n'));
			list = [];
			continue;
		}
		if (block.type === 'list-item') {
			const items: string[] = [];
			while (i < blocks.length && blocks[i].type === 'list-item') {
				const item = blocks[i];
				// A level can only go one deeper than the item before it.
				const level = Math.min(item.level ?? 0, list.length);
				list = list.slice(0, level + 1);
				const parent = list[level - 1];
				const indent = parent ? parent.indent + parent.width : 0;
				const prev = list[level];
				const ordered = !!item.ordered;
				const n = prev && prev.ordered === ordered ? prev.n + 1 : 1;
				const marker = ordered ? `${n}.` : '-';
				const width = marker.length + 1;
				list[level] = { indent, width, ordered, n };
				const pad = ' '.repeat(indent);
				const text = lines(item.runs).join(`\\\n${pad}${' '.repeat(width)}`);
				items.push(`${pad}${marker} ${text}`);
				i++;
			}
			out.push(items.join('\n'));
			continue;
		}
		list = [];
		out.push(blockMarkdown(block));
		i++;
	}
	return out.join('\n\n') + (out.length ? '\n' : '');
}

/**
 * A document as its file: the title as the first heading, then its blocks, then its pictures
 * (by name, as `data:` addresses): the file holds them itself.
 */
export const documentFile = (
	title: string,
	blocks: Block[],
	pictures: ReadonlyMap<string, string> = new Map()
) => putPictures(`# ${title}\n\n${blocksToMarkdown(blocks)}`, pictures);
