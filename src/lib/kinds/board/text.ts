/**
 * A board's words: the text on its shapes (notes, labels, text), its frames' names, and what its
 * pictures are called.
 */
export function boardText(record: unknown): string {
	const r = record as { type?: unknown; name?: unknown; props?: Record<string, unknown> } | null;
	const words = r?.type === 'asset' ? [r.name] : [r?.props?.text, r?.props?.name];
	return words.filter((v): v is string => typeof v === 'string').join(' ');
}
