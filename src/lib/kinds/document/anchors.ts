import type { Block } from './blocks.ts';
import type { Anchor } from './selection.ts';

/*
 * Where a note's passage is now. A note keeps the block's id, the offsets, the words it marks
 * (`exact`) and a few words on either side. When the block changes, the offsets can point at
 * the wrong words; the words themselves are then looked for again, the one with the most
 * matching context winning. A passage that is no longer there is "detached": the note stays,
 * with its quote, and says so.
 */

/** A note's passage in the block as it is now, or null when it is gone. */
export function relocate(
	anchor: Pick<Anchor, 'start' | 'end' | 'exact' | 'prefix' | 'suffix'>,
	block: Pick<Block, 'text'> | undefined
): { start: number; end: number } | null {
	if (!block) return null;
	const text = block.text;
	const { start, end, exact, prefix, suffix } = anchor;

	// A caret note between two words: where its context meets, else where it was.
	if (!exact) {
		if (
			text.slice(Math.max(0, start - prefix.length), start) === prefix &&
			text.startsWith(suffix, start)
		) {
			return { start, end: start };
		}
		const joined = text.indexOf(prefix + suffix);
		if (joined >= 0 && (prefix || suffix)) {
			const at = joined + prefix.length;
			return { start: at, end: at };
		}
		const at = Math.min(start, text.length);
		return { start: at, end: at };
	}

	if (text.slice(start, end) === exact) return { start, end };

	let best: { start: number; score: number } | null = null;
	for (let at = text.indexOf(exact); at >= 0; at = text.indexOf(exact, at + 1)) {
		const score =
			commonSuffix(text.slice(0, at), prefix) * 2 +
			commonPrefix(text.slice(at + exact.length), suffix) * 2 -
			Math.abs(at - start) / 1000;
		if (!best || score > best.score) best = { start: at, score };
	}
	return best ? { start: best.start, end: best.start + exact.length } : null;
}

function commonPrefix(a: string, b: string): number {
	let n = 0;
	while (n < a.length && n < b.length && a[n] === b[n]) n++;
	return n;
}

function commonSuffix(a: string, b: string): number {
	let n = 0;
	while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
	return n;
}
