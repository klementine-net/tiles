import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { arrived, arriveWith } from '../src/lib/arrival.ts';

// The session's storage, as a page has it.
const store = new Map<string, string>();
beforeEach(() => store.clear());
Object.assign(globalThis, {
	sessionStorage: {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => void store.set(key, value),
		removeItem: (key: string) => void store.delete(key)
	}
});

test('a tile opened to export does it once, and only that tile', () => {
	arriveWith('one', { export: 'csv' });
	// Another tile opening first leaves it waiting.
	assert.equal(arrived('two'), null);
	assert.deepEqual(arrived('one'), { panel: undefined, export: 'csv' });
	assert.equal(arrived('one'), null);
});

test('what a tile was opened to do goes stale: a tile that opens much later does nothing', () => {
	arriveWith('one', { panel: 'history' });
	assert.equal(arrived('one', Date.now() + 60_000), null);
	// And it is gone, not waiting for the next time.
	assert.equal(arrived('one'), null);
});

test('only a view the panel has is shown; anything else that was written is left', () => {
	store.set('tiles.arrival', JSON.stringify({ id: 'one', at: Date.now(), panel: 'evil' }));
	assert.deepEqual(arrived('one'), { panel: undefined, export: undefined });
	store.set('tiles.arrival', '{not json');
	assert.equal(arrived('one'), null);
	assert.equal(store.size, 0);
});
