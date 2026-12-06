/**
 * The block document: what an agent pushes and what the review page renders.
 * A block is one anchorable unit (paragraph, heading, list item, …). Its inline formatting is a
 * flat list of runs; `text` is the concatenation of the runs and is the coordinate space every
 * anchor lives in (plain-text offsets within the block).
 */

import { readRef } from '../../pictures/ref.ts';

export type Run = { text: string; marks?: string[]; href?: string };

export type BlockType =
	'heading' | 'paragraph' | 'quote' | 'code' | 'list-item' | 'table-row' | 'hr' | 'picture';

export type Block = {
	id: string;
	type: BlockType;
	/** Heading depth (1–6) or list nesting depth (0-based); table rows: 0 = header, 1 = body. */
	level?: number;
	ordered?: boolean;
	lang?: string;
	/** A picture's reference (src/lib/pictures/ref.ts); the block's text is its caption. */
	picture?: string;
	runs: Run[];
	text: string;
};

export const BLOCK_TYPES: BlockType[] = [
	'heading',
	'paragraph',
	'quote',
	'code',
	'list-item',
	'table-row',
	'hr',
	'picture'
];

export const runsText = (runs: Run[]) => runs.map((r) => r.text).join('');

/** Adjacent runs with identical formatting fold into one. */
export function mergeRuns(runs: Run[]): Run[] {
	const out: Run[] = [];
	for (const r of runs) {
		if (!r.text) continue;
		const last = out[out.length - 1];
		if (last && last.href === r.href && sameMarks(last.marks, r.marks)) last.text += r.text;
		else out.push({ ...r, marks: r.marks?.length ? [...r.marks] : undefined });
	}
	return out;
}

const sameMarks = (a?: string[], b?: string[]) =>
	(a ?? []).length === (b ?? []).length && (a ?? []).every((m) => (b ?? []).includes(m));

/**
 * Accept blocks an agent sent directly: tolerate missing ids/text, reject unknown shapes.
 * Returns an error string instead of throwing, so callers map it to a machine-readable code.
 */
export function normalizeBlocks(input: unknown): { blocks: Block[] } | { error: string } {
	if (!Array.isArray(input)) return { error: 'blocks must be an array' };
	const seen = new Set<string>();
	const blocks: Block[] = [];
	for (const [i, raw] of input.entries()) {
		if (!raw || typeof raw !== 'object') return { error: `block ${i} is not an object` };
		const b = raw as Partial<Block> & { text?: unknown };
		const type = (b.type ?? 'paragraph') as BlockType;
		if (!BLOCK_TYPES.includes(type))
			return { error: `block ${i}: unknown type "${String(b.type)}"` };
		if (type === 'picture' && !readRef(b.picture)) {
			return { error: `block ${i}: a picture needs its reference (picture_add gives one)` };
		}
		let runs: Run[];
		if (Array.isArray(b.runs)) {
			const parsed = b.runs.map(toRun);
			if (parsed.includes(null)) return { error: `block ${i}: every run needs text` };
			runs = mergeRuns(parsed as Run[]);
		} else if (typeof b.text === 'string') runs = [{ text: b.text }];
		else runs = [];
		let id = typeof b.id === 'string' && b.id ? b.id : `b${i + 1}`;
		while (seen.has(id)) id = `${id}-${i + 1}`;
		seen.add(id);
		blocks.push(
			compactBlock({
				id,
				type,
				level: typeof b.level === 'number' ? b.level : undefined,
				ordered: typeof b.ordered === 'boolean' ? b.ordered : undefined,
				lang: typeof b.lang === 'string' ? b.lang : undefined,
				picture: readRef(b.picture)?.ref,
				runs,
				text: runsText(runs)
			})
		);
	}
	return { blocks };
}

const toRun = (r: unknown): Run | null => {
	if (typeof r === 'string') return { text: r };
	if (!r || typeof r !== 'object' || typeof (r as Run).text !== 'string') return null;
	const x = r as Run;
	return {
		text: x.text,
		marks: Array.isArray(x.marks) ? x.marks.map(String) : undefined,
		href: typeof x.href === 'string' ? x.href : undefined
	};
};

/** Drop undefined fields so the object round-trips through Convex validators unchanged. */
export function compactBlock(b: Block): Block {
	const out: Block = { id: b.id, type: b.type, runs: b.runs.map(compactRun), text: b.text };
	if (b.level !== undefined) out.level = b.level;
	if (b.ordered !== undefined) out.ordered = b.ordered;
	if (b.lang !== undefined) out.lang = b.lang;
	if (b.picture !== undefined) out.picture = b.picture;
	return out;
}

const compactRun = (r: Run): Run => {
	const out: Run = { text: r.text };
	if (r.marks?.length) out.marks = r.marks;
	if (r.href) out.href = r.href;
	return out;
};
