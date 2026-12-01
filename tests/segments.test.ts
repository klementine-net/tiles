import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segment } from '../src/lib/kinds/document/segments.ts';
import { threadsOf } from '../src/lib/kinds/document/threads.ts';
import type { Block } from '../src/lib/kinds/document/blocks.ts';

const block: Block = {
	id: 'b1',
	type: 'paragraph',
	runs: [{ text: 'We ship a ' }, { text: 'cloud-first', marks: ['strong'] }, { text: ' room.' }],
	text: 'We ship a cloud-first room.'
};

test('without notes the runs come back as they are', () => {
	const out = segment(block, []);
	assert.deepEqual(
		out.map((p) => p.text),
		['We ship a ', 'cloud-first', ' room.']
	);
	assert.ok(out.every((p) => p.hl.length === 0));
});

test('a note cuts the runs at its edges and marks only its passage', () => {
	const out = segment(block, [{ id: 'n1', start: 3, end: 15, createdAt: 1 }]);
	assert.deepEqual(
		out.map((p) => [p.text, p.hl]),
		[
			['We ', []],
			['ship a ', ['n1']],
			['cloud', ['n1']],
			['-first', []],
			[' room.', []]
		]
	);
	assert.deepEqual(out[2].marks, ['strong']);
});

test('a caret note marks nothing', () => {
	const out = segment(block, [{ id: 'c', start: 5, end: 5, createdAt: 1 }]);
	assert.ok(out.every((p) => p.hl.length === 0));
	assert.equal(out.map((p) => p.text).join(''), block.text);
});

test('threads gather replies under their root, oldest first', () => {
	const threads = threadsOf([
		{ id: 'r2', parentId: 'a', createdAt: 3 },
		{ id: 'a', createdAt: 1 },
		{ id: 'r1', parentId: 'a', createdAt: 2 },
		{ id: 'orphan', parentId: 'gone', createdAt: 4 }
	]);
	assert.equal(threads.length, 1);
	assert.deepEqual(
		threads[0].replies.map((r) => r.id),
		['r1', 'r2']
	);
});
