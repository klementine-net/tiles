import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	Board,
	BoardError,
	BOARD_VERSION,
	Editor,
	MAX_NAME,
	MAX_TITLE,
	type BoardErrorCode,
	type BoardRecord
} from '@klementine/svelte-board/core';
import { LIMITS } from '../src/lib/errors.ts';
import { asArtifactErrors, unlessGone } from '../src/lib/kinds/kanban/errors.ts';
import { KANBAN_FORMAT, parseKanbanFile, toKanbanFile } from '../src/lib/kinds/kanban/file.ts';
import { openKanbanFile } from '../src/lib/kinds/kanban/open.ts';
import {
	applyKanbanOps,
	describeBoard,
	recordName,
	startRecords
} from '../src/lib/kinds/kanban/ops.ts';
import { ReadingEditor } from '../src/lib/kinds/kanban/reading.ts';
import { kanbanShared } from '../src/lib/kinds/kanban/shared.ts';
import { kanbanSync, MAX_ID, readBoard, standing } from '../src/lib/kinds/kanban/sync-rules.ts';
import { kanbanText } from '../src/lib/kinds/kanban/text.ts';
import { changedSince } from '../src/lib/live/conflict.ts';
import { ArtifactError } from '../src/lib/live/error.ts';
import { LiveSync, type RecordInput, type ServerState } from '../src/lib/live/sync.ts';

/*
 * The kanban at this app's edges: what the live sync lets in, what an agent can do to a board
 * and what it is refused, the file a kanban leaves and comes back as, and the engine's refusals
 * as this app's errors. The engine (`@klementine/svelte-board`) has its own tests in its own
 * repository; these are about what this app adds.
 */

const code = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		// The engine refuses with its own error class; at the kind's edges it is this app's.
		return e instanceof ArtifactError || e instanceof BoardError
			? e.code
			: `not a kanban's error: ${String(e)}`;
	}
	return 'no error';
};

const stored = (records: readonly BoardRecord[]): RecordInput[] =>
	records.map((record) => ({ id: record.id, json: JSON.stringify(record) }));

/** A board as an agent reads it, without the ids nobody chose: names and titles only. */
const shape = (records: readonly BoardRecord[]) =>
	describeBoard(records).map((column) => [column.name, ...column.cards.map((card) => card.title)]);

/** A small board: two columns with ids of their own, three cards. */
const plan = () =>
	startRecords([
		{
			id: 'column:todo',
			name: 'To do',
			cards: [
				{ id: 'card:pears', title: 'Order pears' },
				{ id: 'card:mill', title: 'Call the mill', task: true }
			]
		},
		{
			id: 'column:done',
			name: 'Done',
			cards: [{ id: 'card:tins', title: 'Wash the tins', done: true }]
		}
	]);

/** `records` after an edit: what it puts is put, what it removes is gone. */
function after(records: readonly BoardRecord[], edit: ReturnType<typeof applyKanbanOps>) {
	const next = new Map(records.map((record) => [record.id, record]));
	for (const id of edit.remove) next.delete(id);
	for (const record of edit.put) next.set(record.id, record);
	return [...next.values()];
}

// ── What the live sync lets in ────────────────────────────────────────────────────────────

test('a record that arrives is a column or a card under its own id, or it is left out', () => {
	const column = { id: 'column:a', type: 'column', name: 'To do', index: 'a1' };
	const card = { id: 'card:a', type: 'card', column: 'column:a', index: 'a1', title: 'Pears' };
	const read = (record: object, id: string) => kanbanSync.read(JSON.stringify(record), id);
	assert.deepEqual(read(column, 'column:a'), column);
	assert.deepEqual(read(card, 'card:a'), card);
	// A task keeps its kind and its tick; a folded column says so.
	const task = { ...card, kind: 'task', props: { done: true } };
	assert.deepEqual(read(task, 'card:a'), task);
	assert.deepEqual(read({ ...column, folded: true }, 'column:a'), { ...column, folded: true });
	// Whatever a record carries beyond that is not kept.
	assert.deepEqual(read({ ...column, secret: 'x' }, 'column:a'), column);

	for (const [record, id] of [
		[column, 'column:b'],
		[{ ...column, id: 'col:a' }, 'col:a'],
		[{ ...card, id: 'column:a' }, 'column:a'],
		[{ ...column, type: 'shape' }, 'column:a'],
		[{ ...column, name: '' }, 'column:a'],
		[{ ...column, name: 'x'.repeat(MAX_NAME + 1) }, 'column:a'],
		[{ ...card, title: 'x'.repeat(MAX_TITLE + 1) }, 'card:a'],
		[{ ...card, title: 7 }, 'card:a'],
		[{ ...card, column: undefined }, 'card:a'],
		[{ ...card, index: 3 }, 'card:a']
	] as const) {
		assert.equal(read(record, id), undefined, JSON.stringify(record));
	}
	assert.equal(kanbanSync.read('{broken', 'column:a'), undefined);
	assert.equal(kanbanSync.read('null', 'column:a'), undefined);
	// The data layer files a record under an id of at most 120 characters.
	const long = `column:${'x'.repeat(MAX_ID)}`;
	assert.equal(read({ ...column, id: long }, long), undefined);
	assert.equal(kanbanSync.carries(), true);
});

test('the engine and this app agree on how long a name and a title may be', () => {
	// Two numbers from two places: the engine refuses what is too long, the app's fields stop there.
	assert.equal(MAX_NAME, LIMITS.kanbanColumnName);
	assert.equal(MAX_TITLE, LIMITS.kanbanCardTitle);
});

test('a card whose column is gone stands nowhere: not for an agent, not in a file, not in a copy', () => {
	const records = plan();
	const orphan: BoardRecord = {
		id: 'card:lost',
		type: 'card',
		column: 'column:gone',
		index: 'a1',
		title: 'Nobody’s'
	};
	const all = [orphan, ...records];
	assert.deepEqual(standing(all), records);
	assert.deepEqual(readBoard(stored(all)), records);
	assert.ok(!JSON.stringify(describeBoard(all)).includes('Nobody'));
	const file = toKanbanFile('Plan', all);
	assert.equal(file.records.length, records.length);
	// What was exported opens again.
	assert.deepEqual(parseKanbanFile(JSON.stringify(file)).records, file.records);
	assert.ok(
		!kanbanShared
			.write({ title: 'Plan', records: stored(all), tables: new Map(), pictures: new Map() })
			.includes('Nobody')
	);
	// The engine draws its columns and their cards: a card in none of them is on no screen.
	const board = new Board(all);
	assert.deepEqual(
		board.columns().flatMap((column) => board.cards(column.id).map((card) => card.id)),
		['card:pears', 'card:mill', 'card:tins']
	);
});

// ── Two people ────────────────────────────────────────────────────────────────────────────

/** A made-up server: one kanban, last write wins per record, as convex/lib/live.ts does it. */
class Server {
	rev = 0;
	rows = new Map<string, { json: string; rev: number }>();
	write(put: RecordInput[], remove: string[]): number {
		this.rev++;
		for (const id of remove) this.rows.delete(id);
		for (const r of put) this.rows.set(r.id, { json: r.json, rev: this.rev });
		return this.rev;
	}
	/** The rows as the data layer answers them: by id, so a card comes before its column. */
	state(): ServerState {
		const records = [...this.rows].map(([id, r]) => ({ id, ...r }));
		return { rev: this.rev, records: records.sort((a, b) => (a.id < b.id ? -1 : 1)) };
	}
}

function browser(server: Server) {
	const editor = new Editor();
	const queue: (() => void)[] = [];
	const sync = new LiveSync<BoardRecord>({
		store: editor.store,
		send: async (put, remove) => server.write(put, remove),
		...kanbanSync,
		schedule: (fn) => queue.push(fn)
	});
	const settle = async () => {
		for (let i = 0; i < 10; i++) {
			while (queue.length) queue.shift()!();
			await new Promise((r) => setImmediate(r));
		}
	};
	const shows = () => shape(editor.store.snapshot());
	return { editor, sync, settle, shows };
}

test('what one person does, the other sees: columns, cards, a move, a tick, a fold', async () => {
	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	const todo = a.editor.addColumn({ name: 'To do' });
	const done = a.editor.addColumn({ name: 'Done' });
	const pears = a.editor.addCard({ column: todo.id, title: 'Order pears' });
	a.editor.addCard({ column: todo.id, title: 'Call the mill' });
	await a.settle();
	// A column and its cards arrive in one answer, the cards first: both are there.
	b.sync.receive(server.state());
	assert.deepEqual(b.shows(), [['To do', 'Order pears', 'Call the mill'], ['Done']]);
	// What someone else did is not this person's to undo.
	assert.equal(b.editor.history.canUndo.get(), false);

	b.editor.board.moveCard(pears.id, { column: done.id });
	b.editor.setKind(pears.id, 'task', { done: true });
	b.editor.fold(todo.id);
	await b.settle();
	a.sync.receive(server.state());
	assert.deepEqual(a.shows(), [
		['To do', 'Call the mill'],
		['Done', 'Order pears']
	]);
	assert.deepEqual(a.editor.board.card(pears.id)?.props, { done: true });
	assert.equal(a.editor.board.column(todo.id)?.folded, true);
});

test('a record that is no column and no card is left out, and the board stays', async () => {
	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	const todo = a.editor.addColumn({ name: 'To do' });
	a.editor.addCard({ column: todo.id, title: 'Order pears' });
	await a.settle();
	server.write(
		[
			{ id: 'card:x', json: '{"id":"card:x","type":"card","column":"column:y","title":""}' },
			{ id: 'x', json: '{broken' },
			{ id: 'shape:1', json: '{"id":"shape:1","type":"shape"}' }
		],
		[]
	);
	b.sync.receive(server.state());
	assert.deepEqual(b.shows(), [['To do', 'Order pears']]);
	assert.equal(b.editor.store.snapshot().length, 2);
});

test('one removes a column while the other puts a card into it: the card is shown nowhere', async () => {
	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	const todo = a.editor.addColumn({ name: 'To do' });
	a.editor.addColumn({ name: 'Done' });
	await a.settle();
	b.sync.receive(server.state());
	a.editor.removeColumn(todo.id);
	b.editor.addCard({ column: todo.id, title: 'Too late' });
	await a.settle();
	await b.settle();
	a.sync.receive(server.state());
	b.sync.receive(server.state());
	// Last write wins per record: the column is gone and the card is kept, in no column.
	assert.deepEqual(a.shows(), [['Done']]);
	assert.deepEqual(b.shows(), [['Done']]);
	assert.deepEqual(shape(readBoard(server.state().records)), [['Done']]);
});

// ── What an agent can do ──────────────────────────────────────────────────────────────────

test('an agent lays a board out: columns first to last, each with its cards', () => {
	const records = plan();
	assert.deepEqual(describeBoard(records), [
		{
			id: 'column:todo',
			name: 'To do',
			cards: [
				{ id: 'card:pears', title: 'Order pears' },
				{ id: 'card:mill', title: 'Call the mill', task: true, done: false }
			]
		},
		{
			id: 'column:done',
			name: 'Done',
			cards: [{ id: 'card:tins', title: 'Wash the tins', task: true, done: true }]
		}
	]);
	// A card may be its title alone, a column may start folded, and ids are made up when left out.
	const made = startRecords([{ name: 'Later', folded: true, cards: ['One', 'Two'] }]);
	assert.deepEqual(shape(made), [['Later', 'One', 'Two']]);
	assert.equal(describeBoard(made)[0].folded, true);
	assert.match(made[0].id, /^column:/);
	assert.ok(made.slice(1).every((card) => card.id.startsWith('card:')));
	// No columns at all is an empty board.
	assert.deepEqual(startRecords(undefined), []);
	// Each record is one the sync lets in.
	for (const record of records) {
		assert.deepEqual(kanbanSync.read(JSON.stringify(record), record.id), record);
	}
});

test('an edit adds, moves, renames, ticks and removes, and says what it changed', () => {
	let records = plan();
	// A card before another, a column with a card before another column, in one call.
	let edit = applyKanbanOps(records, {
		addColumns: [{ id: 'column:doing', name: 'Doing', before: 'column:done', cards: ['Bake'] }],
		addCards: [
			{ column: 'column:todo', title: 'Buy flour', before: 'card:pears' },
			{ id: 'card:oven', column: 'column:doing', title: 'Heat the oven' }
		]
	});
	assert.deepEqual(edit.remove, []);
	assert.deepEqual(edit.added.columns, ['column:doing']);
	assert.equal(edit.added.cards.length, 3);
	assert.equal(edit.added.cards[2], 'card:oven');
	// Only what is new is written: nothing that stood there changed.
	assert.deepEqual(
		edit.put.map((record) => record.id).sort(),
		[...edit.added.columns, ...edit.added.cards].sort()
	);
	records = after(records, edit);
	assert.deepEqual(shape(records), [
		['To do', 'Buy flour', 'Order pears', 'Call the mill'],
		['Doing', 'Bake', 'Heat the oven'],
		['Done', 'Wash the tins']
	]);

	// A card to another column and a place in it; a column to the front; a name; a tick.
	edit = applyKanbanOps(records, {
		update: [
			{ id: 'card:pears', column: 'column:doing', before: 'card:oven' },
			{ id: 'card:mill', done: true, title: 'Call the mill again' },
			{ id: 'column:done', before: 'column:todo', name: 'Finished' },
			{ id: 'column:doing', folded: true },
			{ id: 'card:tins', task: false }
		]
	});
	assert.deepEqual(edit.remove, []);
	assert.deepEqual(edit.added, { columns: [], cards: [] });
	assert.deepEqual(edit.put.map((record) => record.id).sort(), [
		'card:mill',
		'card:pears',
		'card:tins',
		'column:doing',
		'column:done'
	]);
	records = after(records, edit);
	assert.deepEqual(shape(records), [
		['Finished', 'Wash the tins'],
		['To do', 'Buy flour', 'Call the mill again'],
		['Doing', 'Bake', 'Order pears', 'Heat the oven']
	]);
	const read = describeBoard(records);
	assert.deepEqual(read[1].cards[1], {
		id: 'card:mill',
		title: 'Call the mill again',
		task: true,
		done: true
	});
	assert.deepEqual(read[0].cards[0], { id: 'card:tins', title: 'Wash the tins' });
	assert.equal(read[2].folded, true);

	// To a column's end: `before` left out, or null.
	edit = applyKanbanOps(records, { update: [{ id: 'card:pears', before: null }] });
	assert.deepEqual(
		edit.put.map((record) => record.id),
		['card:pears']
	);
	assert.deepEqual(shape(after(records, edit))[2], [
		'Doing',
		'Bake',
		'Heat the oven',
		'Order pears'
	]);

	// A column goes with its cards, and a card named beside its column is no mistake.
	edit = applyKanbanOps(records, { remove: ['column:doing', 'card:oven', 'card:tins'] });
	assert.deepEqual(edit.put, []);
	assert.equal(edit.remove.length, 5);
	assert.ok(edit.remove.includes('column:doing') && edit.remove.includes('card:pears'));
	records = after(records, edit);
	assert.deepEqual(shape(records), [['Finished'], ['To do', 'Buy flour', 'Call the mill again']]);
});

test('writing the same again changes nothing, and what is not named is never touched', () => {
	const records = plan();
	const same = applyKanbanOps(records, {
		update: [
			{ id: 'column:todo', name: 'To do' },
			{ id: 'card:pears', title: 'Order pears', column: 'column:todo', before: 'card:mill' },
			{ id: 'card:mill', task: true },
			{ id: 'card:tins', done: true }
		]
	});
	assert.deepEqual(same, { put: [], remove: [], added: { columns: [], cards: [] } });
	assert.deepEqual(applyKanbanOps(records, {}), {
		put: [],
		remove: [],
		added: { columns: [], cards: [] }
	});
	// One card changes: one record is written.
	const one = applyKanbanOps(records, { update: [{ id: 'card:pears', title: 'Order plums' }] });
	assert.deepEqual(
		one.put.map((record) => record.id),
		['card:pears']
	);
	// The board an edit starts from is not changed by it.
	assert.deepEqual(records, plan());
});

test('what an agent gets wrong is refused with a code, and nothing is half done', () => {
	const records = plan();
	const refused = (ops: Parameters<typeof applyKanbanOps>[1]) =>
		code(() => applyKanbanOps(records, ops));
	// Things that are not there.
	assert.equal(refused({ remove: ['column:nowhere'] }), 'kanban_column_not_found');
	assert.equal(refused({ remove: ['card:nowhere'] }), 'kanban_card_not_found');
	assert.equal(
		refused({ addCards: [{ column: 'column:nowhere', title: 'x' }] }),
		'kanban_column_not_found'
	);
	assert.equal(refused({ update: [{ id: 'card:nowhere', title: 'x' }] }), 'kanban_card_not_found');
	assert.equal(
		refused({ update: [{ id: 'column:nowhere', name: 'x' }] }),
		'kanban_column_not_found'
	);
	assert.equal(
		refused({ update: [{ id: 'card:pears', column: 'column:nowhere' }] }),
		'kanban_column_not_found'
	);
	assert.equal(
		refused({ addColumns: [{ name: 'x', before: 'column:nowhere' }] }),
		'kanban_column_not_found'
	);
	// A place beside a card of another column is no place.
	assert.equal(
		refused({ update: [{ id: 'card:pears', before: 'card:tins' }] }),
		'kanban_card_not_found'
	);
	assert.equal(
		refused({ addCards: [{ column: 'column:todo', title: 'x', before: 'card:tins' }] }),
		'kanban_card_not_found'
	);
	// An id that is taken.
	assert.equal(refused({ addColumns: [{ id: 'column:todo', name: 'x' }] }), 'kanban_id_used');
	assert.equal(
		refused({ addCards: [{ id: 'card:pears', column: 'column:done', title: 'x' }] }),
		'kanban_id_used'
	);
	// Words that are missing or too long.
	assert.equal(refused({ addColumns: [{ name: '' }] }), 'kanban_text_invalid');
	assert.equal(refused({ addColumns: [{}] }), 'kanban_text_invalid');
	assert.equal(
		refused({ addColumns: [{ name: 'x'.repeat(MAX_NAME + 1) }] }),
		'kanban_text_invalid'
	);
	assert.equal(
		refused({ addCards: [{ column: 'column:todo', title: '   ' }] }),
		'kanban_text_invalid'
	);
	assert.equal(
		refused({ update: [{ id: 'card:pears', title: 'x'.repeat(MAX_TITLE + 1) }] }),
		'kanban_text_invalid'
	);
	assert.equal(refused({ update: [{ id: 'column:todo', name: 7 }] }), 'kanban_text_invalid');
	// A tick that is neither set nor not.
	assert.equal(refused({ update: [{ id: 'card:mill', done: 'yes' }] }), 'kanban_card_kind_invalid');
	assert.equal(
		refused({ addCards: [{ column: 'column:todo', title: 'x', done: 1 }] }),
		'kanban_card_kind_invalid'
	);
	// Arguments that are not what the tool takes.
	for (const ops of [
		{ remove: 'card:pears' },
		{ remove: [7] },
		{ addColumns: ['Doing'] },
		{ addColumns: [{ name: 'x', colour: 'red' }] },
		{ addColumns: [{ name: 'x', folded: 'yes' }] },
		{ addColumns: [{ id: 'card:x', name: 'x' }] },
		{ addColumns: [{ id: 'column:has space', name: 'x' }] },
		{ addColumns: [{ name: 'x', cards: [{ title: 'y', column: 'column:todo' }] }] },
		{ addCards: [{ id: 'column:x', column: 'column:todo', title: 'x' }] },
		{ addCards: [{ column: 'column:todo', title: 'x', task: 'yes' }] },
		{ addCards: [{ column: 'column:todo', title: 'x', task: false, done: true }] },
		{ update: [{ id: 'card:pears', name: 'x' }] },
		{ update: [{ id: 'column:todo', title: 'x' }] },
		{ update: [{ id: 'column:todo', folded: 1 }] },
		{ update: ['card:pears'] }
	]) {
		assert.equal(refused(ops), 'argument_invalid', JSON.stringify(ops));
	}
	// The refusal says which step it was.
	assert.throws(
		() =>
			applyKanbanOps(records, {
				update: [
					{ id: 'card:pears', title: 'ok' },
					{ id: 'card:mill', title: '' }
				]
			}),
		(e) =>
			e instanceof ArtifactError &&
			e.code === 'kanban_text_invalid' &&
			e.message.startsWith('update[1]: ')
	);
	// A refused edit gives nothing to write, and the board it was asked of is as it was.
	assert.deepEqual(records, plan());
});

test('a card of a kind this app does not know keeps it, and gets a tick only when asked to', () => {
	const records: BoardRecord[] = [
		...plan(),
		{
			id: 'card:odd',
			type: 'card',
			column: 'column:todo',
			index: 'zz',
			title: 'From elsewhere',
			kind: 'estimate',
			props: { points: 3 }
		}
	];
	assert.deepEqual(describeBoard(records)[0].cards[2], {
		id: 'card:odd',
		title: 'From elsewhere',
		kind: 'estimate'
	});
	assert.equal(
		code(() => applyKanbanOps(records, { update: [{ id: 'card:odd', done: true }] })),
		'kanban_card_kind_invalid'
	);
	// Renamed and moved, it stays what it is.
	const moved = applyKanbanOps(records, {
		update: [{ id: 'card:odd', title: 'Still odd', column: 'column:done' }]
	});
	assert.deepEqual(
		{
			kind: moved.put[0].type === 'card' && moved.put[0].kind,
			props: moved.put[0].type === 'card' && moved.put[0].props
		},
		{ kind: 'estimate', props: { points: 3 } }
	);
	const asTask = applyKanbanOps(records, { update: [{ id: 'card:odd', task: true }] });
	assert.deepEqual(describeBoard(after(records, asTask))[0].cards[2], {
		id: 'card:odd',
		title: 'From elsewhere',
		task: true,
		done: false
	});
});

test('an edit over what someone changed since the agent read is noticed, the cards of a removed column too', () => {
	const records = plan();
	// The agent read at rev 4; since then someone renamed a card in the column it now removes.
	const revs = new Map([
		['column:todo', 1],
		['card:pears', 6],
		['card:mill', 2],
		['column:done', 1],
		['card:tins', 3]
	]);
	const remove = applyKanbanOps(records, { remove: ['column:todo'] });
	assert.deepEqual(changedSince(remove, revs, 4), ['card:pears']);
	const other = applyKanbanOps(records, { update: [{ id: 'card:tins', done: false }] });
	assert.deepEqual(changedSince(other, revs, 4), []);
	// What it reads carries each thing's revision, and a refusal calls a thing by its name.
	const read = describeBoard(records, revs);
	assert.equal(read[0].rev, 1);
	assert.equal(read[0].cards[0].rev, 6);
	assert.equal(recordName('card:pears', records), 'card „Order pears“ (card:pears)');
	assert.equal(recordName('column:done', records), 'column „Done“ (column:done)');
	assert.equal(recordName('card:gone', records), 'card:gone');
});

// ── The file ──────────────────────────────────────────────────────────────────────────────

test('a kanban survives the trip into a file and back', () => {
	const records = plan();
	const file = toKanbanFile('Pear week', records);
	assert.equal(file.format, KANBAN_FORMAT);
	assert.equal(file.title, 'Pear week');
	assert.equal(file.version, BOARD_VERSION);
	// Columns first to last, then each column's cards top to bottom, whatever order they came in.
	assert.deepEqual(
		toKanbanFile('Pear week', [...records].reverse()).records.map((record) => record.id),
		['column:todo', 'column:done', 'card:pears', 'card:mill', 'card:tins']
	);
	const text = JSON.stringify(file);
	const back = parseKanbanFile(text);
	assert.equal(back.title, 'Pear week');
	assert.deepEqual(back.records, file.records);
	assert.deepEqual(parseKanbanFile(file).records, file.records);
	// As a new tile: its title, the version of its records, and each record as the sync reads it.
	const opened = openKanbanFile({ name: 'pear-week.kanban.json', text });
	assert.equal(opened?.title, 'Pear week');
	assert.equal(opened?.schema, BOARD_VERSION);
	assert.deepEqual(readBoard(opened!.records), file.records);
	// An agent brings a file back as a board of the same shape.
	assert.deepEqual(shape(back.records), shape(records));
	// A copy for someone with the link is that file, and reads back the same.
	const tile = {
		title: 'Pear week',
		records: stored(records),
		tables: new Map(),
		pictures: new Map()
	};
	const copy = kanbanShared.write(tile);
	assert.equal(copy, text);
	assert.equal(kanbanShared.write({ ...tile, records: kanbanShared.read(copy).records }), copy);
});

test('a file that is not a kanban, or holds a broken record, is refused', () => {
	const file = toKanbanFile('Plan', plan());
	const refused = (input: unknown) => code(() => parseKanbanFile(input));
	// The engine's own file has no name: such a file is not a kanban here, and Import asks the
	// next kind that keeps .json files.
	const engineFile = new Editor({ records: plan() }).toFile();
	assert.equal(refused(engineFile), 'file_invalid');
	assert.equal(openKanbanFile({ name: 'k.json', text: JSON.stringify(engineFile) }), null);
	assert.equal(openKanbanFile({ name: 'k.json', text: '{"format":"tiles-sheet"}' }), null);
	assert.equal(openKanbanFile({ name: 'k.json', text: '[]' }), null);
	assert.equal(openKanbanFile({ name: 'k.json', text: 'null' }), null);
	assert.equal(
		code(() => openKanbanFile({ name: 'k.json', text: '{nope' })),
		'file_invalid'
	);
	for (const input of [
		'{nope',
		'null',
		7,
		{ ...file, format: 'tiles-board' },
		{ ...file, version: BOARD_VERSION + 1 },
		{ ...file, records: 'records' },
		{ ...file, records: [...file.records, { id: 'card:x', type: 'card' }] },
		{
			...file,
			records: [...file.records, { ...file.records[0], id: `column:${'x'.repeat(MAX_ID)}` }]
		},
		{ format: KANBAN_FORMAT }
	]) {
		assert.equal(refused(input), 'file_invalid', JSON.stringify(input).slice(0, 80));
	}
	assert.throws(
		() => kanbanShared.read('{"format":"tiles-sheet"}'),
		(e) => e instanceof ArtifactError && e.code === 'file_invalid'
	);
	// A file without a title is a kanban all the same: whoever opens it names it.
	assert.equal(parseKanbanFile({ ...file, title: undefined }).title, undefined);
});

// ── The engine is a library: what this app adds at its edges ──────────────────────────────

test('what the engine refuses leaves the kind as this app’s error, under this app’s code', async () => {
	const as = (engine: BoardErrorCode) =>
		code(() =>
			asArtifactErrors(() => {
				throw new BoardError(engine, 'no.');
			})
		);
	// Each of the engine's codes under this app's name for it: the five about columns and cards
	// say `kanban_` and what is wrong; a file that cannot be read is `file_invalid` here for
	// every kind.
	assert.deepEqual(
		(
			[
				'unknown_column',
				'unknown_card',
				'duplicate_id',
				'bad_text',
				'bad_props',
				'bad_file'
			] as const
		).map(as),
		[
			'kanban_column_not_found',
			'kanban_card_not_found',
			'kanban_id_used',
			'kanban_text_invalid',
			'kanban_card_kind_invalid',
			'file_invalid'
		]
	);
	const refuse = () => {
		throw new BoardError('bad_text', 'no.');
	};
	const asApps = (message: string) => (e: unknown) =>
		e instanceof ArtifactError && e.code === 'kanban_text_invalid' && e.message === message;
	assert.throws(() => asArtifactErrors(refuse), asApps('no.'));
	assert.throws(() => asArtifactErrors(refuse, 'update[2]'), asApps('update[2]: no.'));
	await assert.rejects(
		asArtifactErrors(async () => refuse()),
		asApps('no.')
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
});

test('a change to a column or a card that is gone is no failure on the screen; any other refusal is', () => {
	const editor = new Editor({ records: plan() });
	unlessGone(() => editor.setTitle('card:nowhere', 'x'));
	unlessGone(() => editor.renameColumn('column:nowhere', 'x'));
	unlessGone(() => editor.addCard({ column: 'column:nowhere', title: 'x' }));
	assert.equal(
		code(() => unlessGone(() => editor.setTitle('card:pears', ''))),
		'bad_text'
	);
	assert.deepEqual(shape(editor.store.snapshot()), shape(plan()));
});

test('a kanban that is only read takes no move and no tick, and still folds', () => {
	const editor = new ReadingEditor({ records: plan() });
	assert.equal(editor.pickUp('card:pears', 'keyboard'), false);
	assert.equal(editor.carrying.get(), null);
	editor.focus.set('card:pears');
	assert.equal(editor.key({ key: ' ' }), false);
	editor.setProps('card:mill', { done: true });
	assert.deepEqual(describeBoard(editor.store.snapshot()), describeBoard(plan()));
	editor.fold('column:todo');
	assert.equal(editor.board.column('column:todo')?.folded, true);
});

test('search reads a column’s name and a card’s title', () => {
	const [column, card] = plan();
	assert.equal(kanbanText(column), 'To do');
	assert.equal(kanbanText(card), 'Order pears');
	for (const not of [
		null,
		7,
		{},
		{ type: 'card' },
		{ type: 'column', name: 7 },
		{ type: 'shape', title: 'x' }
	]) {
		assert.equal(kanbanText(not), '', JSON.stringify(not));
	}
});
