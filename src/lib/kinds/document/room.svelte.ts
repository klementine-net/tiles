import { getContext, setContext } from 'svelte';
import type { Anchor } from './selection.js';

/** The id the thread being started goes by until it is saved. */
export const DRAFT = 'draft';

/**
 * The review room's state, shared by the paper, the rail and the threads: which thread is
 * selected (pinned to its passage in the rail) and hovered, the passage selected in the paper
 * (the floating „Add note“ offers it), the new thread being written, and which note is being
 * replied to or edited. One at a time each: starting one closes the other.
 */
export class Room {
	selected = $state<string | null>(null);
	hovered = $state<string | null>(null);
	/** The text selected in the paper right now, as a passage, and where to float the offer. */
	pending = $state<{ anchor: Anchor; rect: DOMRect } | null>(null);
	/** The new thread being written. */
	draft = $state<Anchor | null>(null);
	/** The thread a reply is being written in. */
	replyingTo = $state<string | null>(null);
	/** The note being edited. */
	editing = $state<string | null>(null);

	startDraft(anchor: Anchor) {
		this.draft = anchor;
		this.pending = null;
		this.replyingTo = null;
		this.editing = null;
		this.selected = DRAFT;
		window.getSelection()?.removeAllRanges();
	}
	endDraft(savedId?: string) {
		this.draft = null;
		this.selected = savedId ?? null;
	}
	select(id: string | null) {
		if (this.selected === id) return;
		this.selected = id;
		if (id !== DRAFT && this.draft) this.draft = null;
	}
}

const KEY = Symbol('tiles.room');
export const provideRoom = () => setContext(KEY, new Room());
export const useRoom = () => getContext<Room>(KEY);
