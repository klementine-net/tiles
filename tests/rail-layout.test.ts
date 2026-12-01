import { test } from 'node:test';
import assert from 'node:assert/strict';
import { railLayout } from '../src/lib/kinds/document/rail-layout.ts';

const tops = (items: { key: string; top: number }[]) => items.map((l) => [l.key, l.top]);

test('threads far apart sit at their passages', () => {
	const out = railLayout(
		[
			{ key: 'a', anchorTop: 10 },
			{ key: 'b', anchorTop: 400 }
		],
		{ a: 80, b: 80 },
		null
	);
	assert.deepEqual(tops(out), [
		['a', 10],
		['b', 400]
	]);
});

test('overlapping threads stack downward from the first, gap apart', () => {
	const out = railLayout(
		[
			{ key: 'a', anchorTop: 10 },
			{ key: 'b', anchorTop: 20 }
		],
		{ a: 100, b: 50 },
		null,
		12
	);
	assert.deepEqual(tops(out), [
		['a', 10],
		['b', 122]
	]);
});

test('the selected thread is pinned to its passage and the one above yields upward', () => {
	const out = railLayout(
		[
			{ key: 'a', anchorTop: 100 },
			{ key: 'b', anchorTop: 120 }
		],
		{ a: 60, b: 50 },
		'b',
		12
	);
	assert.deepEqual(tops(out), [
		['a', 48],
		['b', 120]
	]);
});

test('a stack pushed above the rail moves down as a whole', () => {
	const out = railLayout(
		[
			{ key: 'a', anchorTop: 0 },
			{ key: 'b', anchorTop: 10 }
		],
		{ a: 60, b: 50 },
		'b',
		12
	);
	assert.equal(out[0].top, 0);
	assert.equal(out[1].top, 72);
});

test('order follows the passages, not the input', () => {
	const out = railLayout(
		[
			{ key: 'late', anchorTop: 300 },
			{ key: 'early', anchorTop: 5 }
		],
		{},
		null
	);
	assert.deepEqual(
		out.map((l) => l.key),
		['early', 'late']
	);
});
