import assert from 'node:assert/strict';
import { test } from 'node:test';
import { relocate } from '../src/lib/kinds/document/anchors.ts';
import type { Block } from '../src/lib/kinds/document/blocks.ts';
import { diffBlocks } from '../src/lib/kinds/document/diff.ts';
import { markdownToBlocks } from '../src/lib/kinds/document/markdown.ts';
import { blocksToProse, proseToBlocks } from '../src/lib/kinds/document/prose.ts';
import {
	checkRecord,
	ordersBetween,
	placedBlocks,
	recordOf,
	startRecords,
	type PlacedBlock
} from '../src/lib/kinds/document/records.ts';
import { blockMarkdown, blocksToMarkdown } from '../src/lib/kinds/document/serialize.ts';
import { textOffset, textPos } from '../src/lib/kinds/document/text-offsets.ts';
import { Schema } from '@tiptap/pm/model';

/*
 * A document as paragraph records: Markdown both ways, the diff that keeps ids, and notes that
 * find their passage again after the text around them changed.
 */

const noIds = (blocks: Block[]) => blocks.map(({ id: _id, ...rest }) => rest);

/** Markdown → blocks → Markdown → blocks gives the same blocks. */
function roundTrips(md: string) {
	const blocks = markdownToBlocks(md);
	const written = blocksToMarkdown(blocks);
	assert.deepEqual(noIds(markdownToBlocks(written)), noIds(blocks), `wrote:\n${written}`);
	return written;
}

test('Markdown round trip: every kind of block', () => {
	roundTrips('# Launch plan\n\nWe ship on **Friday**, not *Thursday*.\n\n## Steps\n');
	roundTrips('> A quote with a [link](https://example.com/a) and `code`.\n');
	roundTrips('- one\n- two\n  - two a\n    1. deep\n    2. deeper\n- three\n');
	roundTrips('1. first\n2. second\n   - inside\n3. third\n');
	roundTrips('```ts\nconst a = `x`;\n```\n\n---\n\nAfter the rule.\n');
	roundTrips('| Item | Price |\n| --- | --- |\n| Pie | **4.50** |\n| Tart | 3 |\n');
	roundTrips('Line one\\\nline two\n');
	roundTrips('- [ ] open task\n- [x] done task\n');
	roundTrips('~~gone~~ and ***both*** and **bold *then both***\n');
});

test('Markdown round trip: text that looks like syntax stays text', () => {
	const tricky: Block[] = [
		{ id: 'a', type: 'paragraph', runs: [{ text: '# not a heading' }], text: '# not a heading' },
		{ id: 'b', type: 'paragraph', runs: [{ text: '1. not a list' }], text: '1. not a list' },
		{ id: 'c', type: 'paragraph', runs: [{ text: '- not a list' }], text: '- not a list' },
		{ id: 'd', type: 'paragraph', runs: [{ text: '> not a quote' }], text: '> not a quote' },
		{
			id: 'e',
			type: 'paragraph',
			runs: [{ text: 'a*b*c, [x], <tag>, `tick`, ~tilde~, \\back, _edge_ and snake_case' }],
			text: 'a*b*c, [x], <tag>, `tick`, ~tilde~, \\back, _edge_ and snake_case'
		},
		{ id: 'f', type: 'paragraph', runs: [{ text: '---' }], text: '---' }
	];
	const md = blocksToMarkdown(tricky);
	assert.deepEqual(noIds(markdownToBlocks(md)), noIds(tricky), md);
	// Readable: an underscore inside a word is not escaped.
	assert.match(md, /snake_case/);
});

/**
 * What a reader sees: every visible character with its formatting. Markdown cannot put a space
 * at the inner edge of a mark, so a space may move out of one; that changes nothing visible.
 */
function visible(blocks: Block[]) {
	return blocks.map((b) => ({
		type: b.type,
		text: b.text,
		chars: b.runs.flatMap((r) =>
			[...r.text]
				.filter((ch) => ch.trim())
				.map((ch) => `${ch}|${[...(r.marks ?? [])].sort().join(',')}|${r.href ?? ''}`)
		)
	}));
}

test('Markdown round trip: marks across runs, spaces at their edges, links with spaces', () => {
	const runs = [
		{ text: 'plain ' },
		{ text: 'bold', marks: ['strong'] },
		{ text: ' both ', marks: ['strong', 'em'] },
		{ text: 'italic', marks: ['em'] },
		{ text: ' and ' },
		{ text: 'a link', href: 'https://example.com/a b' },
		{ text: ' and ' },
		{ text: 'code `x`', marks: ['code'] }
	];
	const block: Block = { id: 'p', type: 'paragraph', runs, text: runs.map((r) => r.text).join('') };
	const md = blocksToMarkdown([block]);
	assert.deepEqual(visible(markdownToBlocks(md)), visible([block]), md);
	// And what it reads back is stable: a second round changes nothing at all.
	roundTrips(md);
});

test('one block on its own, as an agent reads it', () => {
	const [h, item] = markdownToBlocks('### Risks\n\n  - nested item\n');
	assert.equal(blockMarkdown(h), '### Risks');
	assert.equal(blockMarkdown(item), '- nested item');
});

test('records: a valid one is kept, its text worked out from the runs; others are refused', () => {
	const block = markdownToBlocks('Hello **you**')[0];
	const record = recordOf(block, 'a0');
	assert.deepEqual(checkRecord(JSON.parse(JSON.stringify(record))), record);
	assert.equal(
		checkRecord({ ...record, block: { ...record.block, text: 'lies' } }).block.text,
		'Hello you'
	);
	for (const bad of [
		null,
		{ ...record, type: 'cell' },
		{ ...record, id: '' },
		{ ...record, order: 'not a key!' },
		{ ...record, block: { ...record.block, type: 'video' } },
		{ ...record, block: { ...record.block, runs: [{ text: 'x', marks: ['blink'] }] } },
		{ ...record, block: { ...record.block, level: 12 } }
	]) {
		assert.throws(() => checkRecord(bad), { code: 'record_invalid' });
	}
});

/** A document's current blocks, placed in order, from Markdown. */
function placed(md: string): PlacedBlock[] {
	const blocks = markdownToBlocks(md);
	const orders = ordersBetween(undefined, undefined, blocks.length);
	return placedBlocks(blocks.map((b, i) => recordOf({ ...b, id: `old${i}` }, orders[i])));
}

let fresh = 0;
const makeId = () => `new${++fresh}`;

test('diff: the same text writes nothing', () => {
	const current = placed('# Plan\n\nOne.\n\nTwo.\n');
	const diff = diffBlocks(current, markdownToBlocks('# Plan\n\nOne.\n\nTwo.\n'), makeId);
	assert.deepEqual(diff, { put: [], remove: [], ids: ['old0', 'old1', 'old2'] });
});

test('diff: a reworded paragraph keeps its id and place; the others are not written', () => {
	const current = placed('# Plan\n\nOne.\n\nTwo.\n\nThree.\n');
	const diff = diffBlocks(
		current,
		markdownToBlocks('# Plan\n\nOne.\n\nTwo, reworded.\n\nThree.\n'),
		makeId
	);
	assert.deepEqual(diff.remove, []);
	assert.equal(diff.put.length, 1);
	assert.equal(diff.put[0].id, 'old2');
	assert.equal(diff.put[0].order, current[2].order);
	assert.equal(diff.put[0].block.text, 'Two, reworded.');
});

test('diff: new blocks go between their neighbours, gone ones are removed', () => {
	const current = placed('A.\n\nB.\n\nC.\n');
	const diff = diffBlocks(
		current,
		markdownToBlocks('A.\n\nNew one.\n\nNew two.\n\nC.\n\nEnd.\n'),
		makeId
	);
	// B. was replaced in place by "New one."; "New two." and "End." are new.
	assert.deepEqual(diff.remove, []);
	const byId = new Map(diff.put.map((r) => [r.id, r]));
	assert.equal(byId.get('old1')?.block.text, 'New one.');
	const after = placedBlocks([
		...current.filter((b) => !byId.has(b.id)).map((b) => recordOf(b, b.order)),
		...diff.put
	]).map((b) => b.text);
	assert.deepEqual(after, ['A.', 'New one.', 'New two.', 'C.', 'End.']);

	const shorter = diffBlocks(current, markdownToBlocks('A.\n\nC.\n'), makeId);
	assert.deepEqual(shorter, { put: [], remove: ['old1'], ids: ['old0', 'old2'] });
});

test('diff: ties between keys (two writers at once) are renumbered, still in order', () => {
	const blocks = markdownToBlocks('A.\n\nB.\n\nC.\n');
	const current = placedBlocks(blocks.map((b, i) => recordOf({ ...b, id: `old${i}` }, 'V')));
	const diff = diffBlocks(current, markdownToBlocks('A.\n\nB, changed.\n\nC.\n'), makeId);
	const result = placedBlocks(diff.put).map((b) => [b.id, b.text]);
	assert.deepEqual(result, [
		['old0', 'A.'],
		['old1', 'B, changed.'],
		['old2', 'C.']
	]);
});

test('notes find their passage again', () => {
	const anchor = { start: 4, end: 9, exact: 'Hello', prefix: 'Hey ', suffix: ' there' };
	// unchanged
	assert.deepEqual(relocate(anchor, { text: 'Hey Hello there' }), { start: 4, end: 9 });
	// words added before it
	assert.deepEqual(relocate(anchor, { text: 'Oh. Hey Hello there' }), { start: 8, end: 13 });
	// the same words twice: the context decides
	assert.deepEqual(relocate(anchor, { text: 'Hello! Hey Hello there' }), { start: 11, end: 16 });
	// gone, or the block is gone
	assert.equal(relocate(anchor, { text: 'Goodbye there' }), null);
	assert.equal(relocate(anchor, undefined), null);
	// a caret note between two words follows them
	const caret = { start: 3, end: 3, exact: '', prefix: 'One', suffix: ' two' };
	assert.deepEqual(relocate(caret, { text: 'Zero. One two' }), { start: 9, end: 9 });
});

test('blocks → the editor’s content → blocks: the same blocks, ids included', () => {
	const md = [
		'# Plan',
		'',
		'We ship on **Friday**, see [the notes](https://example.com/n).',
		'Second line\\',
		'after a break.',
		'',
		'> Quote one',
		'>',
		'> Quote two',
		'',
		'- one',
		'- two',
		'  - two a',
		'    1. deep',
		'    2. deeper',
		'- three',
		'',
		'1. first',
		'2. second',
		'',
		'- [ ] open task',
		'- [x] done task',
		'',
		'```ts',
		'const a = 1;',
		'```',
		'',
		'---',
		'',
		'| Item | Price |',
		'| --- | --- |',
		'| Pie | **4.50** |',
		''
	].join('\n');
	const blocks = markdownToBlocks(md).map((b, i) => ({ ...b, id: `id${i}` }));
	const doc = blocksToProse(blocks);
	assert.deepEqual(proseToBlocks(doc), blocks);
	// It nests as the editor does: a list inside the item it belongs to.
	const lists = doc.content!.filter((n) => n.type === 'bulletList');
	assert.equal(lists[0].content![1].content![1].type, 'bulletList');
	// A to-do is a task item without the box in its text.
	const tasks = doc.content!.find((n) => n.type === 'taskList')!;
	assert.deepEqual(
		tasks.content!.map((i) => [i.attrs?.checked, i.content![0].content![0].text]),
		[
			[false, 'open task'],
			[true, 'done task']
		]
	);
	// An empty document is one empty paragraph to type into.
	assert.deepEqual(blocksToProse([]), { type: 'doc', content: [{ type: 'paragraph' }] });
});

test('a place in a block’s plain text and in the editor agree, a line break counting one', () => {
	const schema = new Schema({
		nodes: {
			doc: { content: 'block+' },
			paragraph: { group: 'block', content: 'inline*' },
			text: { group: 'inline' },
			hardBreak: { group: 'inline', inline: true }
		},
		marks: { strong: {} }
	});
	// „ab“, bold „cd“, a line break, „ef“: the block's text is "abcd\nef".
	const block = schema.node('paragraph', null, [
		schema.text('ab'),
		schema.text('cd', [schema.marks.strong.create()]),
		schema.node('hardBreak'),
		schema.text('ef')
	]);
	const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('x')]), block]);
	const start = 3;
	assert.equal(doc.nodeAt(start), block);
	const text = 'abcd\nef';
	for (let offset = 0; offset <= text.length; offset++) {
		const pos = textPos(block, start, offset);
		assert.equal(
			doc.textBetween(start + 1, pos, '', '\n'),
			text.slice(0, offset),
			`offset ${offset}`
		);
		assert.equal(textOffset(block, start, pos), offset, `back from ${pos}`);
	}
});

test('a picture is a block of its own, with its caption as its text', () => {
	const ref = 'picture:k1-1200x800';
	const read = (md: string) =>
		markdownToBlocks(md).map(({ type, text, picture }) =>
			picture ? `${type}(${text})=${picture}` : `${type}(${text})`
		);
	assert.deepEqual(read(`![The counter](${ref})`), [`picture(The counter)=${ref}`]);
	// Between words, in a list, under a heading: the words keep their block, the picture has its own.
	assert.deepEqual(read(`Before ![a](${ref}) after`), [
		'paragraph(Before)',
		`picture(a)=${ref}`,
		'paragraph(after)'
	]);
	assert.deepEqual(read(`- point ![a](${ref})\n- next`), [
		'list-item(point)',
		`picture(a)=${ref}`,
		'list-item(next)'
	]);
	assert.deepEqual(read(`## Head ![](${ref})`), ['heading(Head)', `picture()=${ref}`]);
	// One with an address elsewhere is still a link, and nothing is loaded from there.
	assert.deepEqual(markdownToBlocks('![x](https://example.com/a.png)')[0], {
		id: 'b1',
		type: 'paragraph',
		runs: [{ text: 'x', href: 'https://example.com/a.png' }],
		text: 'x'
	});
	// Written and read again, whatever the caption holds.
	for (const caption of ['', 'Plain', 'a [b] *c* _d_ `e` \\ <f> ![g](h) | ~i~']) {
		const block = {
			id: 'b1',
			type: 'picture' as const,
			picture: ref,
			text: caption,
			runs: caption ? [{ text: caption }] : []
		};
		assert.deepEqual(markdownToBlocks(blocksToMarkdown([block])), [block], caption);
		assert.deepEqual(proseToBlocks(blocksToProse([block])), [block], caption);
		assert.deepEqual(checkRecord(recordOf(block, 'a0')).block.picture, ref);
	}
	assert.throws(() =>
		checkRecord({
			id: 'b',
			type: 'block',
			order: 'a0',
			block: { type: 'picture', runs: [], picture: 'https://x/y.png' }
		})
	);
	assert.throws(() =>
		checkRecord({
			id: 'b',
			type: 'block',
			order: 'a0',
			block: { type: 'paragraph', runs: [], picture: ref }
		})
	);
	// Another picture in its place is a change of that block.
	const [was] = startRecords([{ id: 'x', type: 'picture', picture: ref, runs: [], text: '' }]);
	const diff = diffBlocks(placedBlocks([was]), [
		{ id: 'y', type: 'picture', picture: 'picture:k2-5x5', runs: [], text: '' }
	]);
	assert.deepEqual([diff.put.length, diff.put[0].id, diff.remove.length], [1, was.id, 0]);
});
