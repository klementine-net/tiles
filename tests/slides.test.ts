import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS } from '../src/lib/errors.ts';
import {
	DECK_ENDING,
	parseDeckFile,
	toDeckFile,
	type SlideInput
} from '../src/lib/kinds/slides/deck.ts';
import {
	parseInline,
	parseSlide,
	plainText,
	slideLayout,
	slideTitle
} from '../src/lib/kinds/slides/markdown.ts';
import {
	checkData,
	checkRecord,
	inOrder,
	slideId,
	SLIDES_LIMITS,
	SLIDES_VERSION,
	type SlideRecord
} from '../src/lib/kinds/slides/model.ts';
import {
	applySlidesOps,
	checkSlides,
	readSlides,
	recordName,
	startRecords
} from '../src/lib/kinds/slides/ops.ts';
import { openSlidesFile } from '../src/lib/kinds/slides/open.ts';
import { slidesSync } from '../src/lib/kinds/slides/sync-rules.ts';
import { slidesText } from '../src/lib/kinds/slides/text.ts';
import { ArtifactError } from '../src/lib/live/error.ts';

/*
 * Slides: a deck written as Markdown, one record per slide. Checked as a person and an agent
 * meet it: what a slide's Markdown reads as, which layout it gets, that a deck file comes back
 * as the same deck, and that an agent's edit touches only the slides it names.
 */

const code = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		return e instanceof ArtifactError ? e.code : `not an ArtifactError: ${String(e)}`;
	}
	return 'no error';
};

const deck = (...texts: string[]) => startRecords(texts.map((text) => ({ text })));
const texts = (records: SlideRecord[]) => inOrder(records).map((slide) => slide.text);

/** The deck after an edit: what was there, with the edit's writes and removals applied. */
function after(current: SlideRecord[], ops: Parameters<typeof applySlidesOps>[1]) {
	const changes = applySlidesOps(current, ops);
	const next = new Map(current.map((slide) => [slide.id, slide]));
	for (const id of changes.remove) next.delete(id);
	for (const slide of changes.put) next.set(slide.id, slide);
	return { ...changes, deck: inOrder([...next.values()]) };
}

// ── A slide's Markdown ────────────────────────────────────────────────────────────────────

test('headings, paragraphs, quotes and code read as their blocks', () => {
	assert.deepEqual(parseSlide('# Revenue\n\nUp twelve percent,\nagain.\n\n## Why\n#### Deep'), [
		{ type: 'heading', level: 1, inline: [{ text: 'Revenue' }] },
		{ type: 'paragraph', inline: [{ text: 'Up twelve percent, again.' }] },
		{ type: 'heading', level: 2, inline: [{ text: 'Why' }] },
		{ type: 'heading', level: 3, inline: [{ text: 'Deep' }] }
	]);
	// A quote's lines are one quote; the line under it is who said it.
	assert.deepEqual(parseSlide('> Less,\n> but better.\nDieter Rams'), [
		{ type: 'quote', inline: [{ text: 'Less, but better.' }] },
		{ type: 'paragraph', inline: [{ text: 'Dieter Rams' }] }
	]);
	// Closing hashes go, a hash that belongs to the word stays, and „#tag“ is no heading.
	assert.deepEqual(parseSlide('# Plan #\n# C#\n#tag'), [
		{ type: 'heading', level: 1, inline: [{ text: 'Plan' }] },
		{ type: 'heading', level: 1, inline: [{ text: 'C#' }] },
		{ type: 'paragraph', inline: [{ text: '#tag' }] }
	]);
	assert.deepEqual(parseSlide(''), []);
	assert.deepEqual(parseSlide('#\n\n- \n>\n***'), []);
	assert.deepEqual(parseSlide('one\r\ntwo\r\n\r\nthree'), [
		{ type: 'paragraph', inline: [{ text: 'one two' }] },
		{ type: 'paragraph', inline: [{ text: 'three' }] }
	]);
});

test('code in a fence is kept as typed, whatever it holds', () => {
	assert.deepEqual(parseSlide('Before\n```js\n# not a heading\n---\n- **x**\n```\nAfter'), [
		{ type: 'paragraph', inline: [{ text: 'Before' }] },
		{ type: 'code', text: '# not a heading\n---\n- **x**' },
		{ type: 'paragraph', inline: [{ text: 'After' }] }
	]);
	// A fence nobody closed runs to the end; a longer fence holds a shorter one.
	assert.deepEqual(parseSlide('```\nopen\n# still code'), [
		{ type: 'code', text: 'open\n# still code' }
	]);
	assert.deepEqual(parseSlide('````\n```\ninner\n```\n````'), [
		{ type: 'code', text: '```\ninner\n```' }
	]);
	// Code in a line is not a fence.
	assert.deepEqual(parseSlide('```code``` in a line'), [
		{ type: 'paragraph', inline: [{ text: 'code', code: true }, { text: ' in a line' }] }
	]);
});

test('bullets and numbered items nest twice, by two spaces, four or a tab', () => {
	const depths = (text: string) =>
		parseSlide(text).flatMap((block) =>
			block.type === 'list'
				? [block.items.map((item) => `${item.depth}:${item.inline[0].text}`)]
				: []
		);
	assert.deepEqual(depths('- a\n  - b\n    - c\n      - d\n  - e\n- f'), [
		['0:a', '1:b', '2:c', '2:d', '1:e', '0:f']
	]);
	assert.deepEqual(depths('* a\n    * b\n        * c\n    * d'), [['0:a', '1:b', '2:c', '1:d']]);
	assert.deepEqual(depths('+ a\n\t+ b\n\t\t+ c'), [['0:a', '1:b', '2:c']]);
	// Bullets and numbers are lists of their own; a numbered item under a bullet stays with it.
	const lists = parseSlide('- a\n- b\n1. one\n2) two\n\n- c\n  1. nested');
	assert.deepEqual(
		lists.map((block) => block.type === 'list' && [block.ordered, block.items.length]),
		[
			[false, 2],
			[true, 2],
			[false, 2]
		]
	);
	// A plain line right under a bullet is more of it; after a blank line it is a paragraph,
	// and a blank line between two bullets keeps them one list.
	assert.deepEqual(parseSlide('- a long\n  bullet\n\n- next\n\nOutside'), [
		{
			type: 'list',
			ordered: false,
			items: [
				{ inline: [{ text: 'a long bullet' }], depth: 0 },
				{ inline: [{ text: 'next' }], depth: 0 }
			]
		},
		{ type: 'paragraph', inline: [{ text: 'Outside' }] }
	]);
	// Emphasis at the start of a line is no bullet.
	assert.deepEqual(parseSlide('*not* a bullet'), [
		{ type: 'paragraph', inline: [{ text: 'not', italic: true }, { text: ' a bullet' }] }
	]);
});

test('a numbered point keeps the number written in front of it', () => {
	const numbers = (text: string) =>
		parseSlide(text).flatMap((block) =>
			block.type === 'list' ? [block.items.map((item) => item.number ?? '-')] : []
		);
	// A list that starts at 3, and one whose numbers are all 1: as written.
	assert.deepEqual(numbers('3. three\n4. four'), [[3, 4]]);
	assert.deepEqual(numbers('1. a\n1. b\n1. c'), [[1, 1, 1]]);
	// Bullets under a numbered point have no number, and the next point's is still its own.
	assert.deepEqual(numbers('1. one\n   - under\n   - under\n2. two'), [[1, '-', '-', 2]]);
	// Numbers under a bullet, and a bullet list with none at all.
	assert.deepEqual(numbers('- a\n  1. first\n  2. second\n- b'), [['-', 1, 2, '-']]);
	assert.deepEqual(numbers('- a\n- b'), [['-', '-']]);
	// A bullet carries no `number` key at all.
	const [list] = parseSlide('- a\n7) seven');
	assert.deepEqual(list, {
		type: 'list',
		ordered: false,
		items: [{ inline: [{ text: 'a' }], depth: 0 }]
	});
});

test('text made to be hard to read is read in a moment, and nothing overflows', () => {
	const timed = (text: string) => {
		const start = performance.now();
		const blocks = parseSlide(text);
		return { ms: performance.now() - start, blocks };
	};
	// Links in links in links, far deeper than anyone writes: read a few deep, the rest as text.
	const deep = '['.repeat(4000) + 'x' + '](https://a.example)'.repeat(4000);
	assert.ok(timed(deep).blocks.length > 0);
	// 20,000 brackets nobody closed, 20,000 closers nobody opened, 20,000 backticks.
	for (const text of [
		'['.repeat(20_000),
		'[a '.repeat(6_600),
		'a* '.repeat(6_600),
		'a_ b* '.repeat(3_300),
		'`a '.repeat(6_600),
		'[`'.repeat(10_000),
		'![]('.repeat(5_000)
	]) {
		const { ms, blocks } = timed(text);
		assert.ok(ms < 400, `${JSON.stringify(text.slice(0, 12))}… took ${Math.round(ms)} ms`);
		assert.equal(plainText(text).length > 0, true);
		assert.ok(blocks.length > 0);
	}
	// Marks nested thousands deep, and thousands that each find a partner far back.
	for (const text of [
		'*a '.repeat(3_300) + 'a* '.repeat(3_300),
		'**a '.repeat(2_400) + 'a** '.repeat(2_400),
		('*a '.repeat(200) + 'a* '.repeat(200) + '\n\n').repeat(8)
	]) {
		const { ms, blocks } = timed(text);
		assert.ok(ms < 400, `${JSON.stringify(text.slice(0, 12))}… took ${Math.round(ms)} ms`);
		assert.ok(blocks.length > 0);
	}
	// What a person writes is read as before: a link in a link's text is the outer link's text.
	assert.deepEqual(parseInline('*[a [b](https://b.example) c](https://a.example)*'), [
		{ text: 'a b c', italic: true, href: 'https://a.example' }
	]);
	assert.deepEqual(parseInline('a* b* *c* d*'), [
		{ text: 'a* b* ' },
		{ text: 'c', italic: true },
		{ text: ' d*' }
	]);
});

test('bold, italic, code and links inside a line', () => {
	assert.deepEqual(parseInline('**Bold**, *italic*, _also_ and `code`.'), [
		{ text: 'Bold', bold: true },
		{ text: ', ' },
		{ text: 'italic', italic: true },
		{ text: ', ' },
		{ text: 'also', italic: true },
		{ text: ' and ' },
		{ text: 'code', code: true },
		{ text: '.' }
	]);
	assert.deepEqual(parseInline('***both*** and **bold *and italic***'), [
		{ text: 'both', bold: true, italic: true },
		{ text: ' and ' },
		{ text: 'bold ', bold: true },
		{ text: 'and italic', bold: true, italic: true }
	]);
	assert.deepEqual(parseInline('See [the **plan**](https://example.com/a_(b)) now'), [
		{ text: 'See ' },
		{ text: 'the ', href: 'https://example.com/a_(b)' },
		{ text: 'plan', bold: true, href: 'https://example.com/a_(b)' },
		{ text: ' now' }
	]);
	assert.deepEqual(parseInline('[Mail](mailto:a@b.co) <https://klementine.net>'), [
		{ text: 'Mail', href: 'mailto:a@b.co' },
		{ text: ' ' },
		{ text: 'https://klementine.net', href: 'https://klementine.net' }
	]);
	// Marks inside code are code; a name with underscores is a name.
	assert.deepEqual(parseInline('`**x**` snake_case_name 2 * 3 * 4'), [
		{ text: '**x**', code: true },
		{ text: ' snake_case_name 2 * 3 * 4' }
	]);
	assert.deepEqual(parseInline(''), []);
});

test('a link that goes nowhere safe is its text; a picture is its description', () => {
	assert.deepEqual(parseInline('[click](javascript:alert(1)) [data](data:text/html,x) [rel](/a)'), [
		{ text: 'click data rel' }
	]);
	assert.deepEqual(parseInline('[**bold**](vbscript:x)'), [{ text: 'bold', bold: true }]);
	assert.deepEqual(parseInline('![A chart](https://example.com/c.png)'), [{ text: 'A chart' }]);
	// Not a link at all: the characters stay.
	assert.deepEqual(parseInline('[open and (shut'), [{ text: '[open and (shut' }]);
	assert.deepEqual(parseInline('a < b and <tag>'), [{ text: 'a < b and <tag>' }]);
});

test('marks nobody closed and escaped marks stay the characters typed', () => {
	assert.deepEqual(parseInline('**open and *half'), [{ text: '**open and *half' }]);
	assert.deepEqual(parseInline('a ` tick'), [{ text: 'a ` tick' }]);
	assert.deepEqual(parseInline('\\*not italic\\* \\_nor\\_ \\`code\\` \\[x\\] \\\\ \\#'), [
		{ text: '*not italic* _nor_ `code` [x] \\ #' }
	]);
	assert.deepEqual(parseSlide('\\# No heading'), [
		{ type: 'paragraph', inline: [{ text: '# No heading' }] }
	]);
	// A backslash before a letter is a backslash.
	assert.deepEqual(parseInline('C:\\temp'), [{ text: 'C:\\temp' }]);
});

test('a slide’s words, its title and its layout', () => {
	const slide =
		'# **Revenue** 2026\n\n- up `12%`\n  - [EU](https://x.eu) first\n\n> quoted\n\n```\ncode\n```';
	assert.equal(plainText(slide), 'Revenue 2026\nup 12%\nEU first\nquoted\ncode');
	assert.equal(slideTitle(slide), 'Revenue 2026');
	assert.equal(slideTitle('Intro line\nsecond line\n\n## Later heading'), 'Later heading');
	assert.equal(slideTitle('- **First** point\n- second'), 'First point');
	assert.equal(slideTitle('Just a line,\ncarried on'), 'Just a line,');
	assert.equal(slideTitle('```js\n\nconst a = 1;\n```'), 'const a = 1;');
	assert.equal(slideTitle('  \n'), '');

	const layout = (text: string, data = false) => slideLayout(parseSlide(text), data);
	assert.equal(layout(''), 'empty');
	assert.equal(layout('', true), 'figure');
	assert.equal(layout('# Revenue', true), 'figure');
	assert.equal(layout('# Title'), 'title');
	assert.equal(layout('# Title\n## Sub\n\nOne line under it.'), 'title');
	assert.equal(layout('# Title\n\nOne.\n\nTwo.'), 'content');
	assert.equal(layout('Only a line'), 'content');
	assert.equal(layout('> Less, but better.'), 'statement');
	assert.equal(layout('> Less, but better.\n\nDieter Rams'), 'statement');
	assert.equal(layout('# Said\n\n> Less, but better.'), 'content');
	assert.equal(layout('# Points\n\n- a\n- b'), 'content');
});

// ── Records ───────────────────────────────────────────────────────────────────────────────

test('a slide record is checked, and what it does not know is dropped', () => {
	const id = slideId('abc');
	assert.equal(id, 'slide:abc');
	assert.match(slideId(), /^slide:[a-z0-9]{12}$/);
	assert.deepEqual(
		checkRecord({ id, type: 'slide', order: 'a0', text: '# Hi', notes: '', data: null, extra: 1 }),
		{ id, type: 'slide', order: 'a0', text: '# Hi' }
	);
	const full = {
		id,
		type: 'slide',
		order: 'a0',
		text: '',
		notes: 'Say hello.',
		data: { as: 'bar', sheet: 'k17abc', range: 'a1:c5' }
	};
	assert.deepEqual(checkRecord(full), {
		...full,
		data: { as: 'bar', sheet: 'k17abc', range: 'A1:C5' }
	});
	assert.deepEqual(
		checkData(
			{
				as: 'table',
				rows: [
					['Month', 'Sales'],
					['Jan', 3, null]
				]
			},
			'x'
		),
		{
			as: 'table',
			rows: [
				['Month', 'Sales'],
				['Jan', 3]
			]
		}
	);

	const bad = (patch: Record<string, unknown>) => code(() => checkRecord({ ...full, ...patch }));
	assert.equal(
		code(() => checkRecord(null)),
		'slide_invalid'
	);
	assert.equal(
		code(() => checkRecord({ type: 'slide' })),
		'slide_invalid'
	);
	assert.equal(bad({ type: 'cell' }), 'slide_invalid');
	assert.equal(bad({ id: 'cell:A1' }), 'slide_invalid');
	assert.equal(bad({ id: 'slide:' }), 'slide_invalid');
	assert.equal(bad({ order: 'not a key!' }), 'slide_invalid');
	assert.equal(bad({ order: undefined }), 'slide_invalid');
	assert.equal(bad({ text: 3 }), 'slide_invalid');
	assert.equal(bad({ text: 'x'.repeat(SLIDES_LIMITS.text + 1) }), 'slide_invalid');
	assert.equal(bad({ notes: 5 }), 'slide_invalid');
	assert.equal(bad({ notes: 'x'.repeat(SLIDES_LIMITS.notes + 1) }), 'slide_invalid');
	assert.equal(bad({ data: 'bar' }), 'slide_invalid');
	assert.equal(bad({ data: { as: 'pie', rows: [] } }), 'slide_invalid');
	assert.equal(bad({ data: { as: 'bar' } }), 'table_invalid');
	assert.equal(bad({ data: { as: 'bar', sheet: 'has space' } }), 'table_invalid');
	assert.equal(SLIDES_LIMITS.text, LIMITS.blockText);
});

test('the sync takes a valid record under its own id, and leaves the rest out', () => {
	const [slide] = deck('# One');
	assert.deepEqual(slidesSync.read(JSON.stringify(slide), slide.id), slide);
	assert.equal(slidesSync.read(JSON.stringify(slide), 'slide:other'), undefined);
	assert.equal(slidesSync.read('{"id":"slide:x","type":"slide"}', 'slide:x'), undefined);
	assert.equal(slidesSync.read('not json', slide.id), undefined);
	assert.equal(slidesSync.carries(), true);
});

test('a new deck keeps its slides in the order given', () => {
	const records = deck('one', 'two', 'three');
	assert.deepEqual(texts([...records].reverse()), ['one', 'two', 'three']);
	assert.equal(new Set(records.map((slide) => slide.id)).size, 3);
	assert.ok(records.every((slide) => checkRecord(slide)));
	assert.deepEqual(startRecords([]), []);
	const many = Array.from({ length: SLIDES_LIMITS.slides + 1 }, () => ({ text: '' }));
	assert.equal(
		code(() => startRecords(many)),
		'artifact_too_large'
	);
	assert.equal(startRecords(many.slice(1)).length, SLIDES_LIMITS.slides);
	assert.equal(
		code(() => startRecords([{ text: 4 } as unknown as SlideInput])),
		'slide_invalid'
	);
	assert.deepEqual(checkSlides(undefined), []);
	assert.equal(
		code(() => checkSlides('# one')),
		'argument_invalid'
	);
	assert.equal(
		code(() => checkSlides(['# one'])),
		'slide_invalid'
	);
	assert.deepEqual(checkSlides([{ text: 'a\r\nb', notes: '', data: null, more: 1 }]), [
		{ text: 'a\nb' }
	]);
});

// ── What an agent does ────────────────────────────────────────────────────────────────────

test('an update changes only what it names, and only slides that change are written', () => {
	const current = deck('# One', '# Two', '# Three');
	const [one, two, three] = current;
	const data = {
		as: 'line',
		rows: [
			['x', 'y'],
			['a', 1]
		]
	};
	const first = after(current, {
		update: [
			{ id: two.id, text: '# Two, better', notes: 'Slowly.', data },
			{ id: three.id, text: '# Three' }
		]
	});
	assert.deepEqual(
		first.put.map((slide) => slide.id),
		[two.id]
	);
	assert.deepEqual(first.deck[1], {
		...two,
		text: '# Two, better',
		notes: 'Slowly.',
		data: {
			as: 'line',
			rows: [
				['x', 'y'],
				['a', 1]
			]
		}
	});
	assert.deepEqual([first.remove, first.added], [[], []]);

	// Notes and the table come off with null (or empty notes); the text stays.
	const second = after(first.deck, { update: [{ id: two.id, notes: null, data: null }] });
	assert.deepEqual(second.deck[1], { ...two, text: '# Two, better' });
	const third = after(first.deck, { update: [{ id: two.id, notes: '' }] });
	assert.equal(third.deck[1].notes, undefined);
	assert.ok(third.deck[1].data);
	// Nothing asked, nothing written.
	assert.deepEqual(applySlidesOps(current, {}), { put: [], remove: [], added: [] });
	assert.deepEqual(after(current, { update: [{ id: one.id }] }).put, []);
});

test('slides are added at the end, at the start, or behind a slide, in the order given', () => {
	const current = deck('one', 'two', 'three');
	const [one, two] = current;
	const result = after(current, {
		add: [
			{ text: 'end 1' },
			{ text: 'after one, first', after: one.id },
			{ text: 'start 1', after: null },
			{ text: 'after one, second', after: one.id, notes: 'n' },
			{ text: 'start 2', after: null },
			{ text: 'after two', after: two.id },
			{ text: 'end 2' }
		]
	});
	assert.deepEqual(texts(result.deck), [
		'start 1',
		'start 2',
		'one',
		'after one, first',
		'after one, second',
		'two',
		'after two',
		'three',
		'end 1',
		'end 2'
	]);
	// Only the new slides are written, and their ids come back in the order they were given.
	assert.equal(result.put.length, 7);
	assert.deepEqual(
		result.added.map((id) => result.deck.find((slide) => slide.id === id)?.text),
		['end 1', 'after one, first', 'start 1', 'after one, second', 'start 2', 'after two', 'end 2']
	);
	assert.ok(result.put.every((slide) => checkRecord(slide)));
	assert.equal(result.deck.find((slide) => slide.text === 'after one, second')?.notes, 'n');
	// Into an empty deck, and between two slides that share a key (added at once on two screens).
	assert.deepEqual(texts(after([], { add: [{ text: 'a' }, { text: 'b' }] }).deck), ['a', 'b']);
	const twins: SlideRecord[] = [
		{ id: 'slide:a', type: 'slide', order: 'a0', text: 'a' },
		{ id: 'slide:b', type: 'slide', order: 'a0', text: 'b' },
		{ id: 'slide:c', type: 'slide', order: 'a1', text: 'c' }
	];
	// Right behind the slide named: the two make room, and only they take new keys.
	const between = after(twins, { add: [{ text: 'new', after: 'slide:a' }] });
	assert.deepEqual(texts(between.deck), ['a', 'new', 'b', 'c']);
	assert.ok(!between.put.some((slide) => slide.text === 'c'));
	assert.equal(new Set(between.deck.map((slide) => slide.order)).size, 4);
	// Several behind the same slide keep the order they were given in.
	const several = after(twins, {
		add: [
			{ text: 'n1', after: 'slide:a' },
			{ text: 'n2', after: 'slide:a' }
		]
	});
	assert.deepEqual(texts(several.deck), ['a', 'n1', 'n2', 'b', 'c']);
});

test('remove takes slides out; order sets every slide’s place', () => {
	const current = deck('one', 'two', 'three', 'four');
	const [one, two, three, four] = current;
	const removed = after(current, { remove: [two.id, two.id] });
	assert.deepEqual(
		[removed.remove, removed.put, texts(removed.deck)],
		[[two.id], [], ['one', 'three', 'four']]
	);

	const moved = after(current, { order: [four.id, one.id, two.id, three.id] });
	assert.deepEqual(texts(moved.deck), ['four', 'one', 'two', 'three']);
	assert.deepEqual(moved.remove, []);
	// The same order again writes nothing.
	assert.deepEqual(after(current, { order: current.map((slide) => slide.id) }).put, []);

	// All four steps in one edit, in their order: remove, update, add, then order.
	const all = after(current, {
		remove: [one.id],
		update: [{ id: three.id, text: 'three!' }],
		order: [four.id, three.id, two.id]
	});
	assert.deepEqual(texts(all.deck), ['four', 'three!', 'two']);
	assert.deepEqual(all.remove, [one.id]);
});

test('an edit that names what is not there, or is shaped wrongly, changes nothing', () => {
	const current = deck('one', 'two');
	const [one, two] = current;
	const edit = (ops: Parameters<typeof applySlidesOps>[1]) =>
		code(() => applySlidesOps(current, ops));
	assert.equal(edit({ remove: ['slide:nope'] }), 'slide_not_found');
	assert.equal(edit({ remove: [7] }), 'slide_not_found');
	assert.equal(edit({ update: [{ id: 'slide:nope', text: 'x' }] }), 'slide_not_found');
	// A slide removed in the same edit is gone for the steps after it.
	assert.equal(edit({ remove: [one.id], update: [{ id: one.id, text: 'x' }] }), 'slide_not_found');
	assert.equal(edit({ add: [{ text: 'x', after: 'slide:nope' }] }), 'slide_not_found');
	assert.equal(edit({ remove: one.id }), 'argument_invalid');
	assert.equal(edit({ update: ['x'] }), 'argument_invalid');
	assert.equal(edit({ update: [{ id: one.id, text: 5 }] }), 'slide_invalid');
	assert.equal(edit({ update: [{ id: one.id, data: { as: 'pie' } }] }), 'slide_invalid');
	assert.equal(edit({ update: [{ id: one.id, data: { as: 'bar', rows: 'x' } }] }), 'table_invalid');
	assert.equal(edit({ add: [{ notes: 'no text' }] }), 'slide_invalid');
	assert.equal(edit({ add: ['# text'] }), 'slide_invalid');
	assert.equal(edit({ order: [one.id] }), 'argument_invalid');
	assert.equal(edit({ order: [one.id, one.id] }), 'argument_invalid');
	assert.equal(edit({ order: [one.id, 'slide:nope'] }), 'argument_invalid');
	assert.equal(edit({ order: 'reverse' }), 'argument_invalid');
	// A slide added in the same edit has no id the agent knows: order cannot name it.
	assert.equal(edit({ add: [{ text: 'x' }], order: [two.id, one.id] }), 'argument_invalid');
	const full = startRecords(Array.from({ length: SLIDES_LIMITS.slides }, () => ({ text: '' })));
	assert.equal(
		code(() => applySlidesOps(full, { add: [{ text: 'x' }] })),
		'artifact_too_large'
	);
	// One out, one in: still within what a deck holds.
	assert.equal(applySlidesOps(full, { remove: [full[0].id], add: [{ text: 'x' }] }).put.length, 1);
});

test('an agent reads a deck in order, and a slide by its place', () => {
	const current = deck('# One', 'plain', '');
	current[1].notes = 'Notes.';
	current[2].data = { as: 'table', sheet: 'k17abc' };
	assert.deepEqual(readSlides([...current].reverse()), [
		{ id: current[0].id, title: 'One', text: '# One' },
		{ id: current[1].id, title: 'plain', text: 'plain', notes: 'Notes.' },
		{ id: current[2].id, title: '', text: '', data: { as: 'table', sheet: 'k17abc' } }
	]);
	assert.equal(recordName(current[0].id, current), 'slide 1 („One“)');
	assert.equal(recordName(current[2].id, current), 'slide 3');
	assert.equal(recordName('slide:gone', current), 'slide:gone');
	assert.equal(recordName(current[0].id), current[0].id);
});

test('search reads a slide’s words and its notes, not its marks', () => {
	const [slide] = deck('# **Revenue**\n\n- up [12%](https://x.eu)');
	assert.equal(slidesText(slide), 'Revenue\nup 12%');
	assert.equal(slidesText({ ...slide, notes: 'Mention Anna.' }), 'Revenue\nup 12%\nMention Anna.');
	assert.equal(slidesText({ ...slide, text: '' }), '');
	assert.equal(slidesText({ type: 'cell', input: 'x' }), '');
	assert.equal(slidesText(null), '');
});

// ── The file ──────────────────────────────────────────────────────────────────────────────

const SLIDES: SlideInput[] = [
	{ text: '# Quarterly review\n\nSpring 2026', notes: 'Say hello first.\n\nThen wait.' },
	{
		text: '# Revenue',
		data: { as: 'bar', sheet: 'k17abc', range: 'A1:C5' }
	},
	{ text: '' },
	{
		text: '## Code\n\n```md\n# a heading in code\n---\n<!-- notes\nnot notes\n-->\n```',
		notes: 'An arrow --> here, an escaped one --\\> there.\n-->\n---',
		data: {
			as: 'table',
			rows: [
				['a --> b', '<x>'],
				[1, null]
			]
		}
	},
	{ text: '> Less, but better.\n\nDieter Rams' }
];

test('a deck file reads back as the same deck', () => {
	const file = toDeckFile('Quarterly review', SLIDES);
	assert.ok(file.startsWith('---\ntitle: Quarterly review\ntiles: slides\n---\n\n# Quarterly'));
	assert.ok(file.includes('<!-- data {"as":"bar","sheet":"k17abc","range":"A1:C5"} -->'));
	assert.ok(file.endsWith('Dieter Rams\n'));
	assert.deepEqual(parseDeckFile(file), { title: 'Quarterly review', slides: SLIDES });
	// Written again, it is the same file.
	assert.equal(toDeckFile('Quarterly review', parseDeckFile(file).slides), file);
});

test('titles and lines that look like the file’s own marks come back as written', () => {
	for (const title of ['Plan: Q3', '"Quoted"', "It's", ' padded ', '#1 goal', '2026', 'Größe']) {
		assert.equal(parseDeckFile(toDeckFile(title, [{ text: 'x' }])).title, title);
	}
	assert.equal(parseDeckFile(toDeckFile('', [{ text: 'x' }])).title, undefined);
	assert.equal(parseDeckFile("---\ntitle: 'It''s'\n---\nx").title, "It's");

	const tricky: SlideInput[] = [
		{ text: 'before\n---\nafter' },
		{ text: '\\---\n<!-- notes\nreally text\n<!-- data {"as":"bar"} -->' },
		{ text: '```\nleft open' },
		{ text: 'last' }
	];
	const back = parseDeckFile(toDeckFile('T', tricky)).slides;
	assert.deepEqual(
		back.map((slide) => slide.text),
		['before\n---\nafter', tricky[1].text, '```\nleft open\n```', 'last']
	);
	assert.ok(back.every((slide) => slide.notes === undefined && slide.data === undefined));
});

test('a deck from elsewhere reads too', () => {
	// No front matter, Windows line ends, a byte order mark, one-line notes.
	const plain = '\uFEFF# One\r\n\r\n- a\r\n\r\n---\r\n\r\n# Two\r\n<!-- notes: Short. -->\r\n';
	assert.deepEqual(parseDeckFile(plain), {
		title: undefined,
		slides: [{ text: '# One\n\n- a' }, { text: '# Two', notes: 'Short.' }]
	});
	// No separator: one slide. Blank lines around a slide go.
	assert.deepEqual(parseDeckFile('\n\n# Only\n\ntext\n\n').slides, [{ text: '# Only\n\ntext' }]);
	// Other front matter keys are skipped; a first „---“ that is no front matter separates.
	assert.deepEqual(parseDeckFile('---\nmarp: true\ntheme: gaia\ntitle: Talk\n---\n# A\n---\n# B'), {
		title: 'Talk',
		slides: [{ text: '# A' }, { text: '# B' }]
	});
	assert.deepEqual(
		parseDeckFile('---\n# A\n---\n# B').slides.map((slide) => slide.text),
		['', '# A', '# B']
	);
	// Nothing in it: no slides. Empty slides between others stay.
	assert.deepEqual(parseDeckFile('').slides, []);
	assert.deepEqual(parseDeckFile('---\ntiles: slides\n---\n\n').slides, []);
	assert.deepEqual(parseDeckFile(toDeckFile('T', [])).slides, []);
	assert.deepEqual(parseDeckFile(toDeckFile('T', [{ text: '' }])).slides, []);
	assert.deepEqual(parseDeckFile(toDeckFile('T', [{ text: '' }, { text: '' }])).slides, [
		{ text: '' },
		{ text: '' }
	]);
	// A notes block nobody closed is text.
	assert.deepEqual(parseDeckFile('# A\n<!-- notes\nstill text').slides, [
		{ text: '# A\n<!-- notes\nstill text' }
	]);
});

test('a table comment that cannot be read fails the file', () => {
	assert.equal(
		code(() => parseDeckFile('# A\n<!-- data {"as":"bar" -->')),
		'file_invalid'
	);
	assert.equal(
		code(() => parseDeckFile('# A\n<!-- data {"as":"pie","rows":[]} -->')),
		'file_invalid'
	);
	assert.equal(
		code(() => parseDeckFile('# A\n<!-- data {"as":"bar"} -->')),
		'file_invalid'
	);
	assert.equal(
		code(() => parseDeckFile('# A\n<!-- data {"as":"bar","rows":[]}')),
		'file_invalid'
	);
});

test('a deck file opens as a new deck; any other Markdown is not a deck’s', () => {
	assert.equal(DECK_ENDING, '.slides.md');
	const opened = openSlidesFile({ name: 'Review.SLIDES.md', text: toDeckFile('Review', SLIDES) })!;
	assert.equal(opened.title, 'Review');
	assert.equal(opened.schema, SLIDES_VERSION);
	const records = opened.records.map((record) => slidesSync.read(record.json, record.id)!);
	assert.deepEqual(
		readSlides(records).map(({ text, notes, data }) => ({
			text,
			...(notes ? { notes } : {}),
			...(data ? { data } : {})
		})),
		SLIDES
	);

	assert.equal(openSlidesFile({ name: 'Notes.md', text: '# A\n---\n# B' }), null);
	assert.equal(openSlidesFile({ name: 'slides.md.txt', text: '# A' }), null);
	// No title in the file: the frame takes the file's name. Nothing in it: one empty slide.
	const empty = openSlidesFile({ name: 'Empty.slides.md', text: '\n' })!;
	assert.equal(empty.title, undefined);
	assert.deepEqual(
		empty.records.map((record) => JSON.parse(record.json).text),
		['']
	);
	const long = `# A\n\n${'x'.repeat(SLIDES_LIMITS.text + 1)}`;
	assert.equal(
		code(() => openSlidesFile({ name: 'Long.slides.md', text: long })),
		'artifact_too_large'
	);
	const broken = '# A\n<!-- data nope -->';
	assert.equal(
		code(() => openSlidesFile({ name: 'Broken.slides.md', text: broken })),
		'file_invalid'
	);
});

test('a slide’s pictures stand beside its words, and pick the layout', () => {
	const one = 'picture:k1-1200x800';
	const two = 'picture:k2-90x70';
	const layout = (text: string, data = false) => slideLayout(parseSlide(text), data);
	assert.deepEqual(parseSlide(`# Plan\n\n- one ![A *jar*](${one}) more\n\n![](${two} "t")`), [
		{ type: 'heading', level: 1, inline: [{ text: 'Plan' }] },
		{
			type: 'list',
			ordered: false,
			items: [{ inline: [{ text: 'one   more' }], depth: 0 }]
		},
		{ type: 'picture', picture: { ref: one, name: 'k1', w: 1200, h: 800 }, alt: 'A jar' },
		{ type: 'picture', picture: { ref: two, name: 'k2', w: 90, h: 70 }, alt: '' }
	]);
	assert.equal(layout(`![](${one})`), 'picture');
	assert.equal(layout(`# Plan\n![](${one})`), 'headed');
	assert.equal(layout(`# Plan\n\nWords\n\n![](${one})`), 'beside');
	assert.equal(layout(`![](${one})`, true), 'beside');
	assert.equal(layout('# Plan'), 'title');
	// In code it is code; with an address elsewhere it is its description, and nothing is loaded.
	assert.equal(parseSlide(`\`\`\`\n![](${one})\n\`\`\``)[0].type, 'code');
	assert.deepEqual(parseSlide('![A jar](https://example.com/a.png)'), [
		{ type: 'paragraph', inline: [{ text: 'A jar' }] }
	]);
	// What a slide is called and found by.
	assert.equal(slideTitle(`![The counter](${one})`), 'The counter');
	assert.equal(plainText(`# Plan\n![The counter](${one})`), 'Plan\nThe counter');
	assert.equal(slideTitle(`![](${one})`), '');
});
