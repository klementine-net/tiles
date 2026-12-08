import { rangeName, type Pos, type Range, type Whole } from '@klementine/svelte-sheet/core';
import type { On } from '../../comments/note.ts';

/*
 * The cells a sheet's comment is on (docs/comments.md). A comment keeps them as the range's id
 * (the engine's `rangeId`), never as its name: the id follows its cells as a formula's range
 * does, so the comment stays on them when rows or columns are put in, taken out or moved. On a
 * sheet where none ever was, the id of B2:D8 reads `B2:D8`: a comment written before rows could
 * be put in kept that name, and is read as the id it is.
 */

/** Who can say where cells stand: the sheet, or an editor on it. */
type Standing = { whereRange(id: string): Range | undefined };

/**
 * Where the cells of a comment stand now, from its `detail`. Undefined once nothing of them is
 * left, and for a detail that names no cells.
 */
export function cellsOf(sheet: Standing, detail: string | undefined): Range | undefined {
	return detail ? sheet.whereRange(detail) : undefined;
}

/**
 * What a comment on these cells keeps: the top left cell as its record, what the cells were
 * called when it was written, and the range's id as the detail.
 */
export function onCells(
	sheet: { cellId(row: number, col: number): string; rangeId(range: Range): string },
	range: Range
): On {
	return {
		record: sheet.cellId(range.top, range.left),
		about: rangeName(range),
		detail: sheet.rangeId(range)
	};
}

/**
 * The selection as a comment takes it. Whole rows or columns reach to the sheet's edge, where
 * nobody would see the comment's flag: a comment on them is on their cells as far as the sheet
 * is used, and to the cell that takes what is typed.
 */
export function commentRange(o: {
	range: Range;
	whole: Whole;
	used: Range | null;
	anchor: Pos;
}): Range {
	const { range, whole, used, anchor } = o;
	if (whole === 'rows') return { ...range, right: Math.max(used?.right ?? 0, anchor.col) };
	if (whole === 'cols') return { ...range, bottom: Math.max(used?.bottom ?? 0, anchor.row) };
	return range;
}

/**
 * A sheet's comments as an agent reads them: the `detail` of one on cells is where those cells
 * stand now, by name („B3:D9“), which is what an agent's other tools take. Once nothing of the
 * cells is left there is no detail, and `about` still says what they were called.
 */
export function standing<T extends { on: { kind: string; detail?: string } }>(
	sheet: Standing,
	comments: T[]
): T[] {
	return comments.map((comment) => {
		if (comment.on.kind !== 'record' || !comment.on.detail) return comment;
		const at = cellsOf(sheet, comment.on.detail);
		const on = { ...comment.on };
		if (at) on.detail = rangeName(at);
		else delete on.detail;
		return { ...comment, on };
	});
}
