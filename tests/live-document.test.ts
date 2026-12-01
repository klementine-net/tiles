import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { Store } from '@klementine/svelte-draw/core';
import { bindLiveDocument, blockIds } from '../src/lib/kinds/document/live-editor.ts';
import { blocksToProse } from '../src/lib/kinds/document/prose.ts';
import { placedBlocks, type BlockRecord } from '../src/lib/kinds/document/records.ts';
import { documentSync } from '../src/lib/kinds/document/sync-rules.ts';
import { LiveSync, type RecordInput, type ServerState } from '../src/lib/live/sync.ts';

/*
 * A document open on a screen while the server changes it: the editor's binding
 * (live-editor.ts) and the sync (sync.ts) together, against a made-up server. What arrives from
 * elsewhere goes into the editor and is never this screen's own write; what the person types is.
 */

const row = (id: string, order: string, text: string): RecordInput => ({
	id,
	json: JSON.stringify({
		id,
		type: 'block',
		order,
		block: { type: 'paragraph', runs: text ? [{ text }] : [], text }
	})
});

/** A made-up server: one document, last write wins per block, as convex/lib/live.ts does it. */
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
	/** What the document says, block by block in reading order. */
	texts(): string[] {
		const records = [...this.rows.values()].map((r) => JSON.parse(r.json) as BlockRecord);
		return placedBlocks(records).map((block) => block.text);
	}
}

/**
 * A screen with the document open: the store, the sync with a queue the test runs by hand, and
 * the house editor bound to the store. TipTap runs without a page in node, so the binding is
 * handed a view that only dispatches; the schema, the block ids and every transaction are the
 * real ones.
 */
function open(t: TestContext, server: Server) {
	const store = new Store<BlockRecord>();
	const queue: (() => void)[] = [];
	let sent = 0;
	const sync = new LiveSync<BlockRecord>({
		store,
		...documentSync,
		send: async (put, remove) => {
			sent++;
			return server.write(put, remove);
		},
		schedule: (fn) => queue.push(fn)
	});
	sync.receive(server.state());

	const editor = new Editor({
		element: null,
		content: blocksToProse(placedBlocks(store.snapshot())),
		extensions: [StarterKit.configure({ link: false, underline: false }), blockIds()]
	});
	// Without a page TipTap holds its plugins back; the one that gives blocks their ids is needed.
	editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
	const view = {
		dom: { addEventListener: () => undefined, removeEventListener: () => undefined },
		composing: false,
		dispatch: (tr: Transaction) => editor.view.dispatch(tr)
	};
	const onPage = new Proxy(editor, {
		get(target, key) {
			if (key === 'isDestroyed') return false;
			if (key === 'view') return view;
			const value: unknown = Reflect.get(target, key, target);
			return typeof value === 'function' ? value.bind(target) : value;
		}
	});
	const unbind = bindLiveDocument(onPage, store);
	t.after(() => {
		unbind();
		editor.destroy();
	});

	return {
		sync,
		/** How many writes this screen has sent. */
		get sent() {
			return sent;
		},
		/** The server's state as it is now reaches this screen. */
		receive: () => sync.receive(server.state()),
		/** Runs what is scheduled and lets the sends settle. */
		async settle() {
			for (let i = 0; i < 10; i++) {
				while (queue.length) queue.shift()!();
				await new Promise((r) => setImmediate(r));
			}
		},
		/** The person types at the start of the first line. */
		type: (text: string) => editor.view.dispatch(editor.state.tr.insertText(text, 1)),
		/** What the paper shows, line by line. */
		texts: () => (editor.getJSON().content ?? []).map((node) => node.content?.[0]?.text ?? '')
	};
}

test('the sync alone: a block the person removed stays gone while older server states arrive', async () => {
	const server = new Server();
	server.write([row('first', 'a0', 'First words')], []);
	const store = new Store<BlockRecord>();
	const queue: (() => void)[] = [];
	/** The write on its way; the test lets it land when it chooses. */
	let land: (() => void) | undefined;
	const sync = new LiveSync<BlockRecord>({
		store,
		...documentSync,
		send: (put, remove) =>
			new Promise((resolve) => (land = () => resolve(server.write(put, remove)))),
		schedule: (fn) => queue.push(fn)
	});
	const texts = () => placedBlocks(store.snapshot()).map((block) => block.text);
	const turn = () => new Promise((r) => setImmediate(r));
	sync.receive(server.state());

	// The person replaces the text: one block goes, another comes. Not sent yet.
	store.transact(() => {
		store.remove(['first']);
		store.put([documentSync.read(row('second', 'a0', 'Second words').json, 'second')!]);
	}, 'user');
	// Someone else adds a block meanwhile: a newer server state that still holds „First words“.
	server.write([row('other', 'a1', 'Theirs')], []);
	sync.receive(server.state());
	assert.deepEqual(texts(), ['Second words', 'Theirs']);

	// The change is on its way; the server moves on again without it.
	queue.shift()!();
	server.write([row('other', 'a1', 'Theirs, changed')], []);
	const before = server.state();
	sync.receive(before);
	assert.deepEqual(texts(), ['Second words', 'Theirs, changed']);

	// It has landed, but the state that shows it has not arrived: the older one comes once more.
	land!();
	await turn();
	sync.receive(before);
	assert.deepEqual(texts(), ['Second words', 'Theirs, changed']);

	sync.receive(server.state());
	assert.deepEqual(texts(), ['Second words', 'Theirs, changed']);
	assert.deepEqual(server.texts(), ['Second words', 'Theirs, changed']);
	assert.equal(sync.pending, false);
});

test('what arrives from elsewhere is not sent back, also when the document is empty on the way', async (t) => {
	const server = new Server();
	server.write([row('second', 'a0', 'Second words')], []);
	const screen = open(t, server);
	assert.deepEqual(screen.texts(), ['Second words']);

	// A version is restored in two steps: what it does not hold goes, then what it holds comes.
	server.write([], ['second']);
	screen.receive();
	// The paper always shows a line; the one it shows for an empty document is nobody's record.
	assert.deepEqual(screen.texts(), ['']);
	assert.equal(screen.sync.pending, false);
	server.write([row('first', 'a0', 'First words')], []);
	screen.receive();
	assert.deepEqual(screen.texts(), ['First words']);
	assert.equal(screen.sync.pending, false);

	await screen.settle();
	assert.equal(screen.sent, 0);
	assert.deepEqual(server.texts(), ['First words']);
});

test('a version put back and taken back at once: the text that went does not return', async (t) => {
	const server = new Server();
	server.write([row('first', 'a0', 'First words')], []);
	const screen = open(t, server);

	// Restore: „First words“ goes, „Second words“ comes.
	server.write([], ['first']);
	screen.receive();
	server.write([row('second', 'a0', 'Second words')], []);
	screen.receive();
	// Undo, before anything this screen might have gathered is due: the same steps back.
	server.write([], ['second']);
	screen.receive();
	server.write([row('first', 'a0', 'First words')], []);
	screen.receive();

	await screen.settle();
	screen.receive();
	assert.deepEqual(server.texts(), ['First words']);
	assert.deepEqual(screen.texts(), ['First words']);
	assert.equal(screen.sent, 0);
});

test('the line an empty document shows becomes a record once the person writes in it', async (t) => {
	const server = new Server();
	server.write([row('second', 'a0', 'Second words')], []);
	const screen = open(t, server);
	server.write([], ['second']);
	screen.receive();

	screen.type('Mine');
	assert.equal(screen.sync.pending, true);
	await screen.settle();
	assert.equal(screen.sent, 1);
	assert.deepEqual(server.texts(), ['Mine']);

	// What arrives next stands beside it, and is still not this screen's to send.
	screen.receive();
	server.write([row('first', 'a0', 'First words')], []);
	screen.receive();
	assert.deepEqual(screen.texts().sort(), ['First words', 'Mine']);
	await screen.settle();
	assert.equal(screen.sent, 1);
	assert.deepEqual(server.texts().sort(), ['First words', 'Mine']);
});
