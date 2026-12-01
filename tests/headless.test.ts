import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
	aside,
	dragged,
	moved,
	nudge,
	pressed,
	shifted,
	SLOP,
	type Box,
	type TabList
} from '../src/lib/headless/tabs/index.ts';

/*
 * Tabs without a screen (src/lib/headless/tabs): a tab moved by a key, and a tab dragged to
 * another place, worked out from numbers alone. Four tabs of 100 with 2 between them:
 * a 0–100, b 102–202, c 204–304, d 306–406.
 */

const row = (...ids: string[]): TabList => ({ tabs: ids.map((id) => ({ id })), active: ids[0] });
const order = (state: TabList) => state.tabs.map((t) => t.id).join(' ');
const boxes: Box[] = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, start: i * 102, size: 100 }));
/** Drags `id` from its middle by `by`, and says where it lands in the row a b c d. */
function drop(id: string, by: number) {
	const own = boxes.find((box) => box.id === id)!;
	const from = own.start + 50;
	const drag = dragged(pressed(id, from, boxes), from + by);
	return { drag, lands: order(moved(row('a', 'b', 'c', 'd'), id, drag.index)) };
}

test('a key moves a tab one place, and at an end of the row it stays', () => {
	const state = row('a', 'b', 'c');
	assert.equal(order(shifted(state, 'a', 1)), 'b a c');
	assert.equal(order(shifted(state, 'c', -1)), 'a c b');
	assert.equal(order(shifted(state, 'b', 1)), 'a c b');
	assert.equal(shifted(state, 'a', -1), state);
	assert.equal(shifted(state, 'c', 1), state);
	assert.equal(shifted(state, 'gone', 1), state);
	// Which tab is in front does not change with its place.
	assert.equal(shifted(state, 'a', 1).active, 'a');
});

test('a press that barely moves is no drag', () => {
	let drag = pressed('b', 150, boxes);
	assert.equal(drag.moving, false);
	assert.equal(drag.gap, 2);
	drag = dragged(drag, 150 + SLOP);
	assert.equal(drag.moving, false);
	assert.deepEqual(aside(drag), {});
	drag = dragged(drag, 150 + SLOP + 1);
	assert.equal(drag.moving, true);
	// Once it is a drag it stays one, also back on the spot it began at.
	assert.equal(dragged(drag, 150).moving, true);
	assert.equal(dragged(drag, 150).offset, 0);
});

test('a tab keeps its place until it covers more than half of its neighbour', () => {
	assert.equal(drop('b', 40).lands, 'a b c d');
	assert.deepEqual(aside(drop('b', 40).drag), {});
	// b's end (202 + 53) has passed c's middle (254): c steps back by b's length and the gap.
	assert.equal(drop('b', 53).lands, 'a c b d');
	assert.deepEqual(aside(drop('b', 53).drag), { c: -102 });
	// b's start (102 − 53) has passed a's middle (50): a steps on.
	assert.equal(drop('b', -53).lands, 'b a c d');
	assert.deepEqual(aside(drop('b', -53).drag), { a: 102 });
});

test('a tab is dragged one place on, one place back, to the first place and to the last', () => {
	assert.equal(drop('b', 102).lands, 'a c b d');
	assert.equal(drop('c', -102).lands, 'a c b d');
	assert.equal(drop('d', -306).lands, 'd a b c');
	assert.deepEqual(aside(drop('d', -306).drag), { a: 102, b: 102, c: 102 });
	assert.equal(drop('a', 306).lands, 'b c d a');
	assert.deepEqual(aside(drop('a', 306).drag), { b: -102, c: -102, d: -102 });
	// Dragged out and back to where it was: nothing changes.
	const back = dragged(drop('a', 306).drag, 50);
	assert.equal(back.index, 0);
	assert.equal(order(moved(row('a', 'b', 'c', 'd'), 'a', back.index)), 'a b c d');
});

test('the dragged tab never leaves the row', () => {
	assert.equal(drop('b', 5000).drag.offset, 204);
	assert.equal(drop('b', 5000).lands, 'a c d b');
	assert.equal(drop('b', -5000).drag.offset, -102);
	assert.equal(drop('b', -5000).lands, 'b a c d');
});

test('a row of one tab, and a tab that is not in the row', () => {
	const alone = [{ id: 'a', start: 0, size: 100 }];
	const drag = dragged(pressed('a', 50, alone), 400);
	assert.equal(drag.offset, 0);
	assert.equal(drag.index, 0);
	const stray = pressed('gone', 50, boxes);
	assert.equal(dragged(stray, 400), stray);
});

test('near an end of a scrolling row the row is nudged along, faster the nearer the end', () => {
	assert.equal(nudge(500, 0, 1000), 0);
	assert.equal(nudge(36, 0, 1000), 0);
	assert.ok(nudge(30, 0, 1000) < 0);
	assert.ok(nudge(2, 0, 1000) < nudge(30, 0, 1000));
	assert.equal(nudge(-50, 0, 1000), -14);
	assert.ok(nudge(990, 0, 1000) > 0);
	assert.equal(nudge(1200, 0, 1000), 14);
});

test('nothing in the headless folder reaches outside it', () => {
	const dir = new URL('../src/lib/headless/', import.meta.url);
	const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) =>
		/\.(ts|js|svelte)$/.test(f)
	);
	assert.ok(files.length >= 3);
	for (const file of files) {
		const source = readFileSync(new URL(file, dir), 'utf8');
		const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
		// Only its own neighbours: no app code, no framework, no package.
		for (const from of imports) assert.match(from, /^\.\/[\w.-]+\.ts$/, `${file} imports ${from}`);
	}
});
