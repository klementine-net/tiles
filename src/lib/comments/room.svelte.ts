import { getContext, setContext } from 'svelte';
import type { Anchor, On } from './note.js';

/** The id the thread being started goes by until it is saved. */
export const DRAFT = 'draft';

/**
 * What a tile's screen offers the comments: the thing picked in it right now, which a new
 * comment would be on (null: nothing picked, so the whole tile), and how it shows a thing a
 * comment is on (a slide comes to the stage, a shape into view). `has` says whether a thing
 * is still there, and `name` what it is called now (a slide that moved is „Slide 3“ now).
 */
export type Pointer = {
	picked: () => On | null;
	show: (on: On) => void;
	has: (on: On) => boolean;
	name?: (on: On) => string | undefined;
};

/**
 * The comments' state for one tile, shared by its screen, the threads and the panel beside it:
 * which thread is selected and hovered, the passage selected in a document's paper (its tools
 * offer a comment on it), the new thread being written there, which comment is being replied
 * to or edited (one at a time each: starting one closes the other), and what the tile's screen
 * points at.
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

	/** Another tile is open: nothing of the one before is selected, written or asked for. */
	reset() {
		this.selected = null;
		this.hovered = null;
		this.pending = null;
		this.draft = null;
		this.replyingTo = null;
		this.editing = null;
		this.whole = false;
		this.aim = null;
		this.asking = false;
	}

	#pointer = $state<Pointer | null>(null);
	/** The picked thing was let go for the next comment: it is about the whole tile. */
	whole = $state(false);
	/** A thing a comment was asked for by name (a card's menu), until that comment is sent. */
	aim = $state<On | null>(null);
	/** A comment was asked for from the tile's screen: the panel's field takes the focus. */
	asking = $state(false);

	/** The tile's screen says what it points at; the answer takes that back. */
	point(pointer: Pointer): () => void {
		this.#pointer = pointer;
		return () => {
			if (this.#pointer === pointer) this.#pointer = null;
		};
	}
	/** What the tile's screen has picked right now; null: nothing. */
	get pointed(): On | null {
		return this.#pointer?.picked() ?? null;
	}
	/** What a new comment would be on; null: the whole tile. */
	get picked(): On | null {
		return this.whole ? null : (this.aim ?? this.pointed);
	}
	/** The next comment is about the whole tile, whatever is picked. */
	letGo() {
		this.whole = true;
		this.aim = null;
	}
	/** A comment was sent, or another thing was picked: the next one is on what is picked then. */
	settle() {
		this.whole = false;
		this.aim = null;
	}
	/** Shows the thing a comment is on, where the screen can. */
	show(on: On) {
		this.#pointer?.show(on);
	}
	/** What the thing a comment is on is called now; what it was called then, where it is gone. */
	name(on: On): string {
		return this.#pointer?.name?.(on) || on.about || on.detail || '';
	}
	/** Whether the thing a comment is on is still there; true where the screen cannot tell. */
	has(on: On): boolean {
		return this.#pointer?.has(on) ?? true;
	}
	/** A comment is asked for (a key in the tile's tools): on `on`, or on what is picked. */
	ask(on?: On) {
		this.whole = false;
		this.aim = on ?? null;
		this.asking = true;
	}
}

const KEY = Symbol('tiles.room');
/** The tile's page provides the room; its screen and the panel beside it use it. */
export const provideRoom = () => setContext(KEY, new Room());
export const useRoom = () => getContext<Room>(KEY);
