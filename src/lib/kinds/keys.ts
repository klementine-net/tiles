import { generateNKeysBetween } from 'fractional-indexing';

/*
 * What several kinds need to keep records of their own in an order: a random key for a new
 * record's id, and a place between two others (a fractional index, so putting one between two
 * changes only that one, and two people adding at once never renumber each other).
 *
 * The one exception: records that share a key (two people added at one place at the same
 * moment) take new keys when a record goes between them (`makeRoom`). They are written whole,
 * as this screen has them, so a change someone else made to one of them in that same moment
 * can be written over. That is the last-write-wins of every record here, in a rarer place.
 */

/** A random key for a new record's id: records made at the same moment on two screens never clash. */
export function newKey(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(12));
	return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/** What an order key looks like. */
export const ORDER_KEY = /^[0-9A-Za-z]{1,400}$/;

/** `count` ascending keys strictly between two others. */
export const ordersBetween = (
	below: string | undefined,
	above: string | undefined,
	count: number
): string[] => generateNKeysBetween(below ?? null, above ?? null, count);

/** Sorts by place, then by id, so equal keys order the same on every screen. */
export function byOrder(
	a: { order: string; id: string },
	b: { order: string; id: string }
): number {
	if (a.order !== b.order) return a.order < b.order ? -1 : 1;
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

type Ordered = { id: string; order: string };

/**
 * Room for `count` new records at `index` among `ordered` (records in their order): the keys of
 * the new ones and, where there was no room, the records of `ordered` that take a new key to
 * make it (to be written with the new ones).
 *
 * There is no room between records that share a key: two people added at one place at the same
 * moment, or one was put back beside another. They sort by id, and a record that goes between
 * them spreads that run out again. Never throws: with keys nobody could have made here (a
 * record written by hand) the whole list is keyed anew.
 */
export function makeRoom<R extends Ordered>(
	ordered: readonly R[],
	index: number,
	count = 1
): { orders: string[]; rekeyed: R[] } {
	const at = Math.max(0, Math.min(index, ordered.length));
	/** `keys` laid over the records `from`…`to` with the new ones in front of `at`. */
	const spread = (from: number, to: number, keys: string[]) => {
		const rekeyed: R[] = [];
		for (let i = from; i <= to; i++) {
			const order = keys[i - from + (i >= at ? count : 0)];
			if (ordered[i].order !== order) rekeyed.push({ ...ordered[i], order });
		}
		return { orders: keys.slice(at - from, at - from + count), rekeyed };
	};
	try {
		const below = ordered[at - 1];
		const above = ordered[at];
		if (!below || !above || below.order < above.order) {
			return { orders: ordersBetween(below?.order, above?.order, count), rekeyed: [] };
		}
		if (below.order > above.order) throw new Error('not in order');
		let from = at - 1;
		while (from > 0 && ordered[from - 1].order === below.order) from--;
		let to = at;
		while (to < ordered.length - 1 && ordered[to + 1].order === above.order) to++;
		const keys = ordersBetween(
			ordered[from - 1]?.order,
			ordered[to + 1]?.order,
			to - from + 1 + count
		);
		return spread(from, to, keys);
	} catch {
		const keys = ordersBetween(undefined, undefined, ordered.length + count);
		return spread(0, ordered.length - 1, keys);
	}
}

/**
 * The records to write so that the one with `id` stands at `index` among the others (the index
 * counts without it): it with its new key, and any that had to make room. Empty when it stands
 * there already, or is not in the list.
 */
export function moveTo<R extends Ordered>(ordered: readonly R[], id: string, index: number): R[] {
	const from = ordered.findIndex((record) => record.id === id);
	if (from < 0) return [];
	const rest = ordered.filter((record) => record.id !== id);
	const at = Math.max(0, Math.min(index, rest.length));
	if (at === from) return [];
	const { orders, rekeyed } = makeRoom(rest, at);
	return [...rekeyed, { ...ordered[from], order: orders[0] }];
}

/** The records to write so that the one with `id` stands one place earlier (-1) or later (+1). */
export function moveBy<R extends Ordered>(ordered: readonly R[], id: string, by: -1 | 1): R[] {
	const from = ordered.findIndex((record) => record.id === id);
	return from < 0 ? [] : moveTo(ordered, id, from + by);
}
