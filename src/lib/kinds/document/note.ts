import type { Id } from '#convex/_generated/dataModel.js';

/** A note as the room shows it (`notes.list`): a thread's first note or one of its replies. */
export type Note = {
	id: Id<'notes'>;
	parentId?: Id<'notes'>;
	anchor: {
		blockId: string;
		start: number;
		end: number;
		exact: string;
		prefix: string;
		suffix: string;
	};
	text: string;
	state: 'open' | 'resolved';
	/** Who wrote it, in the hue they have in this tile (as their face and caret there). */
	author: { name: string; picture?: string; hue: number };
	mine: boolean;
	createdAt: number;
	updatedAt: number;
};
