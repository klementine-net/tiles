import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ServerMirror } from '../src/lib/live/mirror.ts';

/* The screen's copy of the server's records: read whole once, then changes only. */

const rec = (id: string, rev: number, json = `{"id":"${id}"}`) => ({ id, json, rev });

test('a screen takes what changed, and only newer versions of a record', () => {
	const mirror = new ServerMirror();
	mirror.reset({ rev: 3, records: [rec('a', 1), rec('b', 3)] });
	assert.equal(mirror.rev, 3);

	assert.equal(
		mirror.apply({
			reset: false,
			rev: 5,
			changed: [rec('b', 5, 'new'), rec('c', 4)],
			removed: ['a']
		}),
		true
	);
	assert.deepEqual(
		mirror.state().records.sort((x, y) => x.id.localeCompare(y.id)),
		[rec('b', 5, 'new'), rec('c', 4)]
	);
	assert.equal(mirror.rev, 5);

	// An answer that arrives late (an older version of b) changes nothing.
	assert.equal(
		mirror.apply({ reset: false, rev: 4, changed: [rec('b', 4, 'old')], removed: [] }),
		false
	);
	assert.equal(mirror.state().records.find((r) => r.id === 'b')?.json, 'new');
	assert.equal(mirror.rev, 5);

	// Nothing new: nothing to tell the sync.
	assert.equal(mirror.apply({ reset: false, rev: 5, changed: [], removed: [] }), false);

	// Read whole again: what was known is replaced.
	mirror.reset({ rev: 9, records: [rec('z', 9)] });
	assert.deepEqual(mirror.state(), { rev: 9, records: [rec('z', 9)] });
});
