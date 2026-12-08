import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	Editor,
	parseRange,
	readSheet,
	recordName,
	Sheet,
	type SheetRecord
} from '@klementine/svelte-sheet/core';
import { cellsOf, commentRange, onCells, standing } from '../src/lib/kinds/sheet/comments.ts';
import { csvFile, parseSheetFile, toSheetFile } from '../src/lib/kinds/sheet/file.ts';
import { ReadingEditor } from '../src/lib/kinds/sheet/reading.ts';
import { sheetShared } from '../src/lib/kinds/sheet/shared.ts';
import { sheetSync } from '../src/lib/kinds/sheet/sync-rules.ts';
import { sheetTable } from '../src/lib/kinds/sheet/table.ts';
import { RECORD_TYPES } from '../src/lib/kinds/records.ts';
import { recordText } from '../src/lib/kinds/text.ts';

/*
 * Rows and columns that are put in and taken out (the sheet's engine from 0.4.0), and the sheets
 * and comments that were made before they could be. A sheet is read in many places besides its
 * own screen: a dashboard's card, the agent's tools, a file, a shared copy, the search. Each of
 * them has to find a value where it stands now, and each has to read what an older version of
 * this app wrote.
 */

/** A sheet's records as the version before rows could be put in wrote them: cells by place. */
const OLDER: SheetRecord[] = [
	{ id: 'cell:A1', type: 'cell', input: 'Pie' },
	{ id: 'cell:B1', type: 'cell', input: 'Qty' },
	{ id: 'cell:A2', type: 'cell', input: 'Apple' },
	{ id: 'cell:B2', type: 'cell', input: '3' },
	{ id: 'cell:A3', type: 'cell', input: 'Pear' },
	{ id: 'cell:B3', type: 'cell', input: '4' },
	{ id: 'cell:B4', type: 'cell', input: '=SUM(B2:B3)' },
	{ id: 'col:B', type: 'col', width: 180 }
];
const stored = (records: readonly SheetRecord[]) =>
	records.map((record) => ({ id: record.id, json: JSON.stringify(record) }));
const range = (name: string) => parseRange(name)!;

/** The older sheet with an empty row put in under its headings. */
function withRowPutIn() {
	const sheet = new Sheet(OLDER);
	sheet.insertRows(1, 1);
	return sheet.store.snapshot();
}

test('a sheet an older version wrote reads as it did, everywhere it is read', () => {
	const records = stored(OLDER);
	// Every record passes the sync as it is.
	assert.deepEqual(
		records.map(({ id, json }) => sheetSync.read(json, id)),
		OLDER
	);
	assert.deepEqual(sheetTable(records).rows, [
		['Pie', 'Qty'],
		['Apple', 3],
		['Pear', 4],
		[null, 7]
	]);
	assert.deepEqual(toSheetFile('Pies', OLDER).cells, {
		A1: 'Pie',
		B1: 'Qty',
		A2: 'Apple',
		B2: 3,
		A3: 'Pear',
		B3: 4,
		B4: '=SUM(B2:B3)'
	});
});

test('a file of the older version is read, and the same sheet gives a file of today’s', () => {
	const older = { format: 'tiles-sheet', title: 'Pies', version: 1, cells: { A1: 'Pie', B2: 3 } };
	const read = parseSheetFile(older);
	assert.deepEqual(readSheet(new Sheet(read.records)).rows, [
		['Pie', null],
		[null, 3]
	]);
	assert.equal(toSheetFile('Pies', read.records).version, 2);
});

test('a row put in above a value: every reader finds the value where it stands now', () => {
	const records = withRowPutIn();
	const kept = stored(records);
	// The row that was put in is a record of its own, and the sync lets it through.
	const row = records.find((record) => record.type === 'row');
	assert.ok(row, 'a row that was put in has a record');
	assert.deepEqual(
		kept.map(({ id, json }) => sheetSync.read(json, id)),
		records
	);
	const moved = [
		['Pie', 'Qty'],
		[null, null],
		['Apple', 3],
		['Pear', 4],
		[null, 7]
	];
	// A dashboard's card and a chart read the table; a range names the sheet as it stands.
	assert.deepEqual(sheetTable(kept).rows, moved);
	assert.deepEqual(sheetTable(kept, 'A3:B3').rows, [['Apple', 3]]);
	// The agent's read, and a record named for it by where it stands.
	const sheet = new Sheet(records);
	assert.deepEqual(readSheet(sheet).values, moved);
	assert.equal(readSheet(sheet).rows[4][1], '=SUM(B3:B4)');
	assert.equal(recordName(sheet, 'cell:B2'), 'B3');
	// The file is the sheet by place, and reads back to the same sheet.
	const file = toSheetFile('Pies', records);
	assert.deepEqual(file.cells, {
		A1: 'Pie',
		B1: 'Qty',
		A3: 'Apple',
		B3: 3,
		A4: 'Pear',
		B4: 4,
		B5: '=SUM(B3:B4)'
	});
	assert.deepEqual(readSheet(new Sheet(parseSheetFile(file).records)).values, moved);
	// A CSV file opens with the mark that tells Excel it is UTF-8.
	assert.equal(
		csvFile(sheet),
		String.fromCharCode(0xfeff) + 'Pie,Qty\r\n,\r\nApple,3\r\nPear,4\r\n,7\r\n'
	);
	// A shared copy is that file.
	assert.deepEqual(
		JSON.parse(sheetShared.write({ title: 'Pies', records: kept })).cells,
		file.cells
	);
	// The search reads words record by record: where a row stands changes none of them.
	assert.deepEqual(kept.map(({ json }) => recordText('sheet', json)).filter(Boolean), [
		'Pie',
		'Qty',
		'Apple',
		'3',
		'Pear',
		'4'
	]);
});

test('a comment written before rows could be put in is found on its cells', () => {
	// It kept the cells' name as its detail, which is their id on a sheet nothing was moved in.
	const sheet = new Sheet(OLDER);
	assert.deepEqual(cellsOf(sheet, 'B2'), range('B2'));
	assert.deepEqual(cellsOf(sheet, 'B2:D8'), range('B2:D8'));
	// And a new one on an untouched sheet keeps the same: older windows read it too.
	assert.deepEqual(onCells(sheet, range('B2:D8')), {
		record: 'cell:B2',
		about: 'B2:D8',
		detail: 'B2:D8'
	});
	// A comment on the whole sheet, and a detail that names no cells, are on no cells.
	assert.equal(cellsOf(sheet, undefined), undefined);
	assert.equal(cellsOf(sheet, 'at:0.5,0.5'), undefined);
});

test('a comment stays on its cells when rows are put in and taken out', () => {
	const sheet = new Sheet(OLDER);
	const on = onCells(sheet, range('B2:B3'));
	sheet.insertRows(1, 1);
	assert.deepEqual(cellsOf(sheet, on.detail), range('B3:B4'));
	// One written now, on the cells that stand at B2:B3 after that, is on other cells.
	const later = onCells(sheet, range('B2:B3'));
	assert.notEqual(later.detail, on.detail);
	assert.equal(later.about, 'B2:B3');
	assert.deepEqual(cellsOf(sheet, later.detail), range('B2:B3'));
	// A row put in between a range's ends is taken in.
	sheet.insertRows(3, 1);
	assert.deepEqual(cellsOf(sheet, on.detail), range('B3:B5'));
	// Its rows taken out one by one: it reaches what is left, then it is on nothing.
	sheet.deleteRows(2, 1);
	assert.deepEqual(cellsOf(sheet, on.detail), range('B3:B4'));
	sheet.deleteRows(2, 2);
	assert.equal(cellsOf(sheet, on.detail), undefined);
});

test('an agent is told where a comment’s cells stand now', () => {
	const sheet = new Sheet(OLDER);
	const cells = onCells(sheet, range('B2:B3'));
	const gone = onCells(sheet, range('A4'));
	const comments = [
		{ n: 1, on: { kind: 'record' as const, ...cells } },
		{ n: 2, on: { kind: 'record' as const, ...gone } },
		{ n: 3, on: { kind: 'whole' as const } }
	];
	assert.deepEqual(standing(sheet, comments), comments);
	sheet.insertRows(0, 2);
	sheet.deleteRows(5, 1);
	assert.deepEqual(standing(sheet, comments), [
		{ n: 1, on: { kind: 'record', record: 'cell:B2', about: 'B2:B3', detail: 'B4:B5' } },
		// Its row was taken out: what it was called is left, and no cells.
		{ n: 2, on: { kind: 'record', record: 'cell:A4', about: 'A4' } },
		{ n: 3, on: { kind: 'whole' } }
	]);
});

test('a comment on whole rows or columns is on their cells as far as the sheet is used', () => {
	const editor = new Editor();
	editor.loadDocument(OLDER);
	editor.select({ row: 1, col: 0 });
	editor.selectRows(1);
	editor.selectRows(2, true);
	const asked = () =>
		commentRange({
			range: editor.range,
			whole: editor.whole.get(),
			used: editor.sheet.used(),
			anchor: editor.anchor.get()
		});
	assert.deepEqual(asked(), range('A2:B3'));
	editor.selectCols(3);
	// A column nothing is in yet: down to the last used row.
	assert.deepEqual(asked(), range('D1:D4'));
	editor.select({ row: 1, col: 1 });
	editor.select({ row: 2, col: 1 }, true);
	assert.deepEqual(asked(), range('B2:B3'));
});

test('a sheet that is only read takes no rows and columns either', () => {
	const editor = new ReadingEditor();
	editor.loadDocument(OLDER);
	const before = JSON.stringify(editor.store.snapshot());
	editor.selectRows(1);
	// The grid's own keys for whole rows: put in before, take out.
	editor.key({ key: '=', shift: false, mod: true, alt: true });
	editor.key({ key: '-', shift: false, mod: true, alt: true });
	editor.insertRows('above');
	editor.deleteRows();
	editor.moveRows(0);
	editor.selectCols(1);
	editor.key({ key: '=', shift: false, mod: true, alt: true });
	editor.insertCols('left');
	editor.deleteCols();
	editor.moveCols(0);
	assert.equal(JSON.stringify(editor.store.snapshot()), before);
	// The same keys on an editor that writes do put a row in: the test above means something.
	const writing = new Editor();
	writing.loadDocument(OLDER);
	writing.selectRows(1);
	writing.key({ key: '=', shift: false, mod: true, alt: true });
	assert.notEqual(JSON.stringify(writing.store.snapshot()), before);
});

test('the data layer keeps every type of record the engine writes', () => {
	// The engine's types, each named: this stops compiling when the library adds one.
	const types: Record<SheetRecord['type'], true> = { cell: true, col: true, row: true };
	assert.deepEqual(Object.keys(types).sort(), [...RECORD_TYPES.sheet].sort());
	// And what an editor really writes when rows and columns are put in, moved and taken out:
	// a type the data layer does not keep is refused there, and the change is never saved.
	const editor = new Editor();
	editor.loadDocument(OLDER);
	editor.selectRows(1);
	editor.insertRows('above');
	editor.selectRows(3);
	editor.deleteRows();
	editor.selectRows(0);
	editor.moveRows(3);
	editor.selectCols(0);
	editor.insertCols('left');
	editor.selectCols(2);
	editor.deleteCols();
	const written = new Set(editor.store.snapshot().map((record) => record.type));
	assert.deepEqual([...written].sort(), ['cell', 'col', 'row']);
	for (const type of written) assert.ok(RECORD_TYPES.sheet.includes(type), type);
});
