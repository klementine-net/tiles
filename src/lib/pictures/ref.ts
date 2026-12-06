/*
 * A picture in a tile. The file itself is kept once, apart from the tile (convex/pictures.ts);
 * what a record, a Markdown line or an agent's answer carries is this reference to it:
 *
 *   picture:k57a…-1200x800
 *
 * its name and its size in pixels, so a screen can leave the right room before it has arrived.
 * Every kind writes it the same way, so it is found in any record or text without knowing the
 * kind. In a file or a shared copy, which bring their pictures along, the names are 1, 2, 3.
 */

export type PictureRef = { ref: string; name: string; w: number; h: number };

/** What a name may be: a picture's id, or a number in a file. */
const NAME = '[a-z0-9]{1,40}';
const REF = `picture:(${NAME})-([1-9]\\d{0,4})x([1-9]\\d{0,4})`;
const WHOLE = new RegExp(`^${REF}$`);

export const pictureRef = (name: string, w: number, h: number) => `picture:${name}-${w}x${h}`;

const read = (m: RegExpMatchArray): PictureRef => ({
	ref: m[0],
	name: m[1],
	w: Number(m[2]),
	h: Number(m[3])
});

/** A reference read; null for anything else. */
export function readRef(text: unknown): PictureRef | null {
	const match = typeof text === 'string' ? WHOLE.exec(text) : null;
	return match && read(match);
}

/** The pictures a text (a record's JSON, Markdown) names, each once, in the order they come. */
export function refsIn(text: string): PictureRef[] {
	// Most records name none: that is told without a search.
	if (!text.includes('picture:')) return [];
	const found = new Map<string, PictureRef>();
	for (const match of text.matchAll(new RegExp(REF, 'g'))) {
		if (!found.has(match[1])) found.set(match[1], read(match));
	}
	return [...found.values()];
}

/** The text with other references in their place, by name; a name that is not in `to` stays. */
export function replaceRefs(text: string, to: ReadonlyMap<string, string>): string {
	if (to.size === 0 || !text.includes('picture:')) return text;
	return text.replace(new RegExp(REF, 'g'), (ref, name: string) => to.get(name) ?? ref);
}
