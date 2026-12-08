import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	applySheetOps,
	cellName,
	checkRecord,
	colIndex,
	colName,
	createEvaluator,
	DEFAULT_WIDTH,
	fromEditText,
	fromInput,
	isError,
	MAX_CELL_TEXT,
	parseCell,
	parseCsv,
	parseInput,
	parseRange,
	rangeName,
	readSheet,
	recordName,
	Sheet,
	SheetError,
	sheetErrors,
	shiftFormula,
	show,
	toCsv,
	toEditText,
	toInput,
	toSheetFile as toEngineFile,
	type SheetErrorCode,
	type SheetRecord
} from '@klementine/svelte-sheet/core';
import { LIMITS } from '../src/lib/errors.ts';
import { asArtifactErrors } from '../src/lib/kinds/sheet/errors.ts';
import { parseSheetFile, toSheetFile } from '../src/lib/kinds/sheet/file.ts';
import { openSheetFile } from '../src/lib/kinds/sheet/open.ts';
import { sheetSync } from '../src/lib/kinds/sheet/sync-rules.ts';
import { sheetTable } from '../src/lib/kinds/sheet/table.ts';
import { changedSince } from '../src/lib/live/conflict.ts';
import { ArtifactError } from '../src/lib/live/error.ts';
import { LiveSync, type RecordInput, type ServerState } from '../src/lib/live/sync.ts';

/*
 * The sheet, checked against what a spreadsheet does (the reference is Google Sheets), not
 * against how the code is written. The formula engine has its own tests beside this file; these
 * are the cases a person would notice.
 */

const code = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		// The engine refuses with its own error class; at the kind's edges it is this app's.
		return e instanceof ArtifactError || e instanceof SheetError
			? e.code
			: `not a sheet's error: ${String(e)}`;
	}
	return 'no error';
};

/** A sheet from `{ A1: '1', B1: '=A1+1' }`; the function it returns says what a cell shows. */
function calc(cells: Record<string, string>) {
	const inputs = new Map<string, string>();
	for (const [name, input] of Object.entries(cells)) {
		const pos = parseCell(name)!;
		inputs.set(`${pos.row},${pos.col}`, input);
	}
	const evaluator = createEvaluator((row, col) => inputs.get(`${row},${col}`) ?? '');
	return (name: string) => {
		const pos = parseCell(name)!;
		const value = evaluator.value(pos.row, pos.col);
		return isError(value) ? value.error : value;
	};
}

/** What one formula shows, on a sheet with `cells`. */
const one = (formula: string, cells: Record<string, string> = {}) =>
	calc({ ...cells, Z99: formula })('Z99');

// ── Addresses ─────────────────────────────────────────────────────────────────────────────

test('columns and cells have the names a spreadsheet gives them', () => {
	assert.deepEqual(
		[colName(0), colName(25), colName(26), colName(51), colName(701)],
		['A', 'Z', 'AA', 'AZ', 'ZZ']
	);
	assert.deepEqual(
		[colIndex('a'), colIndex('AZ'), colIndex('BA'), colIndex('zz'), colIndex('AAA'), colIndex('1')],
		[0, 51, 52, 701, undefined, undefined]
	);
	assert.equal(cellName({ row: 2, col: 1 }), 'B3');
	assert.deepEqual(parseCell('$B$3'), { row: 2, col: 1 });
	assert.deepEqual(parseCell('az1000'), { row: 999, col: 51 });
	assert.deepEqual(parseCell('zz100000'), { row: 99_999, col: 701 });
	for (const out of ['A0', 'A100001', 'AAA1', 'A', '1', ''])
		assert.equal(parseCell(out), undefined, out);
	assert.deepEqual(parseRange('C3:A1'), { top: 0, left: 0, bottom: 2, right: 2 });
	assert.equal(rangeName({ top: 0, left: 0, bottom: 2, right: 2 }), 'A1:C3');
	assert.deepEqual(parseRange('B2'), { top: 1, left: 1, bottom: 1, right: 1 });
	assert.equal(rangeName({ top: 1, left: 1, bottom: 1, right: 1 }), 'B2');
	assert.equal(parseRange('A1:'), undefined);
});

// ── What is typed ─────────────────────────────────────────────────────────────────────────

test('what is typed is read as a number, a truth value or text', () => {
	assert.equal(parseInput(''), null);
	assert.equal(parseInput('   '), null);
	assert.equal(parseInput('12'), 12);
	assert.equal(parseInput('-3.5'), -3.5);
	assert.equal(parseInput('.5'), 0.5);
	assert.equal(parseInput('1e3'), 1000);
	assert.equal(parseInput('12%'), 0.12);
	assert.equal(parseInput('TRUE'), true);
	assert.equal(parseInput('false'), false);
	assert.equal(parseInput("'0123"), '0123');
	assert.equal(parseInput('1,5'), '1,5');
	assert.equal(parseInput('12 apples'), '12 apples');
});

// ── Formulas ──────────────────────────────────────────────────────────────────────────────

test('arithmetic follows the usual order, and a minus sign binds before a power', () => {
	assert.equal(one('=1+2*3'), 7);
	assert.equal(one('=(1+2)*3'), 9);
	assert.equal(one('=7-2-1'), 4);
	assert.equal(one('=10/4'), 2.5);
	assert.equal(one('=2^3^2'), 64);
	assert.equal(one('=-2^2'), 4);
	assert.equal(one('=2*-3'), -6);
	assert.equal(one('=2^-1'), 0.5);
	assert.equal(one('=50%'), 0.5);
	assert.equal(one('= 1 + 2 '), 3);
});

test('0.1 + 0.2 is 0.3, as a person expects', () => {
	assert.equal(one('=0.1+0.2'), 0.3);
	assert.equal(one('=0.1+0.2=0.3'), true);
	assert.equal(one('=1/3*3'), 1);
});

test('text joins and compares without regard to case', () => {
	assert.equal(one('="a"&"b"'), 'ab');
	assert.equal(one('=1&2'), '12');
	assert.equal(one('="say ""hi"""'), 'say "hi"');
	assert.equal(one('="a"="A"'), true);
	assert.equal(one('=1<2'), true);
	assert.equal(one('=2<>2'), false);
	assert.equal(one('="x">1'), true);
});

test('an empty cell counts as nothing: 0 in sums, empty text in joins', () => {
	assert.equal(one('=A1+1'), 1);
	assert.equal(one('=A1=0'), true);
	assert.equal(one('=A1=""'), true);
	assert.equal(one('=A1&"x"'), 'x');
});

test('words in arithmetic are an error, words that are numbers are not', () => {
	assert.equal(one('=A1+1', { A1: 'abc' }), '#VALUE!');
	assert.equal(one('=A1+1', { A1: "'5" }), 6);
	assert.equal(one('=TRUE+1'), 2);
});

test('references read cells, in any case, with or without dollar signs', () => {
	assert.equal(one('=$A$1+A$1+$A1', { A1: '2' }), 6);
	assert.equal(one('=a1+1', { A1: '2' }), 3);
	assert.equal(one('=sum(a1:a2)', { A1: '2', A2: '3' }), 5);
	assert.equal(one('=SUM(1;2)'), 3);
});

test('what cannot be worked out says why', () => {
	assert.equal(one('=1/0'), '#DIV/0!');
	assert.equal(one('=NOPE(1)'), '#NAME?');
	assert.equal(one('=1+'), '#ERROR!');
	assert.equal(one('=ABS()'), '#N/A');
	assert.equal(one('=SQRT(-1)'), '#NUM!');
	assert.equal(one('=#REF!+1'), '#REF!');
	assert.equal(one('=A1:A3'), '#VALUE!');
	assert.equal(one('=A1:A3+1'), '#VALUE!');
});

test('a range counts only its numbers; a value written out is taken as a number or refused', () => {
	const cells = { A1: '1', A2: 'x', A3: '', A4: 'TRUE', A5: '4' };
	assert.equal(one('=SUM(A1:A5)', cells), 5);
	assert.equal(one('=COUNT(A1:A5)', cells), 2);
	assert.equal(one('=COUNTA(A1:A5)', cells), 4);
	assert.equal(one('=AVERAGE(A1:A5)', cells), 2.5);
	assert.equal(one('=MAX(A1:A5)', cells), 4);
	assert.equal(one('=MIN(A1:A5)', cells), 1);
	assert.equal(one('=MEDIAN(A1:A5)', cells), 2.5);
	assert.equal(one('=PRODUCT(A1:A5)', cells), 4);
	assert.equal(one('=SUM(A1:A5, 10, "5")', cells), 20);
	assert.equal(one('=SUM("abc")'), '#VALUE!');
	assert.equal(one('=AVERAGE(C1:C3)'), '#DIV/0!');
	assert.equal(one('=SUM(A1:A2)', { A1: '=1/0', A2: '1' }), '#DIV/0!');
});

test('IF and IFERROR only work out the branch they take', () => {
	assert.equal(one('=IF(TRUE, 1, 1/0)'), 1);
	assert.equal(one('=IF(FALSE, 1/0, 2)'), 2);
	assert.equal(one('=IF(1/0, 1, 2)'), '#DIV/0!');
	assert.equal(one('=IF(FALSE, 1)'), false);
	assert.equal(one('=IF(A1>10, "big", "small")', { A1: '12' }), 'big');
	assert.equal(one('=IFERROR(1/0, "x")'), 'x');
	assert.equal(one('=IFERROR(5, 1/0)'), 5);
	assert.equal(one('=AND(TRUE, 1)'), true);
	assert.equal(one('=OR(FALSE, 0)'), false);
	assert.equal(one('=NOT(TRUE)'), false);
});

test('rounding goes away from zero at the half, on either side of the point', () => {
	assert.equal(one('=ROUND(2.5)'), 3);
	assert.equal(one('=ROUND(-2.5)'), -3);
	assert.equal(one('=ROUND(1234.567, -2)'), 1200);
	assert.equal(one('=ROUND(1234.567, 2)'), 1234.57);
	assert.equal(one('=ROUNDUP(1.21, 1)'), 1.3);
	assert.equal(one('=ROUNDDOWN(-1.29, 1)'), -1.2);
	assert.equal(one('=INT(-1.5)'), -2);
	assert.equal(one('=MOD(-1, 3)'), 2);
	assert.equal(one('=MOD(5, 0)'), '#DIV/0!');
	assert.equal(one('=POWER(2, 10)'), 1024);
	assert.equal(one('=ABS(-3)'), 3);
});

test('the text functions cut and change words', () => {
	assert.equal(one('=LEN("héllo")'), 5);
	assert.equal(one('=UPPER("a")&LOWER("B")'), 'Ab');
	assert.equal(one('=TRIM("  a   b ")'), 'a b');
	assert.equal(one('=LEFT("hello", 2)'), 'he');
	assert.equal(one('=RIGHT("hello")'), 'o');
	assert.equal(one('=MID("hello", 2, 3)'), 'ell');
	assert.equal(one('=CONCAT("a", 1, TRUE)'), 'a1TRUE');
});

test('SUMIF, COUNTIF and AVERAGEIF pick by a condition', () => {
	const cells = { A1: '1', A2: '6', A3: '8', A4: 'x', B1: '10', B2: '20', B3: '30', B4: '40' };
	assert.equal(one('=SUMIF(A1:A4, ">5")', cells), 14);
	assert.equal(one('=SUMIF(A1:A4, ">5", B1:B4)', cells), 50);
	assert.equal(one('=COUNTIF(A1:A4, "X")', cells), 1);
	assert.equal(one('=COUNTIF(A1:A4, 6)', cells), 1);
	assert.equal(one('=AVERAGEIF(A1:A4, "<5")', cells), 1);
	assert.equal(one('=AVERAGEIF(A1:A4, ">100")', cells), '#DIV/0!');
});

test('a cell that leads back to itself says so, and so does what depends on it', () => {
	assert.equal(calc({ A1: '=A1' })('A1'), '#CYCLE!');
	const pair = calc({ A1: '=B1', B1: '=A1+1', C1: '=A1+1', D1: '=5' });
	assert.equal(pair('A1'), '#CYCLE!');
	assert.equal(pair('B1'), '#CYCLE!');
	assert.equal(pair('C1'), '#CYCLE!');
	assert.equal(pair('D1'), 5);
	assert.equal(calc({ A1: '=SUM(A1:A3)' })('A1'), '#CYCLE!');
});

test('a running total down a thousand rows works out, asked from the bottom', () => {
	const cells: Record<string, string> = { B1: '=A1' };
	for (let row = 1; row <= 1000; row++) cells[`A${row}`] = '1';
	for (let row = 2; row <= 1000; row++) cells[`B${row}`] = `=B${row - 1}+A${row}`;
	const sheet = calc(cells);
	assert.equal(sheet('B1000'), 1000);
	assert.equal(sheet('B500'), 500);
	assert.equal(one('=SUM(A1:A1000)', cells), 1000);
});

test('a copied formula moves its references, except the ones held with a dollar sign', () => {
	assert.equal(shiftFormula('=A1+$B$2', 1, 1), '=B2+$B$2');
	assert.equal(shiftFormula('=A1+B$2+$C3+$D$4', 2, 1), '=B3+C$2+$C5+$D$4');
	assert.equal(shiftFormula('=SUM(A1:A3)', 0, 1), '=SUM(B1:B3)');
	assert.equal(shiftFormula('=sum(a1:b2)', 1, 1), '=sum(B2:C3)');
	assert.equal(shiftFormula('="A1"&A1', 1, 0), '="A1"&A2');
	assert.equal(shiftFormula('=A1', -1, 0), '=#REF!');
	assert.equal(shiftFormula('=SUM(A1:B2)', -1, 0), '=SUM(#REF!)');
	assert.equal(shiftFormula('=ZZ1', 0, 1), '=#REF!');
	assert.equal(shiftFormula('=A100000', 1, 0), '=#REF!');
	assert.equal(shiftFormula('hello A1', 1, 1), 'hello A1');
	assert.equal(shiftFormula('12', 1, 1), '12');
});

// ── The sheet ─────────────────────────────────────────────────────────────────────────────

test('a cell with nothing in it is no record, and the same again is no change', () => {
	const sheet = new Sheet();
	let changes = 0;
	sheet.store.listen(() => changes++);
	sheet.setInput(0, 0, 'Hello');
	sheet.setInput(0, 0, 'Hello');
	assert.equal(changes, 1);
	sheet.setInput(1, 1, '');
	assert.equal(changes, 1);
	sheet.setInput(0, 0, '');
	assert.equal(sheet.cells().length, 0);
	assert.equal(changes, 2);
});

test('a style stays when the words go, and goes when it is put back to the usual', () => {
	const sheet = new Sheet();
	const a1 = { top: 0, left: 0, bottom: 0, right: 0 };
	sheet.setInput(0, 0, '12');
	sheet.setStyle(a1, { bold: true });
	sheet.setStyle(a1, { format: 'eur', decimals: 0 });
	assert.deepEqual(sheet.style(0, 0), { bold: true, format: 'eur', decimals: 0 });
	sheet.clearInputs(a1);
	assert.equal(sheet.input(0, 0), '');
	assert.deepEqual(sheet.style(0, 0), { bold: true, format: 'eur', decimals: 0 });
	sheet.setStyle(a1, { bold: null, format: null, decimals: null });
	assert.equal(sheet.cells().length, 0);
	// A whole range takes a style, empty cells too; clearing takes everything away.
	const block = { top: 0, left: 0, bottom: 1, right: 1 };
	sheet.setStyle(block, { italic: true });
	assert.equal(sheet.cells().length, 4);
	sheet.clear(block);
	assert.equal(sheet.cells().length, 0);
});

test('two entries undo as two steps', () => {
	const sheet = new Sheet();
	sheet.history.mark();
	sheet.setInput(0, 0, '1');
	sheet.history.mark();
	sheet.setInput(0, 1, '2');
	sheet.history.mark();
	sheet.history.undo();
	assert.deepEqual([sheet.input(0, 0), sheet.input(0, 1)], ['1', '']);
	sheet.history.undo();
	assert.deepEqual([sheet.input(0, 0), sheet.input(0, 1)], ['', '']);
	sheet.history.redo();
	assert.deepEqual([sheet.input(0, 0), sheet.input(0, 1)], ['1', '']);
});

test('the used part is the box around what is typed, and the sheet has an edge', () => {
	const sheet = new Sheet();
	assert.equal(sheet.used(), null);
	sheet.setInput(1, 1, 'x');
	sheet.setInput(4, 3, 'y');
	sheet.setStyle({ top: 9, left: 9, bottom: 9, right: 9 }, { bold: true });
	assert.deepEqual(sheet.used(), { top: 1, left: 1, bottom: 4, right: 3 });
	assert.equal(
		code(() => sheet.setInput(100_000, 0, 'x')),
		'cell_invalid'
	);
	assert.equal(
		code(() => sheet.setInput(0, 702, 'x')),
		'cell_invalid'
	);
	assert.equal(
		code(() => sheet.setInput(0, 0, 'x'.repeat(5001))),
		'cell_invalid'
	);
});

test('a column is as wide as it was made, within limits, or the usual', () => {
	const sheet = new Sheet();
	assert.equal(sheet.width(1), DEFAULT_WIDTH);
	sheet.setWidth(1, 200);
	assert.equal(sheet.width(1), 200);
	sheet.setWidth(1, 5000);
	assert.equal(sheet.width(1), 640);
	sheet.setWidth(1, null);
	assert.equal(sheet.width(1), DEFAULT_WIDTH);
	assert.equal(sheet.store.snapshot().length, 0);
});

test('the sheet works its formulas out from what is typed now', () => {
	const sheet = new Sheet();
	sheet.setInputs(0, 0, [
		['2', '=A1*3'],
		[undefined, '=SUM(A1:B1)']
	]);
	const values = sheet.evaluator();
	assert.equal(values.value(0, 1), 6);
	assert.equal(values.value(1, 1), 8);
	sheet.setInput(0, 0, '10');
	assert.equal(sheet.evaluator().value(1, 1), 40);
});

// ── What an agent does ────────────────────────────────────────────────────────────────────

test('an agent writes a table and reads back what is typed and what it shows', () => {
	const sheet = new Sheet();
	const result = applySheetOps(sheet, {
		write: [
			{
				at: 'B2',
				rows: [
					['Channel', 'Units', 'Plan'],
					['Website', 21000, '=C3*1.1'],
					['Email', null, true]
				]
			}
		],
		format: [
			{ range: 'B2:D2', bold: true },
			{ range: 'D3', format: 'number', decimals: 0 }
		],
		widths: { B: 180 }
	});
	assert.equal(result.remove.length, 0);
	assert.equal(result.put.length, 9);
	const read = readSheet(sheet);
	assert.equal(read.range, 'B2:D4');
	assert.deepEqual(read.rows, [
		['Channel', 'Units', 'Plan'],
		['Website', 21000, '=C3*1.1'],
		['Email', null, true]
	]);
	assert.deepEqual(read.values, [
		['Channel', 'Units', 'Plan'],
		['Website', 21000, 23100],
		['Email', null, true]
	]);
	assert.deepEqual(readSheet(sheet, { top: 2, left: 2, bottom: 2, right: 3 }).rows, [
		[21000, '=C3*1.1']
	]);
	assert.deepEqual(sheet.style(1, 1), { bold: true });
	assert.equal(sheet.width(1), 180);
	assert.deepEqual(readSheet(new Sheet()), { range: null, rows: [], values: [] });
});

test('an edit says what it changed, and writing the same again changes nothing', () => {
	const sheet = new Sheet();
	applySheetOps(sheet, { write: [{ at: 'A1', rows: [[1, 2, 3]] }] });
	const again = applySheetOps(sheet, { write: [{ at: 'A1', rows: [[1, 2, 3]] }] });
	assert.deepEqual(again, { put: [], remove: [] });
	const edit = applySheetOps(sheet, {
		clear: ['A1:B1'],
		write: [{ at: 'B1', rows: [[20]] }],
		format: [{ range: 'C1', italic: true }]
	});
	assert.deepEqual(edit.remove, [sheet.cellId(0, 0)]);
	assert.deepEqual(edit.put.map((r) => r.id).sort(), [sheet.cellId(0, 1), sheet.cellId(0, 2)]);
	// The cells an edit writes over that changed since the agent read are named as cells.
	const revs = new Map([
		[sheet.cellId(0, 0), 2],
		[sheet.cellId(0, 1), 9],
		[sheet.cellId(0, 2), 3]
	]);
	assert.deepEqual(
		changedSince(edit, revs, 5).map((id) => recordName(sheet, id)),
		['B1']
	);
	assert.equal(recordName(sheet, 'col:B'), 'column B');
});

test('what an agent gets wrong is refused with a code', () => {
	const run = (ops: Record<string, unknown>) => code(() => applySheetOps(new Sheet(), ops));
	assert.equal(run({ write: 'everything' }), 'cell_invalid');
	assert.equal(run({ write: [{ at: 'A0', rows: [[1]] }] }), 'cell_invalid');
	assert.equal(run({ write: [{ at: 'A1', rows: [1, 2] }] }), 'cell_invalid');
	assert.equal(run({ write: [{ at: 'A1', rows: [[{ nested: true }]] }] }), 'cell_invalid');
	assert.equal(run({ write: [{ at: 'ZZ1', rows: [[1, 2]] }] }), 'cell_invalid');
	assert.equal(run({ write: [{ at: 'A100000', rows: [[1], [2]] }] }), 'cell_invalid');
	assert.equal(run({ clear: ['A1:'] }), 'range_invalid');
	assert.equal(run({ format: [{ range: 'A1', format: 'pounds' }] }), 'cell_invalid');
	assert.equal(run({ format: [{ range: 'A1', colour: 'red' }] }), 'cell_invalid');
	assert.equal(run({ format: [{ range: 'nowhere', bold: true }] }), 'range_invalid');
	assert.equal(run({ widths: { AAA: 100 } }), 'cell_invalid');
});

test('the cells that show an error are listed for the agent', () => {
	const sheet = new Sheet();
	applySheetOps(sheet, {
		write: [
			{
				at: 'A1',
				rows: [
					[1, '=A1/0'],
					['=NOPE()', '=A1+1']
				]
			}
		]
	});
	assert.deepEqual(sheetErrors(sheet), [
		{ cell: 'B1', error: '#DIV/0!' },
		{ cell: 'A2', error: '#NAME?' }
	]);
});

// ── The file and CSV ──────────────────────────────────────────────────────────────────────

test('a typed value goes into a cell and comes back the same', () => {
	for (const value of [
		12,
		-3.5,
		0,
		true,
		false,
		'Text',
		'=A1+1',
		'12%',
		"'0123",
		'1e3',
		'true',
		''
	]) {
		const back = fromInput(toInput(value, 'test'));
		assert.equal(back, value === '' ? null : value, String(value));
	}
	assert.equal(toInput(null, 'test'), '');
	assert.equal(toInput(1e-7, 'test'), '0.0000001');
	assert.equal(
		code(() => toInput(1e21, 'test')),
		'cell_invalid'
	);
	assert.equal(
		code(() => toInput(Number.NaN, 'test')),
		'cell_invalid'
	);
	assert.equal(
		code(() => toInput({}, 'test')),
		'cell_invalid'
	);
});

test('a sheet survives the trip into a file and back', () => {
	const sheet = new Sheet();
	applySheetOps(sheet, {
		write: [
			{
				at: 'A1',
				rows: [
					['Channel', 'Units'],
					['Website', 21000],
					['Total', '=SUM(B2:B2)']
				]
			}
		],
		format: [
			{ range: 'A1:B1', bold: true },
			{ range: 'B3', format: 'eur' },
			{ range: 'D4', italic: true }
		],
		widths: { A: 180 }
	});
	const file = toSheetFile('Pre-orders', sheet.store.snapshot());
	assert.equal(file.format, 'tiles-sheet');
	assert.deepEqual(Object.keys(file.cells), ['A1', 'B1', 'A2', 'B2', 'A3', 'B3', 'D4']);
	assert.deepEqual(file.cells.A1, { input: 'Channel', style: { bold: true } });
	assert.equal(file.cells.B2, 21000);
	assert.deepEqual(file.cells.B3, { input: '=SUM(B2:B2)', style: { format: 'eur' } });
	assert.deepEqual(file.cells.D4, { input: '', style: { italic: true } });
	assert.deepEqual(file.columns, { A: { width: 180 } });
	const back = parseSheetFile(JSON.stringify(file));
	assert.equal(back.title, 'Pre-orders');
	const byId = (a: SheetRecord, b: SheetRecord) => (a.id < b.id ? -1 : 1);
	assert.deepEqual([...back.records].sort(byId), sheet.store.snapshot().sort(byId));
	assert.deepEqual(toSheetFile('Pre-orders', back.records), file);
});

test('a file that is not a sheet, or holds a broken cell, is refused', () => {
	const file = { format: 'tiles-sheet', title: 'x', version: 1, cells: { A1: 1 } };
	assert.equal(parseSheetFile(file).records.length, 1);
	assert.equal(
		code(() => parseSheetFile('not json')),
		'file_invalid'
	);
	assert.equal(
		code(() => parseSheetFile({ ...file, format: 'tiles-board' })),
		'file_invalid'
	);
	// A file of the version every sheet downloaded so far carries, and of today's, is read; one
	// of a version this app does not know yet is refused.
	assert.equal(parseSheetFile({ ...file, version: 2 }).records.length, 1);
	assert.equal(
		code(() => parseSheetFile({ ...file, version: 3 })),
		'file_invalid'
	);
	assert.equal(
		code(() => parseSheetFile({ ...file, cells: [] })),
		'file_invalid'
	);
	assert.equal(
		code(() => parseSheetFile({ ...file, cells: { A0: 1 } })),
		'cell_invalid'
	);
	assert.equal(
		code(() => parseSheetFile({ ...file, cells: { a1: 1 } })),
		'cell_invalid'
	);
	assert.equal(
		code(() => parseSheetFile({ ...file, cells: { A1: { input: 1, style: { bold: 'yes' } } } })),
		'cell_invalid'
	);
	assert.equal(
		code(() => parseSheetFile({ ...file, columns: { A: { width: 5 } } })),
		'cell_invalid'
	);
	assert.equal(
		code(() => checkRecord({ id: 'cell:B3', type: 'cell', input: 5 })),
		'cell_invalid'
	);
	assert.equal(
		code(() => checkRecord({ id: 'cell:b3', type: 'cell', input: 'x' })),
		'cell_invalid'
	);
	assert.equal(
		code(() => checkRecord({ id: 'shape:1', type: 'shape' })),
		'cell_invalid'
	);
});

test('CSV carries the values, and never a formula another program would run', () => {
	const sheet = new Sheet();
	applySheetOps(sheet, {
		write: [
			{
				at: 'A1',
				rows: [
					['Name', 'Units', 'Note'],
					['Pie, large', 3, 'He said "yes"'],
					["'=1+1", -5, "'-abc"],
					['Total', '=SUM(B2:B3)', '=1/0'],
					[true, null, '@home']
				]
			}
		]
	});
	assert.equal(
		toCsv(sheet),
		[
			'Name,Units,Note',
			'"Pie, large",3,"He said ""yes"""',
			"'=1+1,-5,'-abc",
			'Total,-2,#DIV/0!',
			"TRUE,,'@home",
			''
		].join('\r\n')
	);
	assert.equal(toCsv(new Sheet()), '');
});

test('CSV is read with its quotes, commas and line breaks', () => {
	assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [
		['a', 'b'],
		['1', '2']
	]);
	assert.deepEqual(parseCsv('"x, y","say ""hi""",z\n"two\nlines",,'), [
		['x, y', 'say "hi"', 'z'],
		['two\nlines', '', '']
	]);
	assert.deepEqual(parseCsv(String.fromCharCode(0xfeff) + 'a,b'), [['a', 'b']]);
	assert.deepEqual(parseCsv(''), []);
	assert.deepEqual(parseCsv('one'), [['one']]);
	assert.equal(
		code(() => parseCsv('x\n'.repeat(100_001))),
		'file_invalid'
	);
});

// ── On the screen ─────────────────────────────────────────────────────────────────────────

test('a value is shown the way its kind and its format say, in the reader’s language', () => {
	assert.deepEqual(show(one('=0.1+0.2'), '=0.1+0.2', undefined, 'en'), {
		text: '0.3',
		align: 'right',
		kind: 'number'
	});
	assert.equal(show(1234.5, '1234.5', undefined, 'en').text, '1234.5');
	assert.equal(show(1234.5, '1234.5', undefined, 'de').text, '1234,5');
	assert.equal(show(1234.5, '1234.5', { format: 'number' }, 'en').text, '1,234.50');
	assert.equal(show(1234.5, '1234.5', { format: 'number' }, 'de').text, '1.234,50');
	assert.equal(show(1234.5, '1234.5', { format: 'number', decimals: 0 }, 'en').text, '1,235');
	assert.equal(show(0.125, '=1/8', { format: 'percent', decimals: 1 }, 'en').text, '12.5%');
	assert.equal(show(0.12, '12%', undefined, 'en').text, '12%');
	assert.equal(show(12, '12', { format: 'eur' }, 'en').text, '€12.00');
	assert.equal(show(12, '12', { decimals: 3 }, 'en').text, '12.000');
	assert.deepEqual(show('Words', 'Words', undefined, 'en'), {
		text: 'Words',
		align: 'left',
		kind: 'text'
	});
	assert.deepEqual(show(true, 'TRUE', undefined, 'en'), {
		text: 'TRUE',
		align: 'center',
		kind: 'boolean'
	});
	assert.deepEqual(show({ error: '#DIV/0!' }, '=1/0', undefined, 'en'), {
		text: '#DIV/0!',
		align: 'center',
		kind: 'error'
	});
	assert.deepEqual(show(null, '', undefined, 'en'), { text: '', align: 'left', kind: 'blank' });
	assert.equal(show(5, '5', { align: 'left' }, 'en').align, 'left');
});

test('a number is typed the reader’s way and kept one way', () => {
	assert.equal(toEditText('12.5', 'de'), '12,5');
	assert.equal(toEditText('12.5', 'en'), '12.5');
	assert.equal(toEditText('=A1*1.5', 'de'), '=A1*1.5');
	assert.equal(fromEditText('12,5', 'de'), '12.5');
	assert.equal(fromEditText('12,5%', 'de'), '12.5%');
	assert.equal(fromEditText('12,5', 'en'), '12,5');
	assert.equal(fromEditText(' 12 ', 'en'), '12');
	assert.equal(fromEditText(' hello ', 'en'), ' hello ');
	assert.equal(fromEditText('=A1 + 1', 'de'), '=A1 + 1');
});

// ── Two people ────────────────────────────────────────────────────────────────────────────

/** A made-up server: one sheet, last write wins per record, as convex/lib/live.ts does it. */
class Server {
	rev = 0;
	rows = new Map<string, { json: string; rev: number }>();
	write(put: RecordInput[], remove: string[]): number {
		this.rev++;
		for (const id of remove) this.rows.delete(id);
		for (const r of put) this.rows.set(r.id, { json: r.json, rev: this.rev });
		return this.rev;
	}
	state(): ServerState {
		return { rev: this.rev, records: [...this.rows].map(([id, r]) => ({ id, ...r })) };
	}
}

function browser(server: Server) {
	const sheet = new Sheet();
	const queue: (() => void)[] = [];
	const sync = new LiveSync<SheetRecord>({
		store: sheet.store,
		send: async (put, remove) => server.write(put, remove),
		...sheetSync,
		schedule: (fn) => queue.push(fn)
	});
	const settle = async () => {
		for (let i = 0; i < 10; i++) {
			while (queue.length) queue.shift()!();
			await new Promise((r) => setImmediate(r));
		}
	};
	return { sheet, sync, settle };
}

test('what one person types, the other sees, and a broken record is left out', async () => {
	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	a.sheet.setInput(0, 0, '5');
	a.sheet.setInput(0, 1, '=A1*2');
	await a.settle();
	b.sync.receive(server.state());
	assert.equal(b.sheet.evaluator().value(0, 1), 10);
	b.sheet.setStyle({ top: 0, left: 0, bottom: 0, right: 0 }, { bold: true });
	b.sheet.setWidth(0, 200);
	await b.settle();
	a.sync.receive(server.state());
	assert.deepEqual(a.sheet.style(0, 0), { bold: true });
	assert.equal(a.sheet.width(0), 200);
	a.sheet.clear({ top: 0, left: 0, bottom: 0, right: 1 });
	await a.settle();
	b.sync.receive(server.state());
	assert.equal(b.sheet.cells().length, 0);
	// Something that is not a sheet record arrives: it is left out, the grid stays.
	server.write(
		[
			{ id: 'cell:A1', json: '{"id":"cell:A1","type":"cell","input":5}' },
			{ id: 'x', json: '{broken' }
		],
		[]
	);
	b.sync.receive(server.state());
	assert.equal(b.sheet.cells().length, 0);
});

// ── The engine is a library: what this app adds at its edges ──────────────────────────────

test('the engine and this app agree on how much a cell holds', () => {
	// Two numbers from two places: the engine cuts what is typed, the app refuses a file.
	assert.equal(MAX_CELL_TEXT, LIMITS.cellText);
});

test('a sheet file carries this app’s name, and only that name is read', () => {
	const sheet = new Sheet();
	sheet.setInput(0, 0, 'Rent');
	const records = sheet.store.snapshot();
	assert.equal(toSheetFile('S', records).format, 'tiles-sheet');
	// The engine's own name for a sheet file is not this app's: such a file is not a sheet here.
	const engineFile = toEngineFile('S', records);
	assert.equal(engineFile.format, 'svelte-sheet');
	assert.equal(
		code(() => parseSheetFile(engineFile)),
		'file_invalid'
	);
	assert.equal(openSheetFile({ name: 's.json', text: JSON.stringify(engineFile) }), null);
});

test('what the engine refuses leaves the kind as this app’s error', async () => {
	const refuse = () => {
		throw new SheetError('cell_invalid', 'A1: no.');
	};
	const asApps = (e: unknown) =>
		e instanceof ArtifactError && e.code === 'cell_invalid' && e.message === 'A1: no.';
	assert.throws(() => asArtifactErrors(refuse), asApps);
	await assert.rejects(
		asArtifactErrors(async () => refuse()),
		asApps
	);
	// Anything else passes as it is, and so does an answer.
	const other = new TypeError('x');
	assert.throws(
		() =>
			asArtifactErrors(() => {
				throw other;
			}),
		(e) => e === other
	);
	assert.equal(
		asArtifactErrors(() => 3),
		3
	);
	// A file being opened: a sheet's own file with a cell that is not on the sheet.
	const broken = { format: 'tiles-sheet', title: 'x', version: 1, cells: { A0: 1 } };
	assert.throws(
		() => openSheetFile({ name: 's.json', text: JSON.stringify(broken) }),
		(e) => e instanceof ArtifactError && e.code === 'cell_invalid'
	);
});

test('the engine’s codes about a cell’s kind say cell_ in this app, where a kind is an artifact’s', () => {
	const as = (engine: SheetErrorCode) =>
		code(() =>
			asArtifactErrors(() => {
				throw new SheetError(engine, 'no.');
			})
		);
	assert.deepEqual((['kind_invalid', 'kind_unknown', 'value_invalid'] as const).map(as), [
		'cell_kind_invalid',
		'cell_kind_unknown',
		'cell_value_invalid'
	]);
	// The rest are this app's codes as they are.
	assert.deepEqual(
		(['cell_invalid', 'range_invalid', 'file_invalid', 'sheet_full'] as const).map(as),
		['cell_invalid', 'range_invalid', 'file_invalid', 'sheet_full']
	);
	// A sheet file whose cell has a kind no record can hold.
	const file = { format: 'tiles-sheet', version: 1, cells: { A1: { input: 1, kind: '1st' } } };
	assert.throws(
		() => openSheetFile({ name: 's.json', text: JSON.stringify(file) }),
		(e) => e instanceof ArtifactError && e.code === 'cell_kind_invalid'
	);
});

test('a cell’s kind goes into the file and back, and over to the others', async () => {
	const sheet = new Sheet();
	const at = (row: number, col: number) => ({ top: row, left: col, bottom: row, right: col });
	sheet.setInputs(0, 0, [['TRUE', 'Open', '']]);
	sheet.setKind(at(0, 0), 'checkbox');
	sheet.setKind(at(0, 1), 'dropdown', { options: ['Open', 'Done'] });
	sheet.setKind(at(0, 2), 'sparkline', { range: 'D1:F1' });
	const file = toSheetFile('Kinds', sheet.store.snapshot());
	const back = parseSheetFile(JSON.stringify(file));
	assert.deepEqual(back.records, sheet.store.snapshot());
	const opened = openSheetFile({ name: 'k.sheet.json', text: JSON.stringify(file) });
	assert.equal(opened?.records.length, 3);
	// A table read from the sheet (a card, a slide) reads a ticked box as TRUE.
	assert.deepEqual(sheetTable(opened!.records).rows[0].slice(0, 2), ['TRUE', 'Open']);

	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	a.sheet.setInput(0, 0, 'TRUE');
	a.sheet.setKind(at(0, 0), 'checkbox');
	await a.settle();
	b.sync.receive(server.state());
	assert.deepEqual(b.sheet.kind(0, 0), { kind: 'checkbox' });
	assert.equal(b.sheet.evaluator().value(0, 0), true);
	// Taking the kind off goes over too; what is typed stays.
	a.sheet.setKind(at(0, 0), null);
	await a.settle();
	b.sync.receive(server.state());
	assert.equal(b.sheet.kind(0, 0), undefined);
	assert.equal(b.sheet.input(0, 0), 'TRUE');
});
