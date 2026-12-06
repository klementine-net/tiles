import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSlide } from '../src/lib/kinds/slides/markdown.ts';
import {
	docOf,
	emptySlideDoc,
	held,
	picturesOf,
	rewritten,
	textOf,
	type DocNode,
	type SlideDoc
} from '../src/lib/kinds/slides/prose.ts';

/*
 * A slide's Markdown as the editor's document and back (prose.ts): what the editor writes
 * draws the slide it was given, and a slide it cannot hold is told apart, so it is never
 * rewritten.
 */

const text = (words: string, ...marks: string[]): DocNode => ({
	type: 'text',
	text: words,
	...(marks.length > 0
		? {
				marks: marks.map((mark) =>
					mark.startsWith('http') ? { type: 'link', attrs: { href: mark } } : { type: mark }
				)
			}
		: {})
});
const p = (...content: DocNode[]): DocNode =>
	content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' };
const h = (level: number, ...content: DocNode[]): DocNode => ({
	type: 'heading',
	attrs: { level },
	...(content.length > 0 ? { content } : {})
});
const li = (...content: DocNode[]): DocNode => ({ type: 'listItem', content });
const ul = (...content: DocNode[]): DocNode => ({ type: 'bulletList', content });
const ol = (start: number, ...content: DocNode[]): DocNode => ({
	type: 'orderedList',
	attrs: { start },
	content
});
const doc = (...content: DocNode[]): SlideDoc => ({ type: 'doc', content });

/** What a slide draws: its blocks, however its Markdown is spelled. */
const drawn = (markdown: string) => JSON.stringify(parseSlide(markdown));

const HELD = [
	'',
	'# Autumn at the counter\n\nWhat we sell from October',
	'# Four pies instead of six\n\n- Pear and walnut\n- Plum crumble\n- Apple with cinnamon',
	'> We only bake what sells out by four.',
	'> We only bake what sells out by four.\n\nThe baker',
	'# Open questions\n\n1. Lemon tart on Saturdays?\n2. Who tells the market stall?',
	'## Steps\n\n3. Third\n4. Fourth\n   - under it\n   - and more\n5. Fifth',
	'- a\n  - b\n    - c\n  - d\n- e',
	'# Code\n\n```\nconst a = 1;\n  indented();\n```',
	'Plain **bold** and *italic* and `code` and [a link](https://example.com/a).',
	'A ***bold italic*** word, [**a bold link**](https://example.com).',
	'Stars \\* and \\_underscores\\_ and [brackets] and a\\\\backslash stay as typed.',
	'\\# not a heading\n\n\\- not a point\n\n1\\. not a number\n\n\\> not a quote',
	'# A heading that ends in C\\#',
	'Code with a tick: `` a`b `` and ` `` `.',
	'A link with room: [here](<https://example.com/a b>) and (brackets): [x](<https://example.com/(y)>)',
	'# Pictures\n\n![Teal](picture:abc123-40x30)\n\nSome words\n\n![](picture:def456-10x10)',
	'### Small heading\n\nText under it\n\n- one\n\n1. then numbered',
	'*italic*plain**bold**',
	'a  b   c'
];

for (const markdown of HELD) {
	test(`held, and written back as the same slide: ${JSON.stringify(markdown).slice(0, 60)}`, () => {
		assert.equal(held(markdown), true);
		const blocks = parseSlide(markdown);
		const back = textOf(docOf(blocks), picturesOf(blocks));
		// Written once more it does not move: the editor's own spelling is stable.
		assert.equal(rewritten(back), back);
		assert.equal(held(back), true);
	});
}

test('written back, plain cases draw exactly the same blocks', () => {
	for (const markdown of HELD.slice(0, 9)) {
		assert.equal(drawn(rewritten(markdown)), drawn(markdown), markdown);
	}
});

const NOT_HELD = [
	// numbers as written are the slide's; the editor counts from the first
	'1. one\n1. two\n1. three',
	'3. three\n5. five',
	// a link around code is drawn as the link
	'[`code`](https://example.com)'
];
for (const markdown of NOT_HELD) {
	test(`not held: ${JSON.stringify(markdown)}`, () => {
		assert.equal(held(markdown), false);
	});
}

test('an empty slide starts with a heading waiting for its words, and writes nothing', () => {
	assert.deepEqual(docOf(parseSlide('')), emptySlideDoc());
	assert.equal(textOf(emptySlideDoc()), '');
	assert.equal(textOf(doc(h(1), p(), ul(li(p())))), '');
});

test('lines nobody wrote on are left out, and a point without words takes no number', () => {
	const written = textOf(
		doc(
			h(1, text('Title')),
			p(),
			p(text('  Words  ')),
			ol(1, li(p(text('a'))), li(p()), li(p(text('c'))))
		)
	);
	assert.equal(written, '# Title\n\nWords\n\n1. a\n2. c');
});

test('space at the edge of a marked run stands outside the mark', () => {
	assert.equal(textOf(doc(p(text('a '), text('bold ', 'bold'), text('b')))), 'a **bold** b');
	assert.equal(textOf(doc(p(text('   ', 'bold'), text('x')))), 'x');
	assert.deepEqual(parseSlide('a **bold** b')[0], {
		type: 'paragraph',
		inline: [{ text: 'a ' }, { text: 'bold', bold: true }, { text: ' b' }]
	});
});

test('what is typed is never read as a mark', () => {
	const typed = [
		'# no heading',
		'- no point',
		'+ none',
		'> no quote',
		'1. none',
		'2) none',
		'---',
		'~~~',
		'*x*',
		'_y_',
		'[z](q)',
		'<https://a.b>',
		'`tick',
		'![a](picture:abc-1x1)'
	];
	for (const words of typed) {
		const blocks = parseSlide(textOf(doc(p(text(words)))));
		assert.deepEqual(blocks, [{ type: 'paragraph', inline: [{ text: words }] }], words);
	}
	const heading = parseSlide(textOf(doc(h(2, text('C# and F#')))));
	assert.deepEqual(heading, [{ type: 'heading', level: 2, inline: [{ text: 'C# and F#' }] }]);
});

test('a backslash stands only where Markdown would read a mark', () => {
	const plain = 'snake_case, a < b, C:\\Users and 3 * 4';
	const written = textOf(doc(p(text(plain))));
	assert.equal(written, 'snake_case, a < b, C:\\Users and 3 \\* 4');
	assert.deepEqual(parseSlide(written), [{ type: 'paragraph', inline: [{ text: plain }] }]);
	// At a word's edge an underscore could open a mark, and a `<` could open an address.
	for (const words of [
		'_private and __init__',
		'see <https://example.com> there',
		'a\\*b',
		'end\\'
	]) {
		assert.deepEqual(
			parseSlide(textOf(doc(p(text(words))))),
			[{ type: 'paragraph', inline: [{ text: words }] }],
			words
		);
	}
});

test('lists nest twice; deeper points stand at the second step in', () => {
	const deep = ul(
		li(p(text('a')), ul(li(p(text('b')), ul(li(p(text('c')), ul(li(p(text('d')))))))))
	);
	const written = textOf(doc(deep));
	assert.equal(written, '- a\n    - b\n        - c\n        - d');
	const [list] = parseSlide(written);
	assert.equal(list.type, 'list');
	assert.deepEqual(list.type === 'list' && list.items.map((item) => item.depth), [0, 1, 2, 2]);
});

test('a quote is its lines; code keeps its lines and a fence longer than any inside', () => {
	const quote: DocNode = { type: 'blockquote', content: [p(text('One.')), p(), p(text('Two.'))] };
	assert.equal(textOf(doc(quote)), '> One.\n> Two.');
	const code: DocNode = { type: 'codeBlock', content: [text('a\n```\nb')] };
	const written = textOf(doc(code));
	assert.deepEqual(parseSlide(written), [{ type: 'code', text: 'a\n```\nb' }]);
});

test('pictures come back after the words, with what they show', () => {
	const markdown = '![A \\[teal\\] box](picture:abc123-40x30)\n\n# Heading';
	const blocks = parseSlide(markdown);
	assert.deepEqual(picturesOf(blocks), [{ ref: 'picture:abc123-40x30', alt: 'A [teal] box' }]);
	const back = textOf(docOf(blocks), picturesOf(blocks));
	assert.equal(back, '# Heading\n\n![A \\[teal\\] box](picture:abc123-40x30)');
	assert.equal(drawn(back), drawn(markdown));
});

test('a link keeps only an address a slide may carry', () => {
	assert.equal(textOf(doc(p(text('go', 'https://example.com/x')))), '[go](https://example.com/x)');
	const scripted: DocNode = {
		type: 'text',
		text: 'go',
		marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]
	};
	assert.equal(textOf(doc(p(scripted))), 'go');
});
