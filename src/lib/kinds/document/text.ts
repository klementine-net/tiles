/** A document's words: each paragraph's plain text (its block's `text`). */
export function documentText(record: unknown): string {
	const block = (record as { block?: { text?: unknown } } | null)?.block;
	return typeof block?.text === 'string' ? block.text : '';
}
