import { plainText } from './markdown.ts';

/**
 * A slide's words: what it says without Markdown's marks, and its speaker notes. A slide's
 * table is not searched: its rows are numbers, or live in a sheet that is found by itself.
 */
export function slidesText(record: unknown): string {
	const slide = record as { type?: unknown; text?: unknown; notes?: unknown } | null;
	if (slide?.type !== 'slide' || typeof slide.text !== 'string') return '';
	const notes = typeof slide.notes === 'string' ? slide.notes : '';
	return [plainText(slide.text), notes].filter((part) => part.trim()).join('\n');
}
