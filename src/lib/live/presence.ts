/** How often a screen says it is still in an artifact, in ms; it counts as gone after 2.5 times this. */
export const HEARTBEAT_MS = 10_000;

/** After this long without typing, a person no longer counts as writing in a block. */
export const WRITING_MS = 5_000;

/** A screen tells where its person is at most this often (a caret, a pointer), in ms. */
export const PLACE_MS = 100;

/** Where a person's caret is in a document: a block's id and the position inside its text. */
export type Caret = { block: string; offset: number };

/** Where a person's pointer is on a board (page coordinates) and the shapes they have picked. */
export type Pointer = { page: string; x: number; y: number; selection: string[] };

/**
 * Where a person is in a sheet: the cell they are on (`row`, `col`, counted from zero) and the
 * range they have selected (the cell itself when it is one).
 */
export type Cells = {
	row: number;
	col: number;
	top: number;
	left: number;
	bottom: number;
	right: number;
};

/**
 * Where a person is in an artifact: the record they are writing in (`at`: a document's block,
 * for the lease; a sheet's open cell; in a kanban the card that has their keys), their caret in
 * a document, their pointer on a board, their cells in a sheet. Each is null when it does not
 * apply.
 */
export type Place = {
	at: string | null;
	caret: Caret | null;
	pointer: Pointer | null;
	cells: Cells | null;
};

/** Nowhere: how every person starts. */
export const NOWHERE: Place = { at: null, caret: null, pointer: null, cells: null };

/** At most this many picked shapes travel with a pointer. */
export const POINTER_SELECTION = 50;

/** How many person hues the theme has (`PERSON_HUES` in the avatar part, in that order). */
export const PERSON_HUE_COUNT = 5;

// FNV-1a, 32 bit: tiny and stable everywhere (the avatar part's tint uses the same).
function fnv1a(input: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/** The hue (an index into the person hues) a person's id asks for. */
export const ownHue = (id: string) => fnv1a(id) % PERSON_HUE_COUNT;

/**
 * The hue for someone arriving where others already have theirs (`taken`): the one their id asks
 * for when it is free, else the next free one; when every hue is taken, their own (hues repeat
 * past `PERSON_HUE_COUNT` people). Those already there keep theirs.
 */
export function pickHue(id: string, taken: Iterable<number>): number {
	const used = new Set(taken);
	let hue = ownHue(id);
	if (used.size < PERSON_HUE_COUNT) while (used.has(hue)) hue = (hue + 1) % PERSON_HUE_COUNT;
	return hue;
}
