import type { Block } from './blocks.js';

/** A passage in one block's plain text, with the words around it for re-finding it later. */
export type Anchor = {
	blockId: string;
	start: number;
	end: number;
	exact: string;
	prefix: string;
	suffix: string;
};

const CONTEXT = 30;

/** `start..end` of a block as a passage, without the whitespace at its edges; null if nothing is left. */
export function passageOf(block: Block, start: number, end: number): Anchor | null {
	while (start < end && /\s/.test(block.text[start])) start++;
	while (end > start && /\s/.test(block.text[end - 1])) end--;
	if (end <= start) return null;
	return anchorOf(block, start, end);
}

/** The anchor for `start..end` of a block, with its context. */
export function anchorOf(block: Block, start: number, end: number): Anchor {
	return {
		blockId: block.id,
		start,
		end,
		exact: block.text.slice(start, end),
		prefix: block.text.slice(Math.max(0, start - CONTEXT), start),
		suffix: block.text.slice(end, end + CONTEXT)
	};
}
