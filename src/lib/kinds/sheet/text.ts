/**
 * A sheet's words: what was typed into each cell, formulas left out (their result is not kept,
 * and `=SUM(B2:B9)` is not something anyone searches for).
 */
export function sheetText(record: unknown): string {
	const cell = record as { type?: unknown; input?: unknown } | null;
	if (cell?.type !== 'cell' || typeof cell.input !== 'string') return '';
	return cell.input.startsWith('=') ? '' : cell.input;
}
