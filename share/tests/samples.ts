import { KIND_SHARED } from '../../src/lib/kinds/shared.ts';
import type { Kind } from '../../src/lib/kinds/records.ts';
import type { TableRead } from '../../src/lib/kinds/tables.ts';
import { openBoardFile } from '../../src/lib/kinds/board/open.ts';
import { examplePage } from '../../src/lib/kinds/page/example.ts';
import { openDocumentFile } from '../../src/lib/kinds/document/open.ts';
import { openSheetFile } from '../../src/lib/kinds/sheet/open.ts';
import { toBoardFile } from '../../src/lib/kinds/board/format.ts';
import { dataUrl } from '../../src/lib/pictures/bytes.ts';
import type { CopyToSend } from '../../src/lib/share/service.ts';

/*
 * A tile of every kind that can be shared, as a workspace keeps it, and its copy as its kind
 * writes it. What must stay behind is in them under words a test can look for: PRIVATE.
 */

const json = (records: ({ id: string } & Record<string, unknown>)[]) =>
	records.map((record) => ({ id: record.id, json: JSON.stringify(record) }));

/** A drawing of a pie, and the reference the samples' records name it by. */
const PIE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320"><rect width="480" height="320" fill="#f3e3c6"/><ellipse cx="240" cy="180" rx="170" ry="96" fill="#a9632c"/><ellipse cx="240" cy="164" rx="170" ry="96" fill="#d99a4e"/><ellipse cx="240" cy="164" rx="140" ry="74" fill="#8e2f3c"/><path d="M130 130 L350 200 M110 160 L320 226 M170 104 L374 168 M350 130 L130 200 M370 160 L160 226 M310 104 L106 168" stroke="#e6b36a" stroke-width="16" stroke-linecap="round"/></svg>`;
const PICTURE = 'picture:pie-480x320';
const pictures = new Map([['pie', dataUrl('image/svg+xml', new TextEncoder().encode(PIE))]]);

const MARKDOWN = `# Autumn menu

Six pies for the colder months. **Orchard pears** come in on Tuesday, the plums a week later.

![The plum pie, as it comes out of the oven](${PICTURE})

## What changes

- The pear and almond pie is back
- Plum goes into the small tins
  - two sizes, one price
- Walnut stays until the sacks are empty

> Bake one more tray on Saturdays than you think you need.

1. Write the cards
2. Ask [the orchard](https://example.com/orchard) about quinces
3. Photograph the first tray

- [x] Order tins
- [ ] Try the rye crust

\`\`\`
oven 190, 45 minutes
\`\`\`

---

Questions go to the counter, not to the kitchen.
`;

const CSV = `Pie,Price,Sold in September,Takings
Pear and almond,6.5,212,=B2*C2
Plum,5.9,168,=B3*C3
Walnut,6.2,143,=B4*C4
Rhubarb,5.9,61,=B5*C5
,,,
Total,,=SUM(C2:C5),=SUM(D2:D5)
`;

function board() {
	const place = { parentId: 'page:main', style: {} };
	const shapes = [
		{
			id: 's1',
			kind: 'geo',
			index: 'a1',
			x: 0,
			y: 0,
			props: { geo: 'rectangle', w: 260, h: 120, text: 'Order pears' }
		},
		{
			id: 's2',
			kind: 'geo',
			index: 'a2',
			x: 420,
			y: 0,
			props: { geo: 'ellipse', w: 240, h: 120, text: 'First tray' }
		},
		{ id: 's3', kind: 'line', index: 'a3', x: 270, y: 60, props: { dx: 140, dy: 0, arrow: true } },
		{
			id: 's4',
			kind: 'note',
			index: 'a4',
			x: 180,
			y: 220,
			props: { w: 200, h: 200, text: 'Ask about quinces' }
		},
		{
			id: 's5',
			kind: 'text',
			index: 'a5',
			x: 440,
			y: 260,
			props: { w: 220, h: 40, text: 'Saturday: one more tray' }
		},
		{
			id: 's6',
			kind: 'image',
			index: 'a6',
			x: 440,
			y: 330,
			props: { assetId: 'asset:pie', w: 240, h: 160 }
		}
	].map((shape) => ({ type: 'shape', ...place, ...shape }));
	const asset = { id: 'asset:pie', type: 'asset', name: 'The plum pie', mime: 'image/svg+xml' };
	const file = toBoardFile('', [{ ...asset, w: 480, h: 320, src: PICTURE }, ...shapes] as never);
	return openBoardFile({ name: 'x.board.json', text: JSON.stringify(file) })!.records;
}

const weeks: TableRead = {
	rows: [
		['Week', 'Pear', 'Plum'],
		['36', 48, 31],
		['37', 52, 40],
		['38', 61, 44],
		['39', 71, 53]
	],
	cut: 0
};

type Sample = {
	title: string;
	records: { id: string; json: string }[];
	tables?: Map<string, TableRead>;
	pictures?: Map<string, string>;
};

export const SAMPLES: Partial<Record<Kind, Sample>> = {
	document: {
		title: 'Autumn menu',
		records: openDocumentFile({ name: 'x.md', text: MARKDOWN }).records,
		pictures
	},
	sheet: {
		title: 'Pies sold',
		records: openSheetFile({ name: 'x.csv', text: CSV })!.records
	},
	board: { title: 'Pear week', records: board(), pictures },
	slides: {
		title: 'Autumn at the counter',
		records: json([
			{
				id: 'slide:1',
				type: 'slide',
				order: 'a0',
				text: '# Autumn at the counter\n\nWhat we bake until December',
				notes: 'PRIVATE: breathe first'
			},
			{
				id: 'slide:2',
				type: 'slide',
				order: 'a1',
				text: '## Three things change\n\n- Pear and almond is back\n- Plum goes into the small tins\n- Walnut until the sacks are empty',
				notes: 'PRIVATE: skip if late'
			},
			{
				id: 'slide:3',
				type: 'slide',
				order: 'a2',
				text: '## Sold per week',
				data: { as: 'bar', sheet: 'PRIVATEsheet', range: 'A1:C5' }
			},
			{
				id: 'slide:4',
				type: 'slide',
				order: 'a3',
				text: '> One more tray on Saturdays than you think you need.'
			},
			{
				id: 'slide:5',
				type: 'slide',
				order: 'a4',
				text: `## Plum is back\n\n- In the small tins\n- From the second week\n\n![The plum pie](${PICTURE})`
			}
		]),
		tables: new Map([['slide:3', weeks]]),
		pictures
	},
	page: {
		title: 'Before we open',
		records: json([
			{
				id: 'source:main',
				type: 'source',
				html: examplePage({
					title: 'Before we open',
					hint: 'Tick off what is done.',
					placeholder: 'What else?',
					add: 'Add',
					empty: 'Nothing yet.',
					remove: 'Remove'
				})
			},
			...[
				['one', 'Order pears', true],
				['two', 'Write the cards', false]
			].map(([key, text, done], at) => ({
				id: `item:items:${key}`,
				type: 'item',
				collection: 'items',
				key,
				value: { text, done, by: 'Mia', at }
			}))
		])
	},
	dashboard: {
		title: 'The counter this month',
		records: json([
			{
				id: 'card:1',
				type: 'card',
				order: 'a0',
				kind: 'stat',
				title: 'Pear pies this week',
				width: 1,
				data: { sheet: 'PRIVATEsheet' }
			},
			{
				id: 'card:2',
				type: 'card',
				order: 'a1',
				kind: 'line',
				title: 'Sold per week',
				width: 2,
				data: { connection: 'PRIVATEconnection', sql: 'select PRIVATE' }
			},
			{
				id: 'card:3',
				type: 'card',
				order: 'a2',
				kind: 'bar',
				title: 'By pie',
				width: 2,
				data: { sheet: 'PRIVATEsheet', range: 'A1:C5' }
			},
			{
				id: 'card:4',
				type: 'card',
				order: 'a3',
				kind: 'text',
				title: 'Note',
				width: 1,
				text: 'Plums were late in week 37.'
			},
			{
				id: 'card:5',
				type: 'card',
				order: 'a4',
				kind: 'table',
				title: 'Every week',
				width: 3,
				data: { sheet: 'PRIVATEsheet' }
			},
			{
				id: 'card:6',
				type: 'card',
				order: 'a5',
				kind: 'stat',
				title: 'Returned tins',
				width: 1,
				data: { sheet: 'PRIVATEgone' }
			}
		]),
		tables: new Map([
			['card:1', weeks],
			['card:2', weeks],
			['card:3', weeks],
			['card:5', { ...weeks, cut: 12 }]
		])
	},
	kanban: {
		title: 'Pear week',
		records: json([
			{ id: 'column:todo', type: 'column', name: 'To do', index: 'a1' },
			{ id: 'column:done', type: 'column', name: 'Done', index: 'a2', folded: true },
			{ id: 'card:pears', type: 'card', column: 'column:todo', index: 'a1', title: 'Order pears' },
			{
				id: 'card:mill',
				type: 'card',
				column: 'column:todo',
				index: 'a2',
				title: 'Call the mill',
				kind: 'task',
				props: { done: false }
			},
			{
				id: 'card:tins',
				type: 'card',
				column: 'column:done',
				index: 'a1',
				title: 'Wash the tins',
				kind: 'task',
				props: { done: true }
			}
		])
	}
};

/** The copy of a kind's sample, as a Tiles sends it. */
export function sampleCopy(kind: Kind): CopyToSend {
	const { title, records, tables = new Map(), pictures = new Map() } = SAMPLES[kind]!;
	return { kind, title, file: KIND_SHARED[kind]!.write({ title, records, tables, pictures }) };
}
