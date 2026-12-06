import type { Store } from '@klementine/svelte-draw/core';
import { ArtifactError } from '../../live/error.ts';
import {
	answer,
	changeOf,
	Gate,
	initOf,
	readRequest,
	reply,
	requestId,
	type Push,
	type Reply
} from './bridge.ts';
import { isHello } from './frame.ts';
import { itemChars, itemId, type ItemRecord, type PageRecord } from './model.ts';

/*
 * The side of a page's conversation that holds its data (bridge.ts says what is said). A tile's
 * screen and a shared copy's both keep the page's records in a store and speak for it through
 * this; what differs is only where the store's changes go.
 */

const TOO_FAST = 'Too many at once. Try again in a moment.';

export class PageHost {
	#store: Store<PageRecord>;
	#post: (message: Reply | Push) => void;
	#me: () => { name: string; hue: string };
	// Every message of the frame passes the first gate before it is looked at; a write passes the
	// second as well.
	#messages = new Gate(60, 120);
	#writes = new Gate();
	/** What the page holds in all, kept as it changes: how many items, and their characters. */
	#held = { items: 0, chars: 0 };
	#greeted = false;

	constructor(o: {
		store: Store<PageRecord>;
		/** Says something to the frame. */
		post: (message: Reply | Push) => void;
		/** Who is looking: their name, and their colour as CSS. */
		me: () => { name: string; hue: string };
	}) {
		this.#store = o.store;
		this.#post = o.post;
		this.#me = o.me;
	}

	#items = () =>
		this.#store.snapshot().filter((record): record is ItemRecord => record.type === 'item');

	/** Tells the page who is looking and what it holds, once it has said hello. */
	greet() {
		if (this.#greeted) this.#post(initOf(this.#me(), this.#items()));
	}

	/** Another frame: nothing is said to it before its own hello. */
	newFrame() {
		this.#greeted = false;
	}

	/**
	 * What the frame says. The caller has checked that it is this page's frame; nothing in the
	 * message is trusted: it is counted before it is looked at, and checked before anything is
	 * changed. A change it asks for is a person's change.
	 */
	hear(message: unknown) {
		if (!this.#messages.allow()) {
			const re = requestId(message);
			if (re !== null) this.#post(reply.fail(re, 'too_fast', TOO_FAST));
			return;
		}
		if (isHello(message)) {
			this.#greeted = true;
			this.greet();
			return;
		}
		try {
			const request = readRequest(message);
			if (!request) return;
			if (!this.#writes.allow()) {
				this.#post(reply.fail(request.id, 'too_fast', TOO_FAST));
				return;
			}
			const now = this.#store.get(itemId(request.collection, request.key));
			const { put, remove } = answer(now?.type === 'item' ? now : undefined, request, this.#held);
			if (put) this.#store.put([put], 'user');
			if (remove) this.#store.remove([remove], 'user');
			this.#post(reply.ok(request.id, null));
		} catch (e) {
			const re = requestId(message);
			if (re === null) return;
			if (e instanceof ArtifactError) this.#post(reply.fail(re, e.code, e.message));
			else this.#post(reply.fail(re, 'internal', 'The tile could not answer.'));
		}
	}

	/** Tells the page what changes in its data, whoever changes it, until the answer is called. */
	follow(): () => void {
		const all = this.#items();
		this.#held = {
			items: all.length,
			chars: all.reduce((sum, item) => sum + itemChars(item), 0)
		};
		const count = (record: PageRecord, sign: 1 | -1) => {
			if (record.type !== 'item') return;
			this.#held.items += sign;
			this.#held.chars += sign * itemChars(record);
		};
		return this.#store.listen((diff) => {
			for (const record of Object.values(diff.added)) {
				count(record, 1);
				if (record.type === 'item') this.#post(changeOf(record, false));
			}
			for (const [was, record] of Object.values(diff.updated)) {
				count(was, -1);
				count(record, 1);
				if (record.type === 'item') this.#post(changeOf(record, false));
			}
			for (const record of Object.values(diff.removed)) {
				count(record, -1);
				if (record.type === 'item') this.#post(changeOf(record, true));
			}
		});
	}
}
