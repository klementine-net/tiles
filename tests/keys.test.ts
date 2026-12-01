import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byOrder, makeRoom, moveBy, moveTo, ordersBetween } from '../src/lib/kinds/keys.ts';

/*
 * Keeping records in an order with fractional keys: a new one between two others, one moved to
 * another place, and what happens when records share a key, which leaves no room between them.
 */

type Rec = { id: string; order: string };

const list = (...ids: string[]): Rec[] => {
	const orders = ordersBetween(undefined, undefined, ids.length);
	return ids.map((id, i) => ({ id, order: orders[i] }));
};
/** `records` with `writes` laid over them, as ids in order. */
const after = (records: Rec[], writes: Rec[]) => {
	const all = new Map(records.map((record) => [record.id, record]));
	for (const record of writes) all.set(record.id, record);
	return [...all.values()].sort(byOrder).map((record) => record.id);
};
/** `records` with new ones put in at `index`. */
const withNew = (records: Rec[], index: number, ...ids: string[]) => {
	const { orders, rekeyed } = makeRoom(records, index, ids.length);
	return after(records, [...rekeyed, ...ids.map((id, i) => ({ id, order: orders[i] }))]);
};

test('room between two records changes nobody else', () => {
	const records = list('a', 'b', 'c');
	for (const index of [0, 1, 2, 3]) {
		const { orders, rekeyed } = makeRoom(records, index);
		assert.equal(orders.length, 1);
		assert.deepEqual(rekeyed, []);
	}
	assert.deepEqual(withNew(records, 0, 'x'), ['x', 'a', 'b', 'c']);
	assert.deepEqual(withNew(records, 2, 'x', 'y'), ['a', 'b', 'x', 'y', 'c']);
	assert.deepEqual(withNew(records, 3, 'x'), ['a', 'b', 'c', 'x']);
	assert.deepEqual(withNew([], 0, 'x'), ['x']);
	// An index outside the list is its nearer end.
	assert.deepEqual(withNew(records, -4, 'x'), ['x', 'a', 'b', 'c']);
	assert.deepEqual(withNew(records, 99, 'x'), ['a', 'b', 'c', 'x']);
});

test('records that share a key make room, and only they take new keys', () => {
	const [a, , c] = list('a', 'b', 'c');
	// Two people added behind a at the same moment: p and q hold one key and sort by id.
	const [key] = ordersBetween(a.order, c.order, 1);
	const records = [a, { id: 'p', order: key }, { id: 'q', order: key }, c];
	const { orders, rekeyed } = makeRoom(records, 2);
	assert.deepEqual(rekeyed.map((record) => record.id).sort(), ['p', 'q']);
	assert.ok(a.order < orders[0] && orders[0] < c.order);
	assert.deepEqual(withNew(records, 2, 'x'), ['a', 'p', 'x', 'q', 'c']);
	// Beside the run, not inside it, there is room already.
	assert.deepEqual(makeRoom(records, 1).rekeyed, []);
	assert.deepEqual(makeRoom(records, 3).rekeyed, []);
	assert.deepEqual(withNew(records, 1, 'x'), ['a', 'x', 'p', 'q', 'c']);
	assert.deepEqual(withNew(records, 3, 'x'), ['a', 'p', 'q', 'x', 'c']);

	// A whole list on one key, and a longer run with several new ones in its middle.
	const same = ['k', 'l', 'm', 'n'].map((id) => ({ id, order: key }));
	assert.deepEqual(withNew(same, 1, 'x'), ['k', 'x', 'l', 'm', 'n']);
	assert.deepEqual(withNew(same, 3, 'x', 'y'), ['k', 'l', 'm', 'x', 'y', 'n']);
	assert.deepEqual(withNew(same, 0, 'x'), ['x', 'k', 'l', 'm', 'n']);
	assert.deepEqual(withNew(same, 4, 'x'), ['k', 'l', 'm', 'n', 'x']);
});

test('keys nobody could have made here get the whole list keyed anew, never an error', () => {
	// What the pattern of a key lets through, but the keys' arithmetic refuses.
	const odd = [
		{ id: 'a', order: '0' },
		{ id: 'b', order: 'a00' },
		{ id: 'c', order: 'zzz' }
	].sort(byOrder);
	const ids = odd.map((record) => record.id);
	for (const index of [0, 1, 2, 3]) {
		const want = [...ids.slice(0, index), 'x', ...ids.slice(index)];
		assert.deepEqual(withNew(odd, index, 'x'), want, `at ${index}`);
	}
	// A list handed over out of order is put in the order it was handed over.
	const [a, b] = list('a', 'b');
	assert.deepEqual(withNew([b, a], 1, 'x'), ['b', 'x', 'a']);
});

test('a record moves to another place, and stays where it stands already', () => {
	const records = list('a', 'b', 'c', 'd');
	const to = (id: string, index: number) => after(records, moveTo(records, id, index));
	assert.deepEqual(to('a', 2), ['b', 'c', 'a', 'd']);
	assert.deepEqual(to('d', 0), ['d', 'a', 'b', 'c']);
	assert.deepEqual(to('b', 3), ['a', 'c', 'd', 'b']);
	assert.deepEqual(moveTo(records, 'b', 1), []);
	assert.deepEqual(moveTo(records, 'nope', 1), []);
	// One write for a move with room.
	assert.equal(moveTo(records, 'a', 2).length, 1);

	const by = (id: string, step: -1 | 1) => after(records, moveBy(records, id, step));
	assert.deepEqual(by('c', -1), ['a', 'c', 'b', 'd']);
	assert.deepEqual(by('c', 1), ['a', 'b', 'd', 'c']);
	assert.deepEqual(moveBy(records, 'a', -1), []);
	assert.deepEqual(moveBy(records, 'd', 1), []);
	assert.deepEqual(moveBy(records, 'nope', 1), []);
});

test('a move among records that share a key works in every direction', () => {
	const key = ordersBetween(undefined, undefined, 1)[0];
	const same = ['k', 'l', 'm'].map((id) => ({ id, order: key }));
	const by = (id: string, step: -1 | 1) => after(same, moveBy(same, id, step));
	assert.deepEqual(by('m', -1), ['k', 'm', 'l']);
	assert.deepEqual(by('k', 1), ['l', 'k', 'm']);
	assert.deepEqual(by('l', -1), ['l', 'k', 'm']);
	assert.deepEqual(by('l', 1), ['k', 'm', 'l']);
	// Every place from every place, step by step, until the list has turned round.
	let records: Rec[] = same;
	const apply = (writes: Rec[]) => {
		const all = new Map(records.map((record) => [record.id, record]));
		for (const record of writes) all.set(record.id, record);
		records = [...all.values()].sort(byOrder);
	};
	apply(moveBy(records, 'k', 1));
	apply(moveBy(records, 'k', 1));
	apply(moveBy(records, 'l', 1));
	assert.deepEqual(
		records.map((record) => record.id),
		['m', 'l', 'k']
	);
	assert.equal(new Set(records.map((record) => record.order)).size, 3);
});
