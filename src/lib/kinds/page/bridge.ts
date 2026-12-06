import { ArtifactError } from '../../live/error.ts';
import {
	checkName,
	checkValue,
	itemChars,
	itemId,
	PAGE_LIMITS,
	type ItemRecord,
	type Json
} from './model.ts';

/*
 * The host's side of the conversation with a page's frame. The frame runs untrusted script and
 * can reach nothing but `postMessage` (frame.ts), so this conversation is the page's whole
 * world: it asks for its items and asks to change them, and the host tells it what changed.
 *
 * Every message, either way, carries `bridge: 'tiles-page'`.
 *
 *   frame → host   { bridge, hello: true }                       the frame is listening
 *                  { bridge, id, op: 'set', collection, key, value }
 *                  { bridge, id, op: 'remove', collection, key }
 *                  { bridge, there: true }                       the answer to `there`
 *   host → frame   { bridge, re: id, ok: true, result }          the answer to a request
 *                  { bridge, re: id, ok: false, code, detail }
 *                  { bridge, event: 'init', me, items }          after a hello: who looks, and every item
 *                  { bridge, event: 'change', collection, key, value }   value null: the item is gone
 *                  { bridge, event: 'theme', dark, tokens }      the app's appearance changed
 *                  { bridge, event: 'there' }                    is the page still in its frame?
 *
 * A page asks only to change things: it reads from its own copy, which `init` fills and
 * `change` keeps current (client.ts), so the host does no work for a read.
 *
 * Whatever arrives from the frame is untrusted. The view counts every message against a gate
 * before it looks at it (`Gate`), `readRequest` then checks its shape, its names and its sizes
 * before anything is used, and a second gate limits how fast a page writes. Nothing
 * here touches the screen: the view hands in what arrived and the items as they are, and gets
 * back what to answer and what to change. Changes then go the way every change goes (the live
 * sync), with the data layer's own limits.
 */

/** The marker every message of this conversation carries. */
export const BRIDGE = 'tiles-page';

/** What a page can ask of the host: to keep an item, or to take one away. */
export type Request =
	| { id: number; op: 'set'; collection: string; key: string; value: Json }
	| { id: number; op: 'remove'; collection: string; key: string };

/** The host's answer to one request. */
export type Reply =
	| { bridge: typeof BRIDGE; re: number; ok: true; result: Json }
	| { bridge: typeof BRIDGE; re: number; ok: false; code: string; detail: string };

/** What the host tells the frame unasked. */
export type Push =
	| {
			bridge: typeof BRIDGE;
			event: 'init';
			me: { name: string; hue: string };
			items: { collection: string; key: string; value: Json }[];
	  }
	| { bridge: typeof BRIDGE; event: 'change'; collection: string; key: string; value: Json | null }
	| { bridge: typeof BRIDGE; event: 'theme'; dark: boolean; tokens: Record<string, string> }
	| { bridge: typeof BRIDGE; event: 'there' };

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

const isId = (v: unknown): v is number =>
	typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/**
 * The id a message asks to be answered under, if it is one of ours and names a usable one;
 * null otherwise. With it the host can tell the page why a request was refused.
 */
export function requestId(message: unknown): number | null {
	return isObject(message) && message.bridge === BRIDGE && isId(message.id) ? message.id : null;
}

/**
 * A message from the frame, checked. Null for one that is not a request of ours (no `bridge`
 * marker, or the frame's hello), so other messages are ignored quietly. Throws
 * `argument_invalid` for one of ours that is no request, `item_invalid` for bad names or a bad
 * value. What a request carries beyond its own fields is dropped. Setting an item to null takes
 * it away, so that request is read as `remove`.
 */
export function readRequest(message: unknown): Request | null {
	if (!isObject(message) || message.bridge !== BRIDGE) return null;
	if (message.hello === true || message.there === true) return null;
	if (!isId(message.id)) {
		throw new ArtifactError('argument_invalid', 'A request needs an `id`: a whole number from 0.');
	}
	const id = message.id;
	const op = message.op;
	if (op !== 'set' && op !== 'remove') {
		throw new ArtifactError('argument_invalid', '`op` must be "set" or "remove".');
	}
	const collection = checkName(message.collection, 'collection');
	const key = checkName(message.key, 'key');
	if (op === 'remove') return { id, op, collection, key };
	const value = checkValue(message.value);
	return value === null
		? { id, op: 'remove', collection, key }
		: { id, op, collection, key, value };
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * What a request changes, given the item now filed under its collection and key (`found`) and
 * what the page holds in all (`held`: how many items, and their characters, model.ts
 * `itemChars`). A `set` that changes nothing puts nothing; a `remove` of an item that is not
 * there removes nothing. Throws `artifact_too_large` for a new item on a full page, or for a
 * value that would take the page past what it may hold in all.
 */
export function answer(
	found: ItemRecord | undefined,
	request: Request,
	held: { items: number; chars: number }
): { put?: ItemRecord; remove?: string } {
	const id = itemId(request.collection, request.key);
	if (request.op === 'remove') return found ? { remove: id } : {};
	if (!found && held.items >= PAGE_LIMITS.items) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page keeps at most ${PAGE_LIMITS.items} items. Remove some first.`
		);
	}
	if (found && JSON.stringify(found.value) === JSON.stringify(request.value)) return {};
	const item: ItemRecord = {
		id,
		type: 'item',
		collection: request.collection,
		key: request.key,
		value: request.value
	};
	if (held.chars - (found ? itemChars(found) : 0) + itemChars(item) > PAGE_LIMITS.chars) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page keeps at most ${PAGE_LIMITS.chars} characters of data in all. Remove some first.`
		);
	}
	return { put: item };
}

/**
 * How fast a page may do something: `burst` at once, then `perSecond`. The view keeps two: one
 * that every message of the frame passes before it is looked at, and one for writes, so a page
 * that loops on `set` is slowed here, long before the data layer would have to refuse it.
 */
export class Gate {
	#perSecond: number;
	#burst: number;
	#now: () => number;
	#tokens: number;
	#at: number;

	constructor(perSecond = 20, burst = 40, now: () => number = Date.now) {
		this.#perSecond = perSecond;
		this.#burst = burst;
		this.#now = now;
		this.#tokens = burst;
		this.#at = now();
	}

	/** True when one more may go now; it is then counted. */
	allow(): boolean {
		const now = this.#now();
		const passed = Math.max(0, now - this.#at) / 1000;
		this.#at = now;
		this.#tokens = Math.min(this.#burst, this.#tokens + passed * this.#perSecond);
		if (this.#tokens < 1) return false;
		this.#tokens -= 1;
		return true;
	}
}

/** The host's answers, as messages. */
export const reply = {
	ok: (re: number, result: Json): Reply => ({ bridge: BRIDGE, re, ok: true, result }),
	fail: (re: number, code: string, detail: string): Reply => ({
		bridge: BRIDGE,
		re,
		ok: false,
		code,
		detail
	})
};

/** What the frame is told when an item changed (`removed`: it is gone). */
export function changeOf(record: ItemRecord, removed: boolean): Push {
	return {
		bridge: BRIDGE,
		event: 'change',
		collection: record.collection,
		key: record.key,
		value: removed ? null : record.value
	};
}

/** What the frame is told after its hello: who is looking, and every item. */
export function initOf(me: { name: string; hue: string }, items: Iterable<ItemRecord>): Push {
	return {
		bridge: BRIDGE,
		event: 'init',
		me: { name: me.name, hue: me.hue },
		items: [...items]
			.sort((a, b) => compare(a.collection, b.collection) || compare(a.key, b.key))
			.map(({ collection, key, value }) => ({ collection, key, value }))
	};
}

/** What the frame is told when the app's appearance changes: light or dark, and the colours. */
export function themeOf(dark: boolean, tokens: Record<string, string>): Push {
	return { bridge: BRIDGE, event: 'theme', dark, tokens };
}
