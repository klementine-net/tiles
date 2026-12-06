import type { Id } from '#convex/_generated/dataModel.js';

/** A passage in one block of a document's text, with the words around it for finding it again. */
export type Anchor = {
	blockId: string;
	start: number;
	end: number;
	exact: string;
	prefix: string;
	suffix: string;
};

/**
 * The thing in a tile a comment is on: one of its records (a slide, a shape, a card), what it
 * was called when the comment was written (kept for when the thing is gone), and a detail the
 * kind owns (a sheet's range).
 */
export type On = { record: string; about: string; detail?: string };

/**
 * A comment as the screens show it (`notes.list`): a thread's first comment or one of its
 * replies. It is on a passage of a document (`anchor`), on a thing in the tile (`on`), or, with
 * neither, on the whole tile. A thread's first comment carries its number in the tile and
 * where it stands: `open` (somebody has to do something), `answered` (an agent said the last
 * word: your turn), `resolved`.
 */
export type Note = {
	id: Id<'notes'>;
	parentId?: Id<'notes'>;
	n?: number;
	status?: 'open' | 'answered' | 'resolved';
	anchor?: Anchor;
	on?: On;
	text: string;
	state: 'open' | 'resolved';
	/** Who wrote it: a person in the hue they have in this tile, or an agent by its name. */
	author: { name: string; picture?: string; hue: number; agent: boolean };
	mine: boolean;
	createdAt: number;
	updatedAt: number;
};

/** A comment on a passage: what a document's margin shows. */
export type PassageNote = Note & { anchor: Anchor };
