import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsFromRows } from '@klementine/svelte-sheet/core';
import { LIMITS } from '../src/lib/errors.ts';
import {
	changeOf,
	foldSeries,
	readStat,
	readTable,
	splitTable
} from '../src/lib/kinds/dashboard/data.ts';
import { parseDashboardFile, toDashboardFile } from '../src/lib/kinds/dashboard/file.ts';
import {
	checkRecord,
	DASHBOARD_LIMITS,
	inOrder,
	type CardRecord
} from '../src/lib/kinds/dashboard/model.ts';
import {
	applyDashboardOps,
	moveCard,
	readDashboard,
	recordName,
	startRecords
} from '../src/lib/kinds/dashboard/ops.ts';
import { openDashboardFile } from '../src/lib/kinds/dashboard/open.ts';
import { dashboardSync } from '../src/lib/kinds/dashboard/sync-rules.ts';
import { dashboardText } from '../src/lib/kinds/dashboard/text.ts';
import { parseTyped, toTyped } from '../src/lib/kinds/typed.ts';
import { sheetTable } from '../src/lib/kinds/sheet/table.ts';
import {
	aggregateTable,
	checkSource,
	checkTable,
	cutRows,
	KIND_TABLES,
	TABLE_LIMITS,
	type Aggregate,
	type Table
} from '../src/lib/kinds/tables.ts';
import { ArtifactError } from '../src/lib/live/error.ts';

/*
 * The dashboard: cards that read a table. What a table is and where it may come from, how a
 * card reads it (the same rule for a number, a chart and a table), what an agent and a person
 * can do to the cards, and the file that stands on its own.
 */

const code = (fn: () => unknown): string => {
	try {
		fn();
		return 'ok';
	} catch (e) {
		if (e instanceof ArtifactError) return e.code;
		throw e;
	}
};

const VISITS = [
	['Month', 'Visits', 'Sign-ups'],
	['Jan', 1200, 80],
	['Feb', 1500, 96],
	['Mar', 1750, 121]
];

const titles = (cards: CardRecord[]) => inOrder(cards).map((card) => card.title);

test('a table is made even, and what it cannot hold is refused', () => {
	assert.deepEqual(checkTable([['a', 1], ['b'], [null, null]], 'T'), [
		['a', 1],
		['b', null]
	]);
	assert.deepEqual(checkTable([[true, '', undefined, 2]], 'T'), [['TRUE', null, null, 2]]);
	assert.equal(
		code(() => checkTable('no', 'T')),
		'table_invalid'
	);
	assert.equal(
		code(() => checkTable([['a'], 'b'], 'T')),
		'table_invalid'
	);
	assert.equal(
		code(() => checkTable([[{ a: 1 }]], 'T')),
		'table_invalid'
	);
	assert.equal(
		code(() => checkTable([[Infinity]], 'T')),
		'table_invalid'
	);
	assert.equal(
		code(() =>
			checkTable(
				Array.from({ length: TABLE_LIMITS.rows + 1 }, () => [1]),
				'T'
			)
		),
		'table_too_large'
	);
	assert.equal(
		code(() => checkTable([Array.from({ length: TABLE_LIMITS.columns + 1 }, () => 1)], 'T')),
		'table_too_large'
	);
	assert.equal(
		code(() => checkTable([['x'.repeat(TABLE_LIMITS.cell + 1)]], 'T')),
		'table_too_large'
	);
	// Every value within its limit, and still more than one record holds: refused as a whole.
	const wide = (chars: number) =>
		Array.from({ length: TABLE_LIMITS.rows }, () =>
			Array.from({ length: TABLE_LIMITS.columns }, () => 'x'.repeat(chars))
		);
	assert.equal(
		code(() => checkTable(wide(15), 'T')),
		'table_too_large'
	);
	assert.equal(checkTable(wide(5), 'T').length, TABLE_LIMITS.rows);
	assert.ok(TABLE_LIMITS.chars + 2 * LIMITS.blockText < LIMITS.recordJson);
});

test('a long sheet keeps its first row and its last ones, and says how many it left out', () => {
	const long = (rows: number): (string | number)[][] => [
		['Day', 'Visits'],
		...Array.from({ length: rows }, (_, i) => [`d${i + 1}`, i + 1])
	];
	// Within what a table holds: all of it.
	assert.deepEqual(cutRows(long(TABLE_LIMITS.rows - 1)).cut, 0);
	assert.equal(cutRows(long(TABLE_LIMITS.rows - 1)).rows.length, TABLE_LIMITS.rows);
	// Longer: the names, then the newest rows, so the latest number is the sheet's latest.
	const { rows, cut } = cutRows(long(1200));
	assert.equal(rows.length, TABLE_LIMITS.rows);
	assert.equal(cut, 1200 - (TABLE_LIMITS.rows - 1));
	assert.deepEqual(rows[0], ['Day', 'Visits']);
	assert.deepEqual(rows[1], ['d702', 702]);
	assert.deepEqual(rows.at(-1), ['d1200', 1200]);
	assert.equal(readStat(rows)?.value, 1200);
	// Wide and wordy rows stop at what one record holds, and what is left can be kept.
	const wordy = cutRows(
		Array.from({ length: 400 }, (_, r) =>
			Array.from({ length: 40 }, (_, c) => (r === 0 ? `Column ${c}` : 'x'.repeat(600)))
		)
	);
	assert.ok(wordy.cut > 0);
	assert.equal(wordy.rows[0].length, TABLE_LIMITS.columns);
	// A value that was cut says so with its last character.
	assert.equal(wordy.rows[1][0], `${'x'.repeat(TABLE_LIMITS.cell - 1)}…`);
	assert.deepEqual(checkTable(wordy.rows, 'T'), wordy.rows);
	assert.deepEqual(cutRows([]), { rows: [], cut: 0 });
	assert.deepEqual(cutRows([[null], [null]]), { rows: [], cut: 0 });
});

test('a source is rows of its own or a sheet with an optional range', () => {
	assert.deepEqual(checkSource({ rows: [['a', 1]] }, 'S'), { rows: [['a', 1]] });
	assert.deepEqual(checkSource({ sheet: 'abc123' }, 'S'), { sheet: 'abc123' });
	assert.deepEqual(checkSource({ sheet: 'abc123', range: 'a1:d20' }, 'S'), {
		sheet: 'abc123',
		range: 'A1:D20'
	});
	assert.deepEqual(checkSource({ sheet: 'abc123', range: '' }, 'S'), { sheet: 'abc123' });
	for (const bad of [
		null,
		[],
		{},
		{ sheet: 'abc', rows: [] },
		{ sheet: 'a b' },
		{ sheet: 'abc', range: 'nope' }
	]) {
		assert.equal(
			code(() => checkSource(bad, 'S')),
			'table_invalid'
		);
	}
});

test('a sheet is read out as a table: values, formulas worked out, a range of it', async () => {
	const stored = recordsFromRows([
		['Month', 'Visits', 'Double'],
		['Jan', 1200, '=B2*2'],
		['Feb', 1500, '=B3*2'],
		['Total', '=SUM(B2:B3)', '=1/0']
	]).map((record) => ({ id: record.id, json: JSON.stringify(record) }));
	assert.deepEqual(sheetTable(stored), {
		rows: [
			['Month', 'Visits', 'Double'],
			['Jan', 1200, 2400],
			['Feb', 1500, 3000],
			['Total', 2700, '#DIV/0!']
		],
		cut: 0
	});
	assert.deepEqual(sheetTable(stored, 'A1:B2').rows, [
		['Month', 'Visits'],
		['Jan', 1200]
	]);
	assert.deepEqual(sheetTable(stored, 'F9:G10'), { rows: [], cut: 0 });
	assert.equal(
		code(() => sheetTable(stored, 'nope')),
		'range_invalid'
	);
	// The registry is how another kind reaches it.
	assert.equal(await KIND_TABLES.sheet!(), sheetTable);
	assert.equal(KIND_TABLES.board, undefined);
});

test('one rule reads a table for every card', () => {
	assert.deepEqual(splitTable(VISITS), {
		header: ['Month', 'Visits', 'Sign-ups'],
		body: VISITS.slice(1)
	});
	assert.deepEqual(readTable(VISITS), {
		labels: ['Jan', 'Feb', 'Mar'],
		series: [
			{ name: 'Visits', values: [1200, 1500, 1750] },
			{ name: 'Sign-ups', values: [80, 96, 121] }
		]
	});
	// A column with words in it is no series; a gap stays a gap.
	assert.deepEqual(
		readTable([
			['Team', 'Lead', 'Open', 'Done'],
			['Web', 'Ada', 4, null],
			['Apps', 'Lin', null, 7]
		]).series,
		[
			{ name: 'Open', values: [4, null] },
			{ name: 'Done', values: [null, 7] }
		]
	);
	// One column of numbers: the rows are numbered. A column without a name is numbered too.
	assert.deepEqual(readTable([['Score'], [3], [5]]), {
		labels: ['1', '2'],
		series: [{ name: 'Score', values: [3, 5] }]
	});
	assert.deepEqual(
		readTable([
			[null, null],
			['a', 1]
		]).series[0].name,
		'2'
	);
	// Only column names, or nothing at all.
	assert.deepEqual(readTable([['Month', 'Visits']]), { labels: [], series: [] });
	assert.deepEqual(readTable([]), { labels: [], series: [] });
});

test('a number card shows the latest value and the one before', () => {
	assert.deepEqual(readStat(VISITS), {
		name: 'Visits',
		value: 1750,
		label: 'Mar',
		previous: { value: 1500, label: 'Feb' },
		trend: [1200, 1500, 1750]
	});
	// The latest value that is there, not the last row.
	assert.equal(
		readStat([
			['M', 'V'],
			['Jan', 5],
			['Feb', null]
		])?.value,
		5
	);
	assert.equal(
		readStat([
			['M', 'V'],
			['Jan', 5]
		])?.previous,
		undefined
	);
	assert.equal(
		readStat([
			['M', 'V'],
			['Jan', 'many']
		]),
		undefined
	);
	// One column (a sum a query gave): its rows are only counted, so nothing names the value.
	assert.deepEqual(readStat([['total'], [4450]]), {
		name: 'total',
		value: 4450,
		label: '',
		previous: undefined,
		trend: [4450]
	});
	assert.deepEqual(readStat([['Visits'], [1200], [1500]])?.previous, { value: 1200, label: '' });
	assert.equal(changeOf(1500, 1750)?.toFixed(4), '0.1667');
	assert.equal(changeOf(-10, -5), 0.5);
	assert.equal(changeOf(0, 5), undefined);
});

test('more series than the palette has colours fold into one', () => {
	const series = ['a', 'b', 'c', 'd', 'e', 'f'].map((name, i) => ({
		name,
		values: [i, i === 4 ? null : 1]
	}));
	const folded = foldSeries(series, 4, 'Other');
	assert.deepEqual(
		folded.map((s) => s.name),
		['a', 'b', 'c', 'Other']
	);
	assert.deepEqual(folded[3].values, [3 + 4 + 5, 2]);
	assert.equal(foldSeries(series.slice(0, 4), 4, 'Other').length, 4);
	assert.deepEqual(
		foldSeries(
			[
				{ name: 'x', values: [null] },
				{ name: 'y', values: [null] }
			],
			1,
			'O'
		)[0].values,
		[null]
	);
});

test('typed rows: commas, semicolons with decimal commas, a paste from a spreadsheet', () => {
	assert.deepEqual(parseTyped('Month, Visits\nJan, 1200\nFeb, 1500.5\n'), [
		['Month', 'Visits'],
		['Jan', 1200],
		['Feb', 1500.5]
	]);
	assert.deepEqual(parseTyped('Monat; Besuche\nJan; 1,5\nFeb; 1.234,56'), [
		['Monat', 'Besuche'],
		['Jan', 1.5],
		['Feb', 1234.56]
	]);
	assert.deepEqual(parseTyped('Month\tVisits\r\nJan\t1,5\r\n\r\n'), [
		['Month', 'Visits'],
		['Jan', 1.5]
	]);
	assert.deepEqual(parseTyped('"Smith, Ada", 3\n"say ""hi""", -2'), [
		['Smith, Ada', 3],
		['say "hi"', -2]
	]);
	assert.deepEqual(parseTyped('   \n'), []);
	assert.equal(
		code(() => parseTyped(Array.from({ length: TABLE_LIMITS.rows + 1 }, () => 'a, 1').join('\n'))),
		'table_too_large'
	);
	// What is typed comes back to be changed, and reads the same again.
	for (const table of [
		VISITS,
		[
			['Name', 'Note'],
			['Ada', 'likes a, b'],
			['Lin', null]
		]
	]) {
		assert.deepEqual(parseTyped(toTyped(table as never)), table);
	}
});

test('typed rows: nothing changes by being opened and saved again', () => {
	const tables: Table[] = [
		// Text that looks like a number stays text; numbers of every size stay numbers.
		[
			['Code', 'Value'],
			['007', 7],
			['1.5', 1.5],
			['1e5', 1e21],
			['-3', 1e-7],
			['0.30000000000000004', 0.1 + 0.2],
			['12345678901234567890', 123456789012345]
		],
		// Every separator inside values, quotes, line breaks, room at the ends.
		[
			['a, b', 'c; d', 'e\tf'],
			['say "hi"', 'two\nlines', '  kept  '],
			['"', '""', 'x "y" z']
		],
		// A tab in the first value and both other separators in the second: tabs separate.
		[['x\ty', 'a,b;c']],
		[
			['a,b;c', 'x\ty'],
			['p', 'q']
		],
		// A separator inside a value that is not the first of its row.
		[['a', 'x;y']],
		[['a', 'x\ty']],
		[['a,b', 'x\ty']],
		[['a;b', 'c;d']],
		[
			['a', 'b', 'c'],
			['p', 'q;r', 's\tt'],
			['1,5', 'u', 'v, w']
		],
		// One column, where no separator ever stands between values.
		[['Name'], ['Smith, Ada'], ['a; b'], ['12']],
		// Rows and cells with nothing in them.
		[
			['A', 'B', 'C'],
			[null, null, null],
			[null, 'x', null],
			[1, null, 2]
		],
		[['A'], [null], ['b']],
		// A decimal comma as text beside semicolons.
		[
			['a, b', 'c'],
			['1,5', 1.5]
		]
	];
	for (const table of tables) {
		const typed = toTyped(table);
		assert.deepEqual(parseTyped(typed), table, typed);
		// And the text itself settles: writing what was read gives the same text.
		assert.equal(toTyped(parseTyped(typed)), typed);
	}
});

test('typed rows: thousands of tables of awkward values read back as they were', () => {
	// A seeded generator, so a table that fails can be found again.
	let seed = 20261125;
	const next = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
	const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)];
	const bits = [
		...['a', 'b', ' ', ',', ';', '\t', '"', '\n', '\r\n', '1', '0', '.', '-', 'e', '5'],
		...['""', ', ', '; ', 'x y', '1,5', '007', "'", '=', '#']
	];
	const numbers = [0, 1, -1, 1.5, 1e21, 1e-7, 0.1 + 0.2, 123456789012345, -0.25, 2024];
	const cell = () => {
		const kind = next();
		if (kind < 0.12) return null;
		if (kind < 0.3) return pick(numbers);
		return Array.from({ length: 1 + Math.floor(next() * 4) }, () => pick(bits)).join('');
	};
	for (let run = 0; run < 4000; run++) {
		const height = 1 + Math.floor(next() * 4);
		const width = 1 + Math.floor(next() * 4);
		const table = checkTable(
			Array.from({ length: height }, () => Array.from({ length: width }, cell)),
			'T'
		);
		const typed = toTyped(table);
		assert.deepEqual(parseTyped(typed), table, JSON.stringify(typed));
		assert.equal(toTyped(parseTyped(typed)), typed);
	}
});

test('typed rows: what a person types by hand is read kindly', () => {
	// Digits with a zero in front and numbers too long to hold are text, not changed numbers.
	assert.deepEqual(parseTyped('Plz, Id\n01067, 12345678901234567890'), [
		['Plz', 'Id'],
		['01067', '12345678901234567890']
	]);
	assert.deepEqual(parseTyped('a, 0\nb, 0.5\nc, -0.25'), [
		['a', 0],
		['b', 0.5],
		['c', -0.25]
	]);
	// A code that looks like an exponent is text; only the way a number is written here is one.
	assert.deepEqual(
		parseTyped('Code, Count\n1E5, 3\n12E1, 5\n2e3, 1e-400\n1e21, 1e+21\n1.5e-7, x'),
		[
			['Code', 'Count'],
			['1E5', 3],
			['12E1', 5],
			['2e3', '1e-400'],
			['1e21', 1e21],
			[1.5e-7, 'x']
		]
	);
	// The separator is the one outside quotes.
	assert.deepEqual(parseTyped('"a; b", 1\n"c\td", 2'), [
		['a; b', 1],
		['c\td', 2]
	]);
	// A quote nobody closed is a character, and the rows after it stay rows.
	assert.deepEqual(parseTyped('Size, Count\n5" disk, 3\n"open, 4\nrest, 5'), [
		['Size', 'Count'],
		['5" disk', 3],
		['"open', 4],
		['rest', 5]
	]);
	// Room around a quoted value, and a quoted value over two lines.
	assert.deepEqual(parseTyped('  "a b"  , 1\n"two\nlines", 2'), [
		['a b', 1],
		['two\nlines', 2]
	]);
	// A quoted number is text.
	assert.deepEqual(parseTyped('"12", 12'), [['12', 12]]);
	// Only a whole value is quoted: with more behind the closing quote, the quotes are characters.
	assert.deepEqual(parseTyped('"Big" Co, 5\nsay "hi", 6'), [
		['"Big" Co', 5],
		['say "hi"', 6]
	]);
	// A quote nobody closed does not swallow the rows after it, whatever they hold.
	assert.deepEqual(
		parseTyped(
			'Quote, Votes\n"Less, but better", 12\n"Good design is honest, 9\n"Form follows function", 7'
		),
		[
			['Quote', 'Votes'],
			['Less, but better', 12],
			['"Good design is honest', 9],
			['Form follows function', 7]
		]
	);
	// Room between a closing quote and the separator belongs to neither.
	assert.deepEqual(parseTyped('"a" ; 1\n"b"   ; 2\n "c d" ;3'), [
		['a', 1],
		['b', 2],
		['c d', 3]
	]);
});

test('a card record: its kind decides what it must carry', () => {
	const base = { id: 'card:a', type: 'card', order: 'a0' };
	assert.deepEqual(
		checkRecord({ ...base, kind: 'bar', title: ' Visits ', data: { sheet: 'abc' }, junk: 1 }),
		{
			...base,
			kind: 'bar',
			title: 'Visits',
			width: 2,
			data: { sheet: 'abc' }
		}
	);
	assert.deepEqual(checkRecord({ ...base, kind: 'text', text: 'Hello', data: { rows: [] } }), {
		...base,
		kind: 'text',
		title: '',
		width: 1,
		text: 'Hello'
	});
	for (const bad of [
		null,
		{ ...base, type: 'cell' },
		{ ...base, id: 'x', kind: 'text' },
		{ ...base, order: '', kind: 'text' },
		{ ...base, kind: 'pie', data: { rows: [] } },
		{ ...base, kind: 'bar' },
		{ ...base, kind: 'text', width: 4 },
		{ ...base, kind: 'text', title: 'x'.repeat(DASHBOARD_LIMITS.title + 1) }
	]) {
		assert.equal(
			code(() => checkRecord(bad)),
			'card_invalid'
		);
	}
	// A card never holds rows of its own, not even a stored one.
	assert.equal(
		code(() => checkRecord({ ...base, kind: 'bar', data: { rows: VISITS } })),
		'card_rows_not_allowed'
	);
	assert.deepEqual(
		checkRecord({ ...base, kind: 'line', data: { connection: 'c1', sql: 'select 1' } }).data,
		{ connection: 'c1', sql: 'select 1' }
	);
	assert.equal(
		code(() => checkRecord({ ...base, kind: 'line', data: { what: 1 } })),
		'card_invalid'
	);
	// What arrives from the server and cannot be read is left out, not thrown.
	assert.equal(dashboardSync.read('{', 'card:a'), undefined);
	assert.equal(dashboardSync.read(JSON.stringify({ ...base, kind: 'text' }), 'card:b'), undefined);
	assert.equal(
		dashboardSync.read(JSON.stringify({ ...base, kind: 'text' }), 'card:a')?.kind,
		'text'
	);
});

test('a card reads a sheet or a query, and never keeps rows of its own', () => {
	const sheet = { sheet: 'abc', range: 'a1:c4' };
	const query = { connection: 'c1', sql: 'select month, visits from traffic' };
	const [bySheet, byQuery] = startRecords([
		{ kind: 'bar', data: sheet },
		{ kind: 'line', data: query }
	]);
	assert.deepEqual(bySheet.data, { sheet: 'abc', range: 'A1:C4' });
	assert.deepEqual(byQuery.data, query);

	// Rows sent by an agent, a file or a screen are refused, with the way to a sheet or a query.
	const refusal = (() => {
		try {
			startRecords([{ kind: 'stat', data: { rows: VISITS } }]);
		} catch (e) {
			return e as ArtifactError;
		}
	})();
	assert.equal(refusal?.code, 'card_rows_not_allowed');
	assert.match(refusal?.message ?? '', /sheet/);
	assert.match(refusal?.message ?? '', /connection/);
	assert.equal(
		code(() => applyDashboardOps([bySheet], { add: [{ kind: 'bar', data: { rows: VISITS } }] })),
		'card_rows_not_allowed'
	);
	assert.equal(
		code(() =>
			applyDashboardOps([bySheet], { update: [{ id: bySheet.id, data: { rows: VISITS } }] })
		),
		'card_rows_not_allowed'
	);
	// A query that would change the database is refused before it is kept.
	assert.equal(
		code(() => startRecords([{ kind: 'table', data: { connection: 'c1', sql: 'delete from t' } }])),
		'query_not_read_only'
	);

	// A card that read a sheet can be pointed at a query instead.
	const moved = applyDashboardOps([bySheet], { update: [{ id: bySheet.id, data: query }] }).put[0];
	assert.deepEqual(moved.data, query);
});

test('cards start in the order they are named', () => {
	const cards = startRecords([
		{ kind: 'stat', title: 'Visits', data: { connection: 'c1', sql: 'select * from traffic' } },
		{ kind: 'line', title: 'Trend', data: { sheet: 'abc', range: 'A1:C4' } },
		{ kind: 'text', title: 'Note', text: 'Read me' }
	]);
	assert.deepEqual(titles(cards), ['Visits', 'Trend', 'Note']);
	assert.deepEqual(
		cards.map((card) => card.width),
		[1, 2, 1]
	);
	assert.equal(new Set(cards.map((card) => card.id)).size, 3);
	assert.deepEqual(startRecords(undefined), []);
	assert.equal(
		code(() =>
			startRecords(Array.from({ length: DASHBOARD_LIMITS.cards + 1 }, () => ({ kind: 'text' })))
		),
		'artifact_too_large'
	);
	assert.equal(
		code(() => startRecords({})),
		'argument_invalid'
	);
});

test('an edit removes, updates, adds and reorders, and writes only what changes', () => {
	const cards = startRecords([
		{ kind: 'stat', title: 'A', data: { sheet: 'abc' } },
		{ kind: 'bar', title: 'B', data: { connection: 'c1', sql: 'select 1' } },
		{ kind: 'text', title: 'C', text: 'c' }
	]);
	const [a, b, c] = cards;

	// Nothing named, nothing written; an update that changes nothing writes nothing.
	assert.deepEqual(applyDashboardOps(cards, {}), { put: [], remove: [], added: [] });
	assert.deepEqual(applyDashboardOps(cards, { update: [{ id: a.id, title: 'A' }] }).put, []);

	const edit = applyDashboardOps(cards, {
		remove: [b.id],
		update: [{ id: a.id, title: 'A2', width: 3 }],
		add: [
			{ kind: 'text', title: 'First', text: '', after: null },
			{ kind: 'text', title: 'After A', after: a.id },
			{ kind: 'text', title: 'After A, second', after: a.id },
			{ kind: 'text', title: 'Last' }
		]
	});
	assert.deepEqual(edit.remove, [b.id]);
	assert.equal(edit.added.length, 4);
	const after = [...cards.filter((card) => card.id !== b.id && card.id !== a.id), ...edit.put];
	assert.deepEqual(titles(after), ['First', 'A2', 'After A', 'After A, second', 'C', 'Last']);
	// C was not named: it is not written.
	assert.ok(!edit.put.some((card) => card.id === c.id));

	// A new kind takes what goes with it.
	const asText = applyDashboardOps(cards, {
		update: [{ id: b.id, kind: 'text', text: 'now text' }]
	}).put[0];
	assert.deepEqual(
		[asText.kind, asText.text, asText.data, asText.width],
		['text', 'now text', undefined, 2]
	);
	assert.equal(
		code(() => applyDashboardOps(cards, { update: [{ id: c.id, kind: 'line' }] })),
		'card_invalid'
	);

	// A new order names every card once.
	const reordered = applyDashboardOps(cards, { order: [c.id, a.id, b.id] });
	const merged = cards.map((card) => reordered.put.find((p) => p.id === card.id) ?? card);
	assert.deepEqual(titles(merged), ['C', 'A', 'B']);
	assert.deepEqual(applyDashboardOps(cards, { order: [a.id, b.id, c.id] }).put, []);
	for (const order of [
		[a.id, b.id],
		[a.id, b.id, b.id],
		[a.id, b.id, 'card:nope']
	]) {
		assert.equal(
			code(() => applyDashboardOps(cards, { order })),
			'argument_invalid'
		);
	}

	assert.equal(
		code(() => applyDashboardOps(cards, { remove: ['card:nope'] })),
		'card_not_found'
	);
	assert.equal(
		code(() => applyDashboardOps(cards, { update: [{ id: 'card:nope', title: 'x' }] })),
		'card_not_found'
	);
	assert.equal(
		code(() => applyDashboardOps(cards, { add: [{ kind: 'text', after: 'card:nope' }] })),
		'card_not_found'
	);
	assert.equal(
		code(() => applyDashboardOps(cards, { add: 'no' })),
		'argument_invalid'
	);
	const many = startRecords(
		Array.from({ length: DASHBOARD_LIMITS.cards }, () => ({ kind: 'text' }))
	);
	assert.equal(
		code(() => applyDashboardOps(many, { add: [{ kind: 'text' }] })),
		'artifact_too_large'
	);
});

test('a card moves one place, and stays put at either end', () => {
	const cards = startRecords(['A', 'B', 'C'].map((title) => ({ kind: 'text', title })));
	const after = (id: string, by: -1 | 1) => {
		const moved = new Map(moveCard(cards, id, by).map((card) => [card.id, card]));
		return titles(cards.map((card) => moved.get(card.id) ?? card));
	};
	assert.deepEqual(after(cards[2].id, -1), ['A', 'C', 'B']);
	assert.deepEqual(after(cards[0].id, 1), ['B', 'A', 'C']);
	assert.deepEqual(after(cards[1].id, -1), ['B', 'A', 'C']);
	assert.deepEqual(moveCard(cards, cards[0].id, -1), []);
	assert.deepEqual(moveCard(cards, cards[2].id, 1), []);
	assert.deepEqual(moveCard(cards, 'card:nope', 1), []);
});

test('cards that share a place (two people added at once) still move, and take a card between them', () => {
	const [a, b, c] = startRecords(['A', 'B', 'C'].map((title) => ({ kind: 'text', title })));
	// B and C on one key: they sort by id.
	const tied = inOrder([a, b, { ...c, order: b.order }]);
	const apply = (writes: CardRecord[]) => {
		const moved = new Map(writes.map((card) => [card.id, card]));
		return titles([
			...tied.map((card) => moved.get(card.id) ?? card),
			...writes.filter((card) => !tied.some((one) => one.id === card.id))
		]);
	};
	const [, second, third] = tied;
	assert.deepEqual(apply(moveCard(tied, third.id, -1)), ['A', third.title, second.title]);
	assert.deepEqual(apply(moveCard(tied, a.id, 1)), [second.title, 'A', third.title]);
	// An agent's card behind the first of the two lands between them.
	const added = applyDashboardOps(tied, {
		add: [{ kind: 'text', title: 'New', after: second.id }]
	});
	assert.deepEqual(apply(added.put), ['A', second.title, 'New', third.title]);
});

test('what an agent reads, and how a card is named to it', () => {
	const cards = startRecords([
		{ kind: 'text', title: 'Note', text: 'Hi' },
		{ kind: 'bar', data: { sheet: 'abc' } }
	]);
	assert.deepEqual(readDashboard(cards), [
		{ id: cards[0].id, kind: 'text', title: 'Note', width: 1, text: 'Hi' },
		{ id: cards[1].id, kind: 'bar', title: '', width: 2, data: { sheet: 'abc' } }
	]);
	assert.equal(recordName(cards[0].id, cards), `card „Note“ (${cards[0].id})`);
	assert.equal(recordName(cards[1].id, cards), cards[1].id);
});

test('the file shows what each card showed and where it came from; opened, a card reads from there', () => {
	const query = { connection: 'c1', sql: 'select month, visits from traffic' };
	const cards = startRecords([
		{ kind: 'stat', title: 'Visits', data: query },
		{ kind: 'line', title: 'From a sheet', data: { sheet: 'abc', range: 'A1:C4' } },
		{ kind: 'bar', title: 'Sheet gone', data: { sheet: 'gone' } },
		{ kind: 'text', title: 'Note', text: 'Read me' }
	]);
	const tables = new Map([
		[cards[0].id, VISITS as never],
		[cards[1].id, VISITS as never]
	]);
	const file = toDashboardFile('Traffic', cards, tables);
	assert.equal(file.version, 2);
	assert.deepEqual(file.cards[0], {
		kind: 'stat',
		title: 'Visits',
		width: 1,
		rows: VISITS,
		from: query
	});
	assert.deepEqual(file.cards[1], {
		kind: 'line',
		title: 'From a sheet',
		width: 2,
		rows: VISITS,
		from: { sheet: 'abc', range: 'A1:C4' }
	});
	assert.deepEqual(file.cards[2].rows, []);

	// Read back, each card reads from where its numbers came from; the rows are not kept.
	const back = parseDashboardFile(JSON.parse(JSON.stringify(file)));
	assert.equal(back.title, 'Traffic');
	assert.deepEqual(back.cards, [
		{ kind: 'stat', title: 'Visits', width: 1, data: query },
		{ kind: 'line', title: 'From a sheet', width: 2, data: { sheet: 'abc', range: 'A1:C4' } },
		{ kind: 'bar', title: 'Sheet gone', width: 2, data: { sheet: 'gone' } },
		{ kind: 'text', title: 'Note', width: 1, text: 'Read me' }
	]);
	// A file of the first version reads too: a card that read a sheet follows it again.
	const first = { ...file, version: 1, cards: [file.cards[1]] };
	assert.deepEqual(parseDashboardFile(first).cards[0].data, { sheet: 'abc', range: 'A1:C4' });

	// A card with rows and nowhere they came from is refused as such.
	assert.equal(
		code(() =>
			parseDashboardFile({
				...file,
				cards: [{ kind: 'bar', title: 'Typed', width: 2, rows: VISITS }]
			})
		),
		'card_rows_not_allowed'
	);
	for (const bad of [
		null,
		{ format: 'tiles-sheet' },
		{ ...file, version: 99 },
		{ ...file, cards: 'x' },
		{ ...file, cards: [{ kind: 'pie' }] },
		{ ...file, cards: [{ kind: 'bar', from: { connection: 'c1', sql: 'drop table t' } }] }
	]) {
		assert.equal(
			code(() => parseDashboardFile(bad)),
			'file_invalid'
		);
	}
});

test('Import: a dashboard file opens as a dashboard, any other JSON is not its own', () => {
	const cards = startRecords([{ kind: 'text', title: 'Note', text: 'Read me' }]);
	const text = JSON.stringify(toDashboardFile('Traffic', cards));
	const opened = openDashboardFile({ name: 'Traffic.dashboard.json', text });
	assert.equal(opened?.title, 'Traffic');
	assert.deepEqual(
		opened?.records.map((record) => checkRecord(JSON.parse(record.json)).title),
		['Note']
	);
	assert.equal(openDashboardFile({ name: 'x.json', text: '{"format":"tiles-sheet"}' }), null);
	assert.equal(openDashboardFile({ name: 'x.json', text: '[1,2]' }), null);
	assert.equal(
		code(() => openDashboardFile({ name: 'x.json', text: '{' })),
		'file_invalid'
	);
});

test('search finds a dashboard by its titles and its text', () => {
	const [queried, linked, note] = startRecords([
		{ kind: 'stat', title: 'Visits', data: { connection: 'c1', sql: 'select * from traffic' } },
		{ kind: 'line', title: 'Trend', data: { sheet: 'abc' } },
		{ kind: 'text', title: 'Note', text: 'Read me' }
	]);
	// A query's words are its SQL: not what anyone searches for.
	assert.equal(dashboardText(queried), 'Visits');
	assert.equal(dashboardText(linked), 'Trend');
	assert.equal(dashboardText(note), 'Note Read me');
	assert.equal(dashboardText({ type: 'cell' }), '');
	assert.equal(dashboardText(null), '');
});

test('a sheet card can sum its rows up: checked as sent, worked out over the whole range', () => {
	const sales: Table = [
		['Date', 'Region', 'Amount'],
		['2026-01-15', 'EU', 1200],
		['2026-01-20', 'US', 300],
		['2026-02-03', 'EU', 1750],
		['15.02.2026', 'US', 500],
		['soon', 'EU', 99]
	];
	const byRegion = { aggregations: [{ fn: 'sum', field: 'Amount' }], groupBy: ['Region'] };
	assert.deepEqual(checkSource({ sheet: 'abc', aggregate: byRegion }, 's'), {
		sheet: 'abc',
		aggregate: byRegion
	});
	assert.deepEqual(aggregateTable(sales, byRegion as Aggregate), [
		['Region', 'Amount'],
		['EU', 3049],
		['US', 800]
	]);
	// By month: spans in time order, rows whose date says no day left out.
	assert.deepEqual(
		aggregateTable(sales, {
			aggregations: [{ fn: 'count', as: 'Sales' }],
			timeBucket: { field: 'Date', granularity: 'month', as: 'Month' }
		}),
		[
			['Month', 'Sales'],
			['2026-01', 2],
			['2026-02', 2]
		]
	);
	// One group and a span of time: a row per month and a column per region, for a chart.
	assert.deepEqual(
		aggregateTable(sales, {
			aggregations: [{ fn: 'sum', field: 'Amount' }],
			groupBy: ['Region'],
			timeBucket: { field: 'Date', granularity: 'month' }
		}),
		[
			['Date', 'EU', 'US'],
			['2026-01', 1200, 300],
			['2026-02', 1750, 500]
		]
	);
	// The largest first, cut to one; two aggregations of one column keep apart.
	assert.deepEqual(
		aggregateTable(sales, {
			aggregations: [
				{ fn: 'sum', field: 'Amount' },
				{ fn: 'max', field: 'Amount' }
			],
			groupBy: ['Region'],
			sorters: [{ field: 'sum_Amount', order: 'desc' }],
			limit: 1
		}),
		[
			['Region', 'sum_Amount', 'max_Amount'],
			['EU', 3049, 1750]
		]
	);
	assert.equal(
		code(() => aggregateTable(sales, { aggregations: [{ fn: 'sum', field: 'Price' }] })),
		'aggregate_column_missing'
	);
	for (const bad of [
		{},
		{ aggregations: [] },
		{ aggregations: [{ fn: 'median', field: 'Amount' }] },
		{ aggregations: [{ fn: 'sum' }] },
		{ aggregations: [{ fn: 'count' }], groupBy: 'Region' },
		{ aggregations: [{ fn: 'count' }], timeBucket: { field: 'Date', granularity: 'decade' } },
		{ aggregations: [{ fn: 'count' }], sorters: [{ field: 'count', order: 'up' }] },
		{ aggregations: [{ fn: 'count' }], limit: 0 },
		{ aggregations: [{ fn: 'count' }], limit: 501 }
	]) {
		assert.equal(
			code(() => checkSource({ sheet: 'abc', aggregate: bad }, 's')),
			'aggregate_invalid',
			JSON.stringify(bad)
		);
	}
});

test('a long sheet is summed up whole, before its table is cut to size', () => {
	const rows = [['Day', 'Visits'], ...Array.from({ length: 3000 }, (_, i) => [`d${i}`, 1])];
	const records = recordsFromRows(rows).map((record) => ({
		id: record.id,
		json: JSON.stringify(record)
	}));
	assert.ok(sheetTable(records).cut > 0);
	assert.deepEqual(
		sheetTable(records, undefined, { aggregations: [{ fn: 'sum', field: 'Visits', as: 'All' }] }),
		{ rows: [['All'], [3000]], cut: 0 }
	);
});
