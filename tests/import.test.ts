import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	decimalCommas,
	delimiterOf,
	Sheet,
	toCsv,
	type SheetRecord
} from '@klementine/svelte-sheet/core';
import { LIMITS } from '../src/lib/errors.ts';
import { boardEditor, toBoardFile } from '../src/lib/kinds/board/format.ts';
import { applyOps } from '../src/lib/kinds/board/shapes.ts';
import { toDashboardFile } from '../src/lib/kinds/dashboard/file.ts';
import { checkRecord as checkCard, inOrder } from '../src/lib/kinds/dashboard/model.ts';
import { startRecords as startCards } from '../src/lib/kinds/dashboard/ops.ts';
import { checkRecord, placedBlocks } from '../src/lib/kinds/document/records.ts';
import { KIND_FILES } from '../src/lib/kinds/files.ts';
import { toKanbanFile } from '../src/lib/kinds/kanban/file.ts';
import { startRecords as startKanban } from '../src/lib/kinds/kanban/ops.ts';
import { toPageFile } from '../src/lib/kinds/page/file.ts';
import { startRecords as startPage, readPage } from '../src/lib/kinds/page/ops.ts';
import { checkRecord as checkPageRecord } from '../src/lib/kinds/page/model.ts';
import { blocksToMarkdown } from '../src/lib/kinds/document/serialize.ts';
import {
	decodeText,
	ImportError,
	openFile,
	writeSlices,
	type FileReader
} from '../src/lib/kinds/open-file.ts';
import { KIND_IDS } from '../src/lib/kinds/records.ts';
import { toSheetFile } from '../src/lib/kinds/sheet/file.ts';
import { toDeckFile } from '../src/lib/kinds/slides/deck.ts';
import {
	checkRecord as checkSlide,
	inOrder as slidesInOrder
} from '../src/lib/kinds/slides/model.ts';

/*
 * Import: a file a person chose as a new tile. Each kind's own Download comes back as the same
 * records; a file from elsewhere (Markdown, CSV as Excel writes it) lands as it reads; and
 * every file that cannot be one says why before anything is made.
 */

// The readers as the kinds' files registry names them, in the order the kinds are offered.
const READERS: FileReader[] = KIND_IDS.map((kind) => ({ kind, ...KIND_FILES[kind] }));

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const chosen = (name: string, content: string | ArrayBuffer, size?: number) => {
	const buffer = typeof content === 'string' ? bytes(content) : content;
	return { name, size: size ?? buffer.byteLength, arrayBuffer: async () => buffer };
};
const open = (name: string, content: string | ArrayBuffer, size?: number) =>
	openFile(chosen(name, content, size), READERS);
const reason = async (name: string, content: string | ArrayBuffer, size?: number) => {
	try {
		await open(name, content, size);
	} catch (e) {
		return e instanceof ImportError ? e.reason : `not an ImportError: ${String(e)}`;
	}
	return 'opened';
};
const parsed = <R>(records: { json: string }[]) => records.map((r) => JSON.parse(r.json) as R);
const cells = (records: { json: string }[]) =>
	Object.fromEntries(
		parsed<SheetRecord>(records).flatMap((r) =>
			r.type === 'cell' ? [[r.id.slice(5), r.input]] : []
		)
	);

test('a Markdown file becomes a document: its blocks in order, named after the file or its top heading', async () => {
	const md = '## Plan\n\nFirst **bold** words.\n\n- one\n- two\n\n```js\nlet a = 1;\n```\n';
	const file = await open('Launch plan.md', md);
	assert.equal(file.kind, 'document');
	assert.equal(file.title, 'Launch plan');
	const blocks = placedBlocks(parsed(file.records).map((r) => checkRecord(r)));
	assert.deepEqual(
		blocks.map((b) => b.type),
		['heading', 'paragraph', 'list-item', 'list-item', 'code']
	);
	// What a document's Download writes (its title as the top heading, then its blocks) comes
	// back as the same document under the same title.
	const again = await open('x.markdown', `# Winter menu\n\n${blocksToMarkdown(blocks)}`);
	assert.equal(again.title, 'Winter menu');
	assert.equal(
		blocksToMarkdown(placedBlocks(parsed(again.records).map((r) => checkRecord(r)))),
		blocksToMarkdown(blocks)
	);
	// Plain text is read as Markdown.
	assert.equal((await open('notes.TXT', 'Just a line.')).kind, 'document');
});

test('a sheet’s own file comes back as the same sheet, under the title it names', async () => {
	const sheet = new Sheet();
	sheet.setInputs(0, 0, [
		['Channel', 'Orders'],
		['Shop', '21000'],
		['Total', '=SUM(B2:B2)']
	]);
	sheet.setWidth(0, 180);
	const records = sheet.store.snapshot();
	const file = await open(
		'download.json',
		JSON.stringify(toSheetFile('Holiday pre-orders', records))
	);
	assert.equal(file.kind, 'sheet');
	assert.equal(file.title, 'Holiday pre-orders');
	const byId = (a: SheetRecord, b: SheetRecord) => (a.id < b.id ? -1 : 1);
	assert.deepEqual(parsed<SheetRecord>(file.records).sort(byId), [...records].sort(byId));
});

test('CSV lands from A1 as if typed, whatever separates it', async () => {
	const comma = await open('orders.csv', 'Channel,Orders\r\nShop,21000\r\n"Web, app",=B2*2\r\n');
	assert.equal(comma.title, 'orders');
	assert.deepEqual(cells(comma.records), {
		A1: 'Channel',
		B1: 'Orders',
		A2: 'Shop',
		B2: '21000',
		A3: 'Web, app',
		B3: '=B2*2'
	});
	// Excel where the comma is the decimal sign: semicolons, and numbers with a decimal comma.
	const excel = await open(
		'Bestellung.csv',
		'Artikel;Preis;Menge\r\nMehl;1,5;1.200\r\nButter;1.234,56;3\r\n'
	);
	assert.deepEqual(cells(excel.records), {
		A1: 'Artikel',
		B1: 'Preis',
		C1: 'Menge',
		A2: 'Mehl',
		B2: '1.5',
		C2: '1200',
		A3: 'Butter',
		B3: '1234.56',
		C3: '3'
	});
	const tabs = await open('table.tsv', 'a\tb,c\n1\t2\n');
	assert.deepEqual(cells(tabs.records), { A1: 'a', B1: 'b,c', A2: '1', B2: '2' });
	// A sheet's own CSV download comes back with the same values.
	const sheet = new Sheet();
	sheet.setInputs(0, 0, [
		['Name', 'Note'],
		['Flour', 'two, three'],
		['12', 'TRUE']
	]);
	const back = await open('again.csv', '﻿' + toCsv(sheet));
	assert.deepEqual(cells(back.records), {
		A1: 'Name',
		B1: 'Note',
		A2: 'Flour',
		B2: 'two, three',
		A3: '12',
		B3: 'TRUE'
	});
});

test('the separator is the one that cuts the lines alike; decimal commas only when the file writes them', () => {
	assert.equal(delimiterOf('a,b,c\n1;2'), ',');
	assert.equal(delimiterOf('a;b;c\n1,2'), ';');
	assert.equal(delimiterOf('"x;y;z",b\n'), ',');
	assert.equal(delimiterOf('a\tb\tc\n'), '\t');
	assert.equal(delimiterOf('one field'), ',');
	// A semicolon file's decimal comma in the first line does not make it a comma file.
	assert.equal(delimiterOf('Mehl;1,5\r\nButter;2\r\n'), ';');
	assert.equal(delimiterOf('Mehl;1,5'), ';');
	// Lines of different lengths: what the first line holds most of.
	assert.equal(delimiterOf('a,b,c\n1,2\n'), ',');
	// No decimal comma anywhere: 1.234 stays what it says.
	assert.deepEqual(decimalCommas([['1.234', 'x']]), [['1.234', 'x']]);
	assert.deepEqual(decimalCommas([['1.234', '0,5', '12.5', 'a,b', '-3,25']]), [
		['1234', '0.5', '12.5', 'a,b', '-3.25']
	]);
});

test('a board’s own file comes back as the same board; the engine’s file is taken too', async () => {
	const editor = boardEditor();
	applyOps(editor, {
		add: [
			{ id: 'a', type: 'rectangle', x: 0, y: 0, text: 'Start' },
			{ id: 'b', type: 'text', x: 200, y: 0, text: 'Hello' }
		]
	});
	const download = toBoardFile('Launch timeline', editor.store.snapshot());
	const file = await open('board.json', JSON.stringify(download));
	assert.equal(file.kind, 'board');
	assert.equal(file.title, 'Launch timeline');
	assert.deepEqual(
		toBoardFile('Launch timeline', boardEditor(parsed(file.records)).store.snapshot()),
		download
	);
	// The engine's own file: the same records under their version, without a board's two fields.
	const engine = { version: download.version, records: download.records };
	const fromEngine = await open('Sketch.json', JSON.stringify(engine));
	assert.equal(fromEngine.kind, 'board');
	assert.equal(fromEngine.title, 'Sketch');
});

test('a dashboard’s own file comes back as the same cards, each reading from where its numbers came from', async () => {
	const rows = [
		['Month', 'Visits'],
		['Jan', 1200],
		['Feb', 1500]
	];
	const query = { connection: 'c1', sql: 'select month, visits from traffic' };
	const cards = startCards([
		{ kind: 'stat', title: 'Visits', data: query },
		{ kind: 'line', title: 'From a sheet', data: { sheet: 'abc', range: 'A1:B3' } },
		{ kind: 'text', title: 'Note', text: 'Read me' }
	]);
	// Download writes what each card shows, and where it came from.
	const shown = new Map([
		[cards[0].id, rows],
		[cards[1].id, rows]
	]);
	const download = toDashboardFile('Traffic', cards, shown);
	// The ending two kinds share (.json): what is inside says it is a dashboard's.
	const file = await open('Traffic.dashboard.json', JSON.stringify(download));
	assert.equal(file.kind, 'dashboard');
	assert.equal(file.title, 'Traffic');
	const back = inOrder(file.records.map((record) => checkCard(JSON.parse(record.json))));
	assert.deepEqual(
		back.map(({ kind, title, width, data, text }) => ({ kind, title, width, data, text })),
		[
			{ kind: 'stat', title: 'Visits', width: 1, data: query, text: undefined },
			{
				kind: 'line',
				title: 'From a sheet',
				width: 2,
				data: { sheet: 'abc', range: 'A1:B3' },
				text: undefined
			},
			{ kind: 'text', title: 'Note', width: 1, data: undefined, text: 'Read me' }
		]
	);
	// A second Download of what was opened, showing the same, is the same file.
	const again = new Map([
		[back[0].id, rows],
		[back[1].id, rows]
	]);
	assert.deepEqual(toDashboardFile('Traffic', back, again).cards, download.cards);
	// A card with rows and nowhere they came from opens as nothing.
	const typed = { ...download, cards: [{ kind: 'bar', title: 'Typed', width: 2, rows }] };
	await assert.rejects(open('Typed.dashboard.json', JSON.stringify(typed)));
});

test('an HTML file becomes a page; a page’s own file comes back with what it kept', async () => {
	const html =
		'<title>Lunch poll</title><h1>Where do we eat?</h1><script>tile.data.on("places", draw)</script>';
	const fromHtml = await open('poll.HTML', html);
	assert.equal(fromHtml.kind, 'page');
	// The file's own <title> names it; without one, the file's name does.
	assert.equal(fromHtml.title, 'Lunch poll');
	assert.equal((await open('poll.htm', '<h1>Hi</h1>')).title, 'poll');
	assert.equal(
		readPage(fromHtml.records.map((r) => checkPageRecord(JSON.parse(r.json)))).html,
		html
	);

	const records = startPage('<h1>Where do we eat?</h1>', {
		places: { a1: { name: 'Noodle bar' } },
		votes: { Ada: { name: 'Ada', place: 'a1' } }
	});
	const download = toPageFile('Lunch poll', records);
	const file = await open('Lunch poll.page.json', JSON.stringify(download));
	assert.equal(file.kind, 'page');
	assert.equal(file.title, 'Lunch poll');
	assert.deepEqual(
		toPageFile(
			'Lunch poll',
			file.records.map((r) => checkPageRecord(JSON.parse(r.json)))
		),
		download
	);
});

test('a deck’s own file comes back as the same slides; a plain Markdown file stays a document', async () => {
	const slides = [
		{ text: '# Traffic in the first half\n\nWhat changed', notes: 'Open with the number.' },
		{ text: '# By month', data: { as: 'bar' as const, sheet: 'abc123', range: 'A1:C7' } },
		{ text: '> People stay for what they can change.' }
	];
	const download = toDeckFile('Traffic review', slides);
	// The longer ending is the more exact claim: „.slides.md“ is a deck before „.md“ is a document.
	const file = await open('Traffic review.slides.md', download);
	assert.equal(file.kind, 'slides');
	assert.equal(file.title, 'Traffic review');
	const back = slidesInOrder(file.records.map((r) => checkSlide(JSON.parse(r.json))));
	assert.deepEqual(
		back.map(({ text, notes, data }) => ({
			text,
			...(notes ? { notes } : {}),
			...(data ? { data } : {})
		})),
		slides
	);
	assert.equal(toDeckFile('Traffic review', back), download);
	// The same text under a plain ending is a document, as before.
	assert.equal((await open('Traffic review.md', download)).kind, 'document');
	assert.equal((await open('SHOUT.SLIDES.MD', '# One')).kind, 'slides');
});

test('a .json file goes to the kind it says it is: five kinds keep one, each takes only its own', async () => {
	const sheet = new Sheet();
	sheet.setInput(0, 0, 'Rent');
	const editor = boardEditor([]);
	applyOps(editor, { add: [{ id: 'a', type: 'rectangle', x: 0, y: 0, text: 'Start' }] });
	const files: [string, unknown][] = [
		['sheet', toSheetFile('S', sheet.store.snapshot())],
		['board', toBoardFile('B', editor.store.snapshot())],
		['dashboard', toDashboardFile('D', startCards([{ kind: 'text', title: 'Note', text: 'Hi' }]))],
		['page', toPageFile('P', startPage('<h1>Hi</h1>'))],
		['kanban', toKanbanFile('K', startKanban([{ name: 'To do', cards: ['Order pears'] }]))]
	];
	for (const [kind, file] of files) {
		// Whatever the file is called: what is inside says whose it is.
		assert.equal((await open('anything.json', JSON.stringify(file))).kind, kind);
	}
	// And JSON that says nothing is nobody's.
	assert.equal(await reason('data.json', '{"hello":"world"}'), 'unknown');
});

test('a file that cannot be a tile says why, before anything is made', async () => {
	// unknown: an ending no kind opens, and JSON that is nobody's
	assert.equal(await reason('budget.xlsx', 'PK…'), 'unknown');
	assert.equal(await reason('letter.docx', 'PK…'), 'unknown');
	assert.equal(await reason('no-ending', 'text'), 'unknown');
	assert.equal(await reason('package.json', '{"name":"x","version":"1.0.0"}'), 'unknown');
	assert.equal(await reason('list.json', '[1,2,3]'), 'unknown');
	// empty
	assert.equal(await reason('empty.md', ''), 'empty');
	assert.equal(await reason('blank.csv', ' \r\n\n'), 'empty');
	// too big: the file, its records, one paragraph, one cell
	assert.equal(await reason('huge.md', 'x', LIMITS.importBytes + 1), 'too_big');
	const rows = Array.from({ length: LIMITS.liveRecords + 1 }, (_, n) => `row ${n}`).join('\n');
	assert.equal(await reason('long.csv', rows), 'too_big');
	assert.equal(await reason('wall.md', 'x'.repeat(LIMITS.blockText + 1)), 'too_big');
	assert.equal(await reason('cell.csv', `a,${'y'.repeat(LIMITS.cellText + 1)}`), 'too_big');
	// unreadable: a kind's own sort of file, damaged or newer
	assert.equal(await reason('broken.json', '{"format":"tiles-sheet",'), 'unreadable');
	assert.equal(
		await reason('newer.json', '{"format":"tiles-sheet","title":"x","version":99,"cells":{}}'),
		'unreadable'
	);
	assert.equal(
		await reason('board.json', '{"format":"tiles-board","version":1,"records":[{"type":"shape"}]}'),
		'unreadable'
	);
	assert.equal(
		await reason(
			'kanban.json',
			'{"format":"tiles-kanban","version":1,"records":[{"type":"card"}]}'
		),
		'unreadable'
	);
	assert.equal(
		await reason('newer.json', '{"format":"tiles-kanban","title":"x","version":99,"records":[]}'),
		'unreadable'
	);
	// a title too long for a tile is cut, never refused
	const long = await open(`${'n'.repeat(300)}.md`, 'text');
	assert.equal(long.title?.length, LIMITS.title);
});

test('a file’s bytes are read as the text they are', () => {
	assert.equal(decodeText(bytes('Brötchen')), 'Brötchen');
	// Excel's plain CSV in Western Europe: Windows-1252, where ö is one byte.
	assert.equal(decodeText(Uint8Array.from([0x42, 0x72, 0xf6, 0x74]).buffer), 'Bröt');
	// Excel's „Unicode text“: UTF-16 with its byte order mark.
	assert.equal(decodeText(Uint8Array.from([0xff, 0xfe, 0x42, 0x00, 0xf6, 0x00]).buffer), 'Bö');
});

test('a large file is written in steps the data layer takes', () => {
	const records = Array.from({ length: LIMITS.liveWrite * 2 + 1 }, (_, n) => ({
		id: `r${n}`,
		json: '{}'
	}));
	assert.deepEqual(
		writeSlices(records).map((s) => s.length),
		[LIMITS.liveWrite, LIMITS.liveWrite, 1]
	);
	// By size too: three records of 4 characters with room for 10 a step.
	const big = [{ json: 'aaaa' }, { json: 'bbbb' }, { json: 'cccc' }];
	assert.deepEqual(
		writeSlices(big, 10).map((s) => s.length),
		[2, 1]
	);
	assert.deepEqual(writeSlices([]), []);
	assert.equal(writeSlices(records).flat().length, records.length);
});
