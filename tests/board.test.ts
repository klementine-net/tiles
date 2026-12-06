import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	corePlugins,
	Editor,
	Store,
	type AssetRecord,
	type DrawRecord,
	type ShapeRecord
} from '@klementine/svelte-draw/core';
import {
	boardEditor,
	checkShapes,
	parseBoardFile,
	SCHEMA_VERSION,
	toBoardFile
} from '../src/lib/kinds/board/format.ts';
import { BOARD_PLUGINS } from '../src/lib/kinds/board/plugins.ts';
import { boardSync } from '../src/lib/kinds/board/sync-rules.ts';
import { applyOps, describeShapes } from '../src/lib/kinds/board/shapes.ts';
import { boardText } from '../src/lib/kinds/board/text.ts';
import { changedSince } from '../src/lib/live/conflict.ts';
import { ArtifactError } from '../src/lib/live/error.ts';
import { LiveSync, type RecordInput, type ServerState } from '../src/lib/live/sync.ts';
import { dataUrl, readPicture } from '../src/lib/pictures/bytes.ts';
import { sample } from './picture-samples.ts';

const code = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		return e instanceof ArtifactError ? e.code : `not an ArtifactError: ${String(e)}`;
	}
	return 'no error';
};

// ── The agent's shapes ────────────────────────────────────────────────────────────────────

test('an agent adds shapes and an arrow between two of them in one edit', () => {
	const editor = boardEditor();
	const r = applyOps(editor, {
		add: [
			{
				id: 'a',
				type: 'rectangle',
				x: 0,
				y: 0,
				w: 200,
				h: 100,
				text: 'Lock flavour',
				fill: 'tint'
			},
			{ id: 'b', type: 'ellipse', x: 400, y: 0, w: 100, h: 100, color: 'blue' },
			{ type: 'arrow', from: 'a', to: 'b' },
			{ type: 'text', x: 0, y: -60, text: 'Launch timeline', size: 'l' }
		]
	});
	assert.equal(r.put.length, 4);
	assert.deepEqual(r.added.slice(0, 2), ['a', 'b']);
	const shapes = describeShapes(editor);
	assert.deepEqual(
		shapes.map((s) => s.type),
		['rectangle', 'ellipse', 'arrow', 'text']
	);
	const arrow = shapes[2];
	assert.equal(arrow.from, 'a');
	assert.equal(arrow.to, 'b');
	// The arrow starts in the middle of the first shape and ends in the middle of the second.
	assert.deepEqual([arrow.x, arrow.y, arrow.x2, arrow.y2], [100, 50, 450, 50]);
	assert.equal(shapes[0].text, 'Lock flavour');
	assert.equal(shapes[0].fill, 'tint');
	assert.equal(shapes[1].color, 'blue');
});

test('an update changes only what it names', () => {
	const editor = boardEditor();
	applyOps(editor, {
		add: [{ id: 'a', type: 'rectangle', x: 0, y: 0, w: 200, h: 100, text: 'One' }]
	});
	const r = applyOps(editor, { update: [{ id: 'a', x: 50, text: 'Two', color: 'red' }] });
	assert.equal(r.put.length, 1);
	const [a] = describeShapes(editor);
	assert.deepEqual([a.x, a.y, a.w, a.h, a.text, a.color], [50, 0, 200, 100, 'Two', 'red']);
});

test('removing a shape lets go of the arrow attached to it', () => {
	const editor = boardEditor();
	applyOps(editor, {
		add: [
			{ id: 'a', type: 'rectangle', x: 0, y: 0 },
			{ id: 'b', type: 'rectangle', x: 400, y: 0 },
			{ id: 'ab', type: 'arrow', from: 'a', to: 'b' }
		]
	});
	const r = applyOps(editor, { remove: ['b'] });
	assert.deepEqual(r.remove, ['b']);
	// The arrow is written too: its end is no longer tied.
	assert.deepEqual(
		r.put.map((s) => s.id),
		['ab']
	);
	assert.equal(describeShapes(editor).find((s) => s.id === 'ab')?.to, undefined);
});

test('what an agent gets wrong is refused with a code, and nothing is half applied', () => {
	const editor = boardEditor();
	applyOps(editor, { add: [{ id: 'a', type: 'rectangle', x: 0, y: 0 }] });
	assert.equal(
		code(() => applyOps(boardEditor(), { add: [{ type: 'blob', x: 0, y: 0 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(boardEditor(), { add: [{ type: 'rectangle', x: 'left', y: 0 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() =>
			applyOps(boardEditor(), { add: [{ type: 'rectangle', x: 0, y: 0, color: 'orange' }] })
		),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(boardEditor(), { add: [{ type: 'rectangle', x: 0, y: 0, w: -5 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(boardEditor(), { add: [{ type: 'text', x: 0, y: 0 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(boardEditor(), { add: [{ type: 'arrow', from: 'nobody', x2: 1, y2: 1 }] })),
		'shape_not_found'
	);
	assert.equal(
		code(() => applyOps(boardEditor(), { add: [{ type: 'arrow', x: 0, y: 0 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(editor, { add: [{ id: 'a', type: 'rectangle', x: 0, y: 0 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(editor, { update: [{ id: 'gone', x: 1 }] })),
		'shape_not_found'
	);
	assert.equal(
		code(() => applyOps(editor, { remove: ['gone'] })),
		'shape_not_found'
	);
	assert.equal(
		code(() => applyOps(editor, { update: [{ id: 'a', type: 'arrow' }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(editor, { update: [{ id: 'a', x2: 5 }] })),
		'shape_invalid'
	);
	assert.equal(
		code(() => applyOps(editor, { add: 'everything' })),
		'shape_invalid'
	);
});

test('a shape goes into a frame, and only into a frame', () => {
	const editor = boardEditor();
	applyOps(editor, {
		add: [
			{ id: 'f', type: 'frame', x: 100, y: 100, w: 400, h: 300, text: 'Week 1' },
			{ id: 'in', type: 'rectangle', x: 10, y: 10, parent: 'f' }
		]
	});
	const inside = describeShapes(editor).find((s) => s.id === 'in');
	assert.equal(inside?.parent, 'f');
	assert.equal(describeShapes(editor).find((s) => s.id === 'f')?.text, 'Week 1');
	assert.equal(
		code(() => applyOps(editor, { add: [{ type: 'rectangle', x: 0, y: 0, parent: 'in' }] })),
		'shape_invalid'
	);
});

test('an agent writes a sticky note and changes its words', () => {
	const editor = boardEditor();
	const r = applyOps(editor, {
		add: [{ id: 'n', type: 'note', x: 10, y: 20, text: 'Call the bakery', color: 'yellow' }]
	});
	assert.equal(r.put[0].kind, 'note');
	applyOps(editor, { update: [{ id: 'n', text: 'Called', x: 30 }] });
	const [note] = describeShapes(editor);
	assert.deepEqual(
		[note.type, note.text, note.x, note.color, note.w, note.h],
		['note', 'Called', 30, 'yellow', 180, 180]
	);
	// A note stays a note.
	assert.equal(
		code(() => applyOps(editor, { update: [{ id: 'n', type: 'rectangle' }] })),
		'shape_invalid'
	);
	// And it survives the file.
	const file = toBoardFile('Notes', editor.store.snapshot());
	assert.equal(parseBoardFile(file).shapes[0].kind, 'note');
});

// ── The file ──────────────────────────────────────────────────────────────────────────────

test('a board survives the trip into a file and back', () => {
	const editor = boardEditor();
	applyOps(editor, {
		add: [
			{ id: 'a', type: 'star', x: 0, y: 0, text: 'Hi', fill: 'solid', color: 'violet' },
			{ id: 'b', type: 'text', x: 10, y: 200, text: 'Words' },
			{ type: 'line', from: 'a', x2: 300, y2: 300, look: 'dashed', text: 'then' }
		]
	});
	const file = toBoardFile('A board', editor.store.snapshot());
	assert.equal(file.format, 'tiles-board');
	assert.equal(file.version, SCHEMA_VERSION);
	assert.deepEqual(
		file.records.map((r) => r.type),
		['page', 'shape', 'shape', 'shape']
	);
	const shapes = file.records.slice(1);
	const back = parseBoardFile(JSON.stringify(file));
	assert.equal(back.title, 'A board');
	assert.deepEqual(back.shapes, shapes);
	// And once more through an editor: the same file comes out.
	assert.deepEqual(toBoardFile('A board', boardEditor(back.shapes).store.snapshot()), file);
});

test("the engine opens a board file, and a board takes the engine's own file", () => {
	const editor = boardEditor();
	applyOps(editor, { add: [{ id: 'a', type: 'rectangle', x: 5, y: 5 }] });
	// A board file is the engine's document file with two fields in front.
	const file = toBoardFile('A board', editor.store.snapshot());
	const other = boardEditor();
	other.loadDocument(file.records);
	assert.deepEqual(
		other.getShapes().map((s) => s.id),
		['a']
	);
	// The engine's own file has no `format`, and its page may have another id.
	const plain = editor.getDocument();
	const renamed = {
		...plain,
		records: plain.records.map((r) =>
			r.type === 'page'
				? { ...r, id: 'page:other' }
				: r.type === 'shape'
					? { ...r, parentId: 'page:other' }
					: r
		)
	};
	assert.deepEqual(
		parseBoardFile(renamed).shapes.map((s) => [s.id, s.parentId]),
		[['a', 'page:main']]
	);
});

test('a file that is not a board, holds more than a board can, or a broken shape, is refused', () => {
	const file = toBoardFile('x', applyOpsShapes());
	const page = file.records[0];
	const shape = file.records[1] as ShapeRecord;
	assert.equal(
		code(() => parseBoardFile('not json')),
		'file_invalid'
	);
	assert.equal(
		code(() => parseBoardFile({ format: 'something-else', version: 1, records: [] })),
		'file_invalid'
	);
	assert.equal(
		code(() => parseBoardFile({ format: 'tiles-board', version: 99, records: [] })),
		'file_invalid'
	);
	assert.equal(
		code(() => parseBoardFile({ format: 'tiles-board', version: 1, records: 'none' })),
		'file_invalid'
	);
	assert.equal(
		code(() => parseBoardFile({ format: 'tiles-board', records: [] })),
		'file_invalid'
	);
	assert.equal(
		code(() => parseBoardFile({ ...file, records: [page, { ...page, id: 'page:two' }, shape] })),
		'file_invalid'
	);
	assert.equal(
		code(() =>
			parseBoardFile({ ...file, records: [page, shape, { id: 'asset:1', type: 'asset' }] })
		),
		'file_invalid'
	);
	assert.equal(
		code(() => parseBoardFile({ ...file, records: [page, { ...shape, kind: 'image' }] })),
		'file_invalid'
	);
	assert.equal(
		code(() => checkShapes([{ ...shape, kind: 'hologram' }])),
		'shape_invalid'
	);
	assert.equal(
		code(() => checkShapes([{ ...shape, x: null }])),
		'shape_invalid'
	);
	assert.equal(
		code(() => checkShapes([{ ...shape, index: '!!' }])),
		'shape_invalid'
	);
	assert.equal(
		code(() => checkShapes([{ ...shape, parentId: 'shape:elsewhere' }])),
		'shape_invalid'
	);
	assert.equal(
		code(() => checkShapes([{ ...shape, style: { color: 'orange' } }])),
		'shape_invalid'
	);
	assert.equal(
		code(() => checkShapes([{ ...shape, props: { ...shape.props, w: 'wide' } }])),
		'shape_invalid'
	);
	assert.equal(
		code(() => checkShapes([shape, shape])),
		'shape_invalid'
	);
	assert.equal(checkShapes([shape]).length, 1);
	assert.equal(parseBoardFile(file).shapes.length, 1);
});

function applyOpsShapes(): DrawRecord[] {
	const editor = boardEditor();
	applyOps(editor, { add: [{ id: 'a', type: 'rectangle', x: 0, y: 0 }] });
	return editor.store.snapshot();
}

test('a board holds the kinds it names, and no kind the engine grew since', () => {
	const editor = boardEditor();
	for (const kind of ['geo', 'draw', 'line', 'text', 'note', 'image', 'frame', 'group'])
		assert.ok(editor.hasUtil(kind), kind);
	for (const kind of ['link']) assert.equal(editor.hasUtil(kind), false, kind);
	assert.equal(BOARD_PLUGINS.length, 11);
});

test('an edit conflicts with every changed shape it writes over, named or not', () => {
	const editor = boardEditor();
	applyOps(editor, {
		add: [
			{ id: 'f', type: 'frame', x: 0, y: 0, w: 400, h: 300 },
			{ id: 'child', type: 'rectangle', x: 10, y: 10, parent: 'f' },
			{ id: 'far', type: 'rectangle', x: 900, y: 0 },
			{ id: 'tied', type: 'arrow', from: 'child', to: 'far' },
			{ id: 'alone', type: 'ellipse', x: 0, y: 900 }
		]
	});
	// The agent read at rev 5. Since then a person changed the child (rev 7) and the lone one (rev 8).
	const revs = new Map([
		['f', 1],
		['child', 7],
		['far', 1],
		['tied', 1],
		['alone', 8]
	]);
	// Removing the frame takes the child with it: that is the person's change, written over.
	const removal = applyOps(editor, { remove: ['f'] });
	assert.deepEqual(removal.remove.sort(), ['child', 'f']);
	assert.deepEqual(changedSince(removal, revs, 5), ['child']);
	assert.deepEqual(changedSince(removal, revs, 7), []);
	// A change to a shape nobody touched is fine, and so is a brand-new shape.
	const quiet = applyOps(editor, {
		update: [{ id: 'far', color: 'red' }],
		add: [{ type: 'text', x: 0, y: 0, text: 'New' }]
	});
	assert.deepEqual(changedSince(quiet, revs, 5), []);
	assert.deepEqual(changedSince(applyOps(editor, { update: [{ id: 'alone', x: 1 }] }), revs, 5), [
		'alone'
	]);
});

// ── Sync ──────────────────────────────────────────────────────────────────────────────────

/** A made-up server: one board, last write wins per shape, as convex/lib/boards.ts does it. */
class Server {
	rev = 0;
	rows = new Map<string, { json: string; rev: number }>();
	fail = false;
	write(put: RecordInput[], remove: string[]): number {
		if (this.fail) throw new Error('offline');
		this.rev++;
		for (const id of remove) this.rows.delete(id);
		for (const r of put) this.rows.set(r.id, { json: r.json, rev: this.rev });
		return this.rev;
	}
	state(): ServerState {
		return { rev: this.rev, records: [...this.rows].map(([id, r]) => ({ id, ...r })) };
	}
}

/** A browser: an editor, its sync, and a queue the test runs by hand. */
function browser(server: Server) {
	const editor = boardEditor();
	const queue: (() => void)[] = [];
	const statuses: string[] = [];
	const sync = new LiveSync<DrawRecord>({
		store: editor.store as Store<DrawRecord>,
		send: async (put, remove) => server.write(put, remove),
		...boardSync(editor),
		onStatus: (s) => statuses.push(s),
		schedule: (fn) => queue.push(fn)
	});
	/** Runs what is scheduled and lets the sends settle. */
	const settle = async () => {
		for (let i = 0; i < 10; i++) {
			while (queue.length) queue.shift()!();
			await new Promise((r) => setImmediate(r));
		}
	};
	const shapes = () =>
		editor
			.getShapes()
			.map((s) => `${s.id}@${s.x}`)
			.sort();
	return { editor, sync, settle, statuses, shapes };
}

test('what one browser draws, the other sees', async () => {
	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	a.editor.createShape({ id: 'one', kind: 'geo', x: 10, y: 10 });
	assert.equal(a.sync.status, 'saving');
	await a.settle();
	assert.equal(a.sync.status, 'saved');
	b.sync.receive(server.state());
	assert.deepEqual(b.shapes(), ['one@10']);
	// B moves it; A follows.
	b.editor.updateShape('one', { x: 99 });
	await b.settle();
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['one@99']);
	// A removes it; B follows.
	a.editor.deleteShapes(['one']);
	await a.settle();
	b.sync.receive(server.state());
	assert.deepEqual(b.shapes(), []);
	assert.equal(server.rows.size, 0);
});

test('a remote change does not echo back to the server', async () => {
	const server = new Server();
	const a = browser(server);
	const b = browser(server);
	a.editor.createShape({ id: 'one', kind: 'geo', x: 1, y: 1 });
	await a.settle();
	const rev = server.rev;
	b.sync.receive(server.state());
	await b.settle();
	a.sync.receive(server.state());
	await a.settle();
	assert.equal(server.rev, rev);
	assert.equal(b.sync.pending, false);
});

test('a shape being changed here is not pulled back by an older server state', async () => {
	const server = new Server();
	const a = browser(server);
	a.editor.createShape({ id: 'one', kind: 'geo', x: 1, y: 1 });
	await a.settle();
	const before = server.state();
	a.sync.receive(before);
	// The person drags; the server state from before the drag arrives again.
	a.editor.updateShape('one', { x: 50 });
	a.sync.receive(before);
	assert.deepEqual(a.shapes(), ['one@50']);
	await a.settle();
	// Sent, but the state that shows it has not arrived yet: the older one must still not win.
	a.sync.receive(before);
	assert.deepEqual(a.shapes(), ['one@50']);
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['one@50']);
});

test("an agent's change to a shape wins once the person lets go of it", async () => {
	const server = new Server();
	const a = browser(server);
	a.editor.createShape({ id: 'one', kind: 'geo', x: 1, y: 1 });
	await a.settle();
	a.sync.receive(server.state());
	// The agent moves it on the server.
	const moved = { ...(JSON.parse(server.rows.get('one')!.json) as ShapeRecord), x: 700 };
	server.write([{ id: 'one', json: JSON.stringify(moved) }], []);
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['one@700']);
	// And adds one, and removes it again.
	server.write([{ id: 'two', json: JSON.stringify({ ...moved, id: 'two', x: 5 }) }], []);
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['one@700', 'two@5']);
	server.write([], ['two']);
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['one@700']);
});

test('a failed send keeps the change and goes through on retry', async () => {
	const server = new Server();
	const a = browser(server);
	server.fail = true;
	a.editor.createShape({ id: 'one', kind: 'geo', x: 1, y: 1 });
	await a.settle();
	assert.equal(a.sync.status, 'failed');
	assert.equal(server.rows.size, 0);
	// The server's (empty) state must not remove what was not saved.
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['one@1']);
	server.fail = false;
	a.sync.retry();
	await a.settle();
	assert.equal(a.sync.status, 'saved');
	assert.equal(server.rows.size, 1);
});

test('a refused change that is taken back while it was on its way does not stay refused', async () => {
	const server = new Server();
	// The server refuses writes for now, and answers slowly: the send is held until released.
	let release: () => void = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	const write = server.write.bind(server);
	server.write = (put, remove) => {
		if (put.length > 0) throw new Error('no room');
		return write(put, remove);
	};
	const editor = boardEditor();
	const queue: (() => void)[] = [];
	const sync = new LiveSync<DrawRecord>({
		store: editor.store as Store<DrawRecord>,
		send: async (put, remove) => {
			if (put.length > 0) await held;
			return server.write(put, remove);
		},
		...boardSync(editor),
		schedule: (fn) => queue.push(fn)
	});
	const settle = async () => {
		for (let i = 0; i < 10; i++) {
			while (queue.length) queue.shift()!();
			await new Promise((r) => setImmediate(r));
		}
	};
	editor.createShape({ id: 'one', kind: 'geo', x: 1, y: 1 });
	await settle();
	// Still on its way; the person takes the change back.
	editor.deleteShapes(['one']);
	release();
	await settle();
	assert.equal(sync.status, 'saved');
	assert.equal(sync.pending, false);
	// A refusal with nothing changed meanwhile stays a refusal, until Retry.
	editor.createShape({ id: 'two', kind: 'geo', x: 2, y: 2 });
	await settle();
	assert.equal(sync.status, 'failed');
});

test('a pen stroke is sent when the pen lifts, not while it moves', async () => {
	const server = new Server();
	const a = browser(server);
	a.editor.createShape({
		id: 'ink',
		kind: 'draw',
		x: 0,
		y: 0,
		props: { points: [[0, 0, 0.5]], pen: false, done: false }
	});
	await a.settle();
	assert.equal(server.rows.size, 0);
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['ink@0']);
	a.editor.updateShape('ink', {
		props: {
			points: [
				[0, 0, 0.5],
				[9, 9, 0.5]
			],
			done: true
		}
	});
	await a.settle();
	assert.equal(server.rows.size, 1);
	assert.equal(a.sync.status, 'saved');
});

test('a record of a kind this board cannot draw is left out, not crashed on', () => {
	const server = new Server();
	const a = browser(server);
	const alien = {
		id: 'x',
		type: 'shape',
		kind: 'hologram',
		parentId: 'page:main',
		index: 'a1',
		x: 0,
		y: 0,
		style: {},
		props: {}
	};
	server.write(
		[
			{ id: 'x', json: JSON.stringify(alien) },
			{ id: 'y', json: '{broken' }
		],
		[]
	);
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), []);
});

test('what the engine makes for itself and never sends is not removed by the server', () => {
	const server = new Server();
	const a = browser(server);
	// Put as a remote change, the way the engine makes its first page: the sync never sends it.
	const local = {
		id: 'local',
		type: 'shape',
		kind: 'geo',
		parentId: 'page:main',
		index: 'a1',
		x: 3,
		y: 0,
		style: {},
		props: { geo: 'rectangle', w: 1, h: 1 }
	};
	a.editor.store.put([local as unknown as ShapeRecord], 'remote');
	a.sync.receive(server.state());
	assert.deepEqual(a.shapes(), ['local@3']);
});

test('leaving the board still sends what was not sent yet', async () => {
	const server = new Server();
	const a = browser(server);
	a.editor.createShape({ id: 'last', kind: 'geo', x: 7, y: 7 });
	// The page goes away before the change was sent.
	a.sync.dispose();
	await a.settle();
	assert.equal(server.rows.size, 1);
	// And a stroke the pen never lifted from goes as far as it got.
	const b = browser(server);
	b.editor.createShape({
		id: 'ink',
		kind: 'draw',
		x: 0,
		y: 0,
		props: { points: [[0, 0, 0.5]], pen: false, done: false }
	});
	await b.settle();
	assert.equal(server.rows.has('ink'), false);
	b.sync.dispose();
	await b.settle();
	assert.equal(server.rows.has('ink'), true);
	// After leaving, what the server says changes nothing here.
	b.sync.receive({ rev: 99, records: [] });
	assert.deepEqual(b.shapes(), ['ink@0']);
});

test('a picture is the engine’s image, and what it shows a record beside it', () => {
	const ref = 'picture:k1-1200x800';
	const editor = boardEditor();
	const { put, added } = applyOps(editor, {
		add: [
			{ id: 'p1', type: 'picture', x: 10, y: 20, picture: ref, text: 'The counter' },
			{ id: 'p2', type: 'picture', x: 0, y: 0, picture: ref, w: 300 },
			{ id: 'a1', type: 'arrow', from: 'p1', to: 'p2' }
		]
	});
	assert.deepEqual(added, ['p1', 'p2', 'a1']);
	const image = (id: string) => editor.getShape(id)!;
	const asset = (id: string) => editor.store.get(image(id).props.assetId) as AssetRecord;
	assert.equal(image('p1').kind, 'image');
	assert.deepEqual([image('p1').props.w, image('p1').props.h], [560, (560 * 800) / 1200]);
	assert.deepEqual([image('p2').props.w, image('p2').props.h], [300, 200]);
	assert.deepEqual([asset('p1').src, asset('p1').name], [ref, 'The counter']);
	assert.equal(put.filter((r) => r.type === 'asset').length, 2);
	const seen = describeShapes(editor).find((s) => s.id === 'p1')!;
	assert.deepEqual([seen.type, seen.picture, seen.text], ['picture', ref, 'The counter']);
	assert.equal(boardText(asset('p1')), 'The counter');
	for (const bad of [{}, { picture: 'https://example.com/a.png' }, { picture: 7 }]) {
		assert.equal(
			code(() => applyOps(boardEditor(), { add: [{ type: 'picture', x: 0, y: 0, ...bad }] })),
			'shape_invalid'
		);
	}
	assert.equal(
		code(() => applyOps(editor, { update: [{ id: 'a1', picture: ref }] })),
		'shape_invalid'
	);
	// Another picture, and other words, one at a time.
	applyOps(editor, { update: [{ id: 'p2', picture: 'picture:k2-30x20' }] });
	applyOps(editor, { update: [{ id: 'p2', text: 'Other' }] });
	assert.deepEqual([asset('p2').src, asset('p2').name], ['picture:k2-30x20', 'Other']);

	// The sync takes both records, and nothing that shows something from an address.
	const { carries, read, waits } = boardSync(editor);
	const of = (r: AssetRecord) => read(JSON.stringify(r), r.id);
	assert.ok(carries(asset('p1')) && carries(image('p1')) && of(asset('p1')));
	assert.equal(of({ ...asset('p1'), src: 'https://example.com/a.png' }), undefined);
	assert.ok(waits({ ...asset('p1'), src: 'data:image/png;base64,AA==' }) && !waits(asset('p1')));

	// With its files it is the engine's own document, and reads back as the same board.
	const { type, bytes } = readPicture(sample('webp'));
	const url = dataUrl(type, bytes);
	const file = toBoardFile('A board', editor.store.snapshot(), new Map([['k1', url]]));
	const inFile = file.records.filter((r) => r.type === 'asset');
	assert.deepEqual(
		inFile.map((r) => [r.name, r.src]).sort(),
		[
			['Other', 'picture:k2-30x20'],
			['The counter', url]
		],
		'what no image shows any more is left out'
	);
	const engine = new Editor({ plugins: corePlugins });
	engine.loadDocument(JSON.parse(JSON.stringify(file.records)));
	assert.equal((engine.store.get(image('p1').props.assetId) as AssetRecord).src, url);
	const back = parseBoardFile(JSON.stringify(file));
	assert.deepEqual(back.pictures, { 1: url });
	const again = boardEditor([...back.assets, ...back.shapes]);
	const pictured = describeShapes(again).filter((s) => s.picture);
	assert.deepEqual(pictured.map((s) => [s.id, s.picture, s.text]).sort(), [
		['p1', 'picture:1-12x8', 'The counter'],
		['p2', 'picture:k2-30x20', 'Other']
	]);
	assert.deepEqual(
		toBoardFile('A board', again.store.snapshot(), new Map(Object.entries(back.pictures))),
		file
	);
});
