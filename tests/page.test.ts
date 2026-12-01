import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
	answer,
	BRIDGE,
	changeOf,
	initOf,
	readRequest,
	reply,
	requestId,
	Gate,
	type Request
} from '../src/lib/kinds/page/bridge.ts';
import { CLIENT_SCRIPT } from '../src/lib/kinds/page/client.ts';
import { PAGE_FORMAT, parsePageFile, toPageFile } from '../src/lib/kinds/page/file.ts';
import { FRAME_CSP, FRAME_SANDBOX, frameDocument, isHello } from '../src/lib/kinds/page/frame.ts';
import {
	checkHtml,
	itemChars,
	checkName,
	checkRecord,
	checkValue,
	itemId,
	PAGE_LIMITS,
	PAGE_VERSION,
	SOURCE_ID,
	type ItemRecord,
	type Json,
	type PageRecord
} from '../src/lib/kinds/page/model.ts';
import { openPageFile } from '../src/lib/kinds/page/open.ts';
import { applyPageOps, readPage, recordName, startRecords } from '../src/lib/kinds/page/ops.ts';
import { pageSync } from '../src/lib/kinds/page/sync-rules.ts';
import { htmlText, htmlTitle, pageText } from '../src/lib/kinds/page/text.ts';
import { ArtifactError } from '../src/lib/live/error.ts';

/*
 * The page: a small app whose screen is untrusted HTML in a locked frame, and whose data is the
 * tile's records, reached through messages. Checked here: what a record may be, that nothing
 * the frame sends is used unchecked, the conversation itself (the frame's script driven against
 * the host's functions, with no browser), the document the frame gets, and the page's file,
 * agent operations and words.
 */

/** The code something is refused with; 'ok' when it is not. */
function code(fn: () => unknown): string {
	try {
		fn();
		return 'ok';
	} catch (e) {
		if (e instanceof ArtifactError) return e.code;
		throw e;
	}
}

const item = (collection: string, key: string, value: Json): ItemRecord => ({
	id: itemId(collection, key),
	type: 'item',
	collection,
	key,
	value
});
const source = (html: string): PageRecord => ({ id: SOURCE_ID, type: 'source', html });

/** Something as plain data of this side (what crossed from the frame's own world compares by value). */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

// ── records ─────────────────────────────────────────────────────────────────────────────

test('a name is letters, digits, "_" and "-", up to what an id has room for', () => {
	assert.equal(checkName('todos', 'collection'), 'todos');
	assert.equal(checkName('a_B-9', 'key'), 'a_B-9');
	assert.equal(checkName('x'.repeat(PAGE_LIMITS.name), 'key'), 'x'.repeat(PAGE_LIMITS.name));
	for (const bad of ['', 'x'.repeat(PAGE_LIMITS.name + 1), 'a b', 'a:b', 'a/b', 'ä', 7, null]) {
		assert.equal(
			code(() => checkName(bad, 'key')),
			'item_invalid',
			String(bad)
		);
	}
	// The longest names still make an id the data layer takes (120 characters).
	const longest = 'x'.repeat(PAGE_LIMITS.name);
	assert.ok(itemId(longest, longest).length <= 120);
});

test('a value is plain JSON of a size and depth a page keeps, copied', () => {
	const given = { text: 'Soup', votes: [1, 2.5, null, true], by: { name: 'Ada' } };
	const kept = checkValue(given);
	assert.deepEqual(kept, given);
	assert.notEqual(kept, given);
	assert.equal(checkValue(null), null);
	assert.equal(checkValue('x'.repeat(PAGE_LIMITS.value - 2)), 'x'.repeat(PAGE_LIMITS.value - 2));

	const loop: Record<string, unknown> = {};
	loop.self = loop;
	let deep: unknown = 1;
	for (let i = 0; i < 21; i++) deep = [deep];
	for (const bad of [
		undefined,
		{ a: undefined },
		() => 1,
		NaN,
		Infinity,
		10n,
		new Date(0),
		new Map(),
		loop,
		deep,
		'x'.repeat(PAGE_LIMITS.value),
		Array.from({ length: PAGE_LIMITS.value }, () => 1)
	]) {
		assert.equal(
			code(() => checkValue(bad)),
			'item_invalid'
		);
	}
	// Twenty levels are fine.
	let fits: unknown = 1;
	for (let i = 0; i < 20; i++) fits = [fits];
	assert.equal(
		code(() => checkValue(fits)),
		'ok'
	);
});

test('a page’s HTML is text up to its limit, and may be empty', () => {
	assert.equal(checkHtml(''), '');
	assert.equal(checkHtml('<h1>Lunch</h1>'), '<h1>Lunch</h1>');
	assert.equal(
		code(() => checkHtml('x'.repeat(PAGE_LIMITS.html))),
		'ok'
	);
	assert.equal(
		code(() => checkHtml('x'.repeat(PAGE_LIMITS.html + 1))),
		'page_invalid'
	);
	assert.equal(
		code(() => checkHtml(undefined)),
		'page_invalid'
	);
});

test('a record is the source or an item under its own id; the rest is dropped or refused', () => {
	assert.deepEqual(checkRecord({ id: SOURCE_ID, type: 'source', html: '<p>Hi</p>', extra: 1 }), {
		id: SOURCE_ID,
		type: 'source',
		html: '<p>Hi</p>'
	});
	assert.deepEqual(checkRecord({ ...item('todos', 'a', { done: false }), junk: true }), {
		id: 'item:todos:a',
		type: 'item',
		collection: 'todos',
		key: 'a',
		value: { done: false }
	});
	const refused: [unknown, string][] = [
		[null, 'page_invalid'],
		[{ type: 'source', html: '' }, 'page_invalid'],
		[{ id: 'source:other', type: 'source', html: '' }, 'page_invalid'],
		[{ id: SOURCE_ID, type: 'source' }, 'page_invalid'],
		[{ id: SOURCE_ID, type: 'shape' }, 'page_invalid'],
		[{ ...item('todos', 'a', 1), id: 'item:todos:b' }, 'item_invalid'],
		[{ ...item('to dos', 'a', 1) }, 'item_invalid'],
		[{ ...item('todos', 'a', 1), value: undefined }, 'item_invalid'],
		// Null is „not there“: an item that is not there has no record.
		[item('todos', 'a', null), 'item_invalid']
	];
	for (const [record, expected] of refused) {
		assert.equal(
			code(() => checkRecord(record)),
			expected,
			JSON.stringify(record)
		);
	}
});

test('the sync takes a valid record under its id and leaves anything else out', () => {
	const record = item('todos', 'a', { text: 'Milk' });
	assert.deepEqual(pageSync.read(JSON.stringify(record), record.id), record);
	assert.equal(pageSync.read(JSON.stringify(record), 'item:todos:b'), undefined);
	assert.equal(pageSync.read('{not json', record.id), undefined);
	assert.equal(pageSync.read(JSON.stringify({ id: 'x', type: 'cell' }), 'x'), undefined);
	assert.equal(pageSync.carries(), true);
});

// ── the bridge, host side ────────────────────────────────────────────────────────────────

test('a message that is not a request of ours is ignored; one of ours is checked', () => {
	for (const other of [null, 'hi', 7, [], {}, { op: 'set', id: 1 }, { bridge: 'other', id: 1 }]) {
		assert.equal(readRequest(other), null);
	}
	assert.equal(readRequest({ bridge: BRIDGE, hello: true }), null);

	const say = (rest: Record<string, unknown>) => readRequest({ bridge: BRIDGE, ...rest });
	// What a request carries beyond its own fields is dropped.
	assert.deepEqual(
		say({ id: 3, op: 'set', collection: 'todos', key: 'a', value: { done: true }, junk: 'x' }),
		{ id: 3, op: 'set', collection: 'todos', key: 'a', value: { done: true } }
	);
	assert.deepEqual(say({ id: 4, op: 'remove', collection: 'todos', key: 'a', value: 1 }), {
		id: 4,
		op: 'remove',
		collection: 'todos',
		key: 'a'
	});
	// Setting null takes the item away.
	assert.deepEqual(say({ id: 5, op: 'set', collection: 'todos', key: 'a', value: null }), {
		id: 5,
		op: 'remove',
		collection: 'todos',
		key: 'a'
	});

	for (const id of [undefined, -1, 1.5, '1', Number.MAX_SAFE_INTEGER + 1, NaN]) {
		assert.equal(
			code(() => say({ id, op: 'remove', collection: 'todos', key: 'a' })),
			'argument_invalid'
		);
	}
	// A page only asks to change things: it reads from its own copy, and the host answers no read.
	for (const op of ['drop', 'all', 'list', 'get', undefined]) {
		assert.equal(
			code(() => say({ id: 1, op, collection: 'todos', key: 'a' })),
			'argument_invalid'
		);
	}
	assert.equal(
		code(() => say({ id: 1, op: 'remove', collection: 'to dos', key: 'a' })),
		'item_invalid'
	);
	assert.equal(
		code(() => say({ id: 1, op: 'remove', collection: 'todos', key: '' })),
		'item_invalid'
	);
	assert.equal(
		code(() => say({ id: 1, op: 'set', collection: 'todos', key: 'a' })),
		'item_invalid'
	);
	assert.equal(
		code(() => say({ id: 1, op: 'set', collection: 'todos', key: 'a', value: 'x'.repeat(30_000) })),
		'item_invalid'
	);

	// The id a refusal is answered under.
	assert.equal(requestId({ bridge: BRIDGE, id: 7, op: 'drop' }), 7);
	assert.equal(requestId({ bridge: BRIDGE, id: -1 }), null);
	assert.equal(requestId({ id: 7 }), null);
});

test('names that reach an object’s own machinery are no names', () => {
	// As a key of a plain object these write onto every object there is.
	for (const name of ['__proto__', 'constructor', 'prototype']) {
		assert.equal(
			code(() => checkName(name, 'collection')),
			'item_invalid'
		);
		assert.equal(
			code(() => checkName(name, 'key')),
			'item_invalid'
		);
		assert.equal(
			code(() =>
				readRequest({ bridge: BRIDGE, id: 1, op: 'set', collection: name, key: 'href', value: 'x' })
			),
			'item_invalid'
		);
		assert.equal(
			code(() => startRecords('<p>x</p>', JSON.parse(`{"${name}": {"href": "x"}}`))),
			'item_invalid'
		);
		assert.equal(
			pageSync.read(
				JSON.stringify({
					id: `item:${name}:href`,
					type: 'item',
					collection: name,
					key: 'href',
					value: 'x'
				}),
				`item:${name}:href`
			),
			undefined
		);
	}
	// And what is built from names stands on objects without a prototype, whatever comes.
	const data = toPageFile('P', startRecords('<p>x</p>', { toString: { valueOf: 'ok' } })).data;
	assert.equal(Object.getPrototypeOf(data), null);
	assert.equal(Object.getPrototypeOf(data.toString), null);
	assert.equal(data.toString.valueOf, 'ok');
	assert.equal(({} as Record<string, unknown>).href, undefined);
	// A key named like that inside a value is a key and nothing else.
	const value = checkValue(JSON.parse('{"__proto__": {"polluted": true}}')) as Record<
		string,
		unknown
	>;
	assert.equal(Object.hasOwn(value, '__proto__'), true);
	assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('a list longer than a value may be is refused before it is walked', () => {
	// A sparse array costs nothing to send; walking 2^32 holes would take minutes.
	const started = Date.now();
	assert.equal(
		code(() => checkValue(new Array(4294967295))),
		'item_invalid'
	);
	assert.equal(
		code(() =>
			readRequest({
				bridge: BRIDGE,
				id: 1,
				op: 'set',
				collection: 'a',
				key: 'b',
				value: [new Array(200_000_000)]
			})
		),
		'item_invalid'
	);
	assert.ok(Date.now() - started < 500);
	// Holes in a short list are nothing, written as null.
	const holed = [1, 2, 3];
	delete holed[1];
	assert.deepEqual(checkValue(holed), [1, null, 3]);
});

test('a request says what to change, within what a page may hold', () => {
	const held = { items: 3, chars: 300 };
	const milk = item('todos', 'a', { text: 'Milk' });
	const set: Request = { id: 1, op: 'set', collection: 'todos', key: 'c', value: { text: 'Tea' } };
	assert.deepEqual(answer(undefined, set, held), { put: item('todos', 'c', { text: 'Tea' }) });
	// The same value again changes nothing.
	assert.deepEqual(
		answer(
			milk,
			{ id: 1, op: 'set', collection: 'todos', key: 'a', value: { text: 'Milk' } },
			held
		),
		{}
	);
	assert.deepEqual(answer(milk, { id: 1, op: 'remove', collection: 'todos', key: 'a' }, held), {
		remove: 'item:todos:a'
	});
	assert.deepEqual(
		answer(undefined, { id: 1, op: 'remove', collection: 'todos', key: 'x' }, held),
		{}
	);

	// A full page takes no new item, and still takes a change to one it has.
	const full = { items: PAGE_LIMITS.items, chars: 300 };
	assert.equal(
		code(() => answer(undefined, set, full)),
		'artifact_too_large'
	);
	assert.deepEqual(
		answer(milk, { id: 1, op: 'set', collection: 'todos', key: 'a', value: 'changed' }, full).put,
		item('todos', 'a', 'changed')
	);

	// All its items together stay within one read of the tile: a value that would take the page
	// past that is refused, a smaller one for the same item is taken.
	const nearly = { items: 3, chars: PAGE_LIMITS.chars - 10 };
	assert.equal(
		code(() => answer(undefined, set, nearly)),
		'artifact_too_large'
	);
	const big = item('todos', 'a', 'x'.repeat(5000));
	assert.deepEqual(
		answer(big, { id: 1, op: 'set', collection: 'todos', key: 'a', value: 'small' }, nearly).put,
		item('todos', 'a', 'small')
	);
	assert.ok(itemChars(big) > 5000);
});

test('the gate lets a burst through, then a steady pace', () => {
	let now = 0;
	const gate = new Gate(2, 3, () => now);
	assert.deepEqual(
		[gate.allow(), gate.allow(), gate.allow(), gate.allow()],
		[true, true, true, false]
	);
	now += 500;
	assert.deepEqual([gate.allow(), gate.allow()], [true, false]);
	// A long quiet fills it up to the burst, never past it.
	now += 60_000;
	assert.deepEqual(
		[gate.allow(), gate.allow(), gate.allow(), gate.allow()],
		[true, true, true, false]
	);
	// A clock that steps back takes nothing away and gives nothing.
	now -= 5_000;
	assert.equal(gate.allow(), false);
	// The usual gate: 40 at once.
	const usual = new Gate(undefined, undefined, () => 0);
	assert.equal(Array.from({ length: 45 }, () => usual.allow()).filter(Boolean).length, 40);
});

test('answers and pushes are messages of the bridge', () => {
	assert.deepEqual(reply.ok(3, [1]), { bridge: BRIDGE, re: 3, ok: true, result: [1] });
	assert.deepEqual(reply.fail(3, 'item_invalid', 'No.'), {
		bridge: BRIDGE,
		re: 3,
		ok: false,
		code: 'item_invalid',
		detail: 'No.'
	});
	assert.deepEqual(changeOf(item('todos', 'a', { done: true }), false), {
		bridge: BRIDGE,
		event: 'change',
		collection: 'todos',
		key: 'a',
		value: { done: true }
	});
	assert.equal((changeOf(item('todos', 'a', 1), true) as { value: unknown }).value, null);
	assert.deepEqual(initOf({ name: 'Ada', hue: 'blue' }, [item('b', 'k', 2), item('a', 'k', 1)]), {
		bridge: BRIDGE,
		event: 'init',
		me: { name: 'Ada', hue: 'blue' },
		items: [
			{ collection: 'a', key: 'k', value: 1 },
			{ collection: 'b', key: 'k', value: 2 }
		]
	});
});

// ── the frame's document ─────────────────────────────────────────────────────────────────

test('the frame’s document puts the policy before everything, and nothing in our parts can end them', () => {
	const page = '<h1>Lunch</h1><script>tile.ready.then(() => 1)</script>';
	const doc = frameDocument(page, { styles: 'body { margin: 0 }', lang: 'de', dark: true });
	assert.ok(
		doc.startsWith(
			'<!doctype html><html lang="de" data-theme="dark"><head><meta http-equiv="Content-Security-Policy"'
		)
	);
	const policy = doc.indexOf('<meta http-equiv="Content-Security-Policy"');
	// The first element of the head, before any other meta, our style, our script and the page.
	assert.equal(doc.indexOf('<meta'), policy);
	for (const later of ['<meta charset', '<style>', '<script>', '<body>', page]) {
		assert.ok(doc.indexOf(later) > policy, later);
	}
	assert.ok(doc.includes(`content="${FRAME_CSP}"`));
	assert.ok(doc.endsWith(`<body>${page}</body></html>`));
	assert.ok(doc.includes('window.tile = {'));

	// A stylesheet that tries to close its element and start a script stays a stylesheet: the
	// one `</style>` is ours, after all of it, and the one script is ours.
	const hostile = 'p::after { content: "</style><script>alert(1)</script>" } /* <!-- */';
	const guarded = frameDocument('', { styles: hostile, lang: 'en', dark: false });
	assert.equal(guarded.split('</style>').length - 1, 1);
	assert.ok(guarded.indexOf('</style>') > guarded.indexOf('alert(1)'));
	assert.equal(guarded.split('</script>').length - 1, 1);
	assert.ok(guarded.indexOf('</script>') > guarded.indexOf('window.tile = {'));
	assert.ok(!guarded.includes('<!--'));
	assert.ok(guarded.includes('data-theme="light"'));

	// A language that is not one is not written into the tag.
	assert.ok(
		frameDocument('', { styles: '', lang: '"><script>', dark: false }).includes('<html lang="en"')
	);
	assert.ok(
		frameDocument('', { styles: '', lang: 'pt-BR', dark: false }).includes('<html lang="pt-BR"')
	);
});

test('the policy lets nothing out and the sandbox gives the frame no origin', () => {
	assert.ok(FRAME_CSP.startsWith("default-src 'none'"));
	assert.ok(FRAME_CSP.includes("form-action 'none'"));
	assert.ok(FRAME_CSP.includes("base-uri 'none'"));
	// Chrome does not know a `webrtc` directive and says so on every load: it is not in there.
	assert.ok(!FRAME_CSP.includes('webrtc'));
	// Nothing in it names an address or lets requests through.
	assert.ok(!/https?:|\*|connect-src|'self'|unsafe-eval/.test(FRAME_CSP));
	assert.ok(!FRAME_CSP.includes('"'));
	assert.deepEqual(FRAME_SANDBOX.split(' ').sort(), ['allow-forms', 'allow-scripts']);
});

test('the frame’s script sits in a script element as it is', () => {
	for (const never of ['</', '<!--', '`', '\\']) assert.ok(!CLIENT_SCRIPT.includes(never), never);
	assert.equal(isHello({ bridge: BRIDGE, hello: true }), true);
	assert.equal(isHello({ bridge: BRIDGE, id: 1, op: 'all' }), false);
	assert.equal(isHello({ hello: true }), false);
	assert.equal(isHello(null), false);
});

// ── the conversation: the frame's script against the host's functions ────────────────────

type Tile = {
	ready: Promise<void>;
	me: { name: string; hue: string } | null;
	key(): string;
	data: {
		all(): Promise<unknown>;
		list(collection: string): Promise<unknown>;
		get(collection: string, key: string): Promise<unknown>;
		set(collection: string, key: string, value: unknown): Promise<void>;
		remove(collection: string, key: string): Promise<void>;
		on(collection: string, fn: (items: unknown) => void): () => void;
	};
};

/** The frame's script running in a world of its own, with its parent, its clock and its messages in hand. */
function frame() {
	const posted: Record<string, unknown>[] = [];
	const handlers: ((event: { source: unknown; data: unknown }) => void)[] = [];
	const timers = new Map<number, { fn: () => void; ms: number }>();
	const logged: unknown[] = [];
	let timerId = 0;
	const timer = (fn: () => void, ms: number) => {
		timers.set(++timerId, { fn, ms });
		return timerId;
	};
	const parent = { postMessage: (message: unknown) => posted.push(plain(message) as never) };
	const world: Record<string, unknown> = {
		parent,
		addEventListener: (type: string, fn: (typeof handlers)[number]) => {
			if (type === 'message') handlers.push(fn);
		},
		setTimeout: timer,
		setInterval: timer,
		clearTimeout: (id: number) => timers.delete(id),
		clearInterval: (id: number) => timers.delete(id),
		crypto: {
			getRandomValues: (bytes: Uint8Array) => {
				for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 37 + 11) % 256;
				return bytes;
			}
		},
		console: { error: (e: unknown) => logged.push(e) },
		// The page's document, as far as the script touches it when it starts: a place to listen
		// for clicks (links to a place on the page) and the root it themes.
		document: {
			addEventListener: () => undefined,
			getElementById: () => null,
			documentElement: { dataset: {}, style: { setProperty: () => undefined } }
		}
	};
	world.window = world;
	vm.createContext(world);
	vm.runInContext(CLIENT_SCRIPT, world);
	return {
		tile: world.tile as Tile,
		posted,
		logged,
		parent,
		timers,
		/** A message arrives in the frame, from its parent unless said otherwise. */
		send: (data: unknown, from: unknown = parent) =>
			handlers.forEach((fn) => fn({ source: from, data })),
		/** Lets the timers of this length run (10000: a request's patience). */
		elapse: (ms: number) => {
			for (const [id, t] of [...timers]) {
				if (t.ms === ms) {
					timers.delete(id);
					t.fn();
				}
			}
		}
	};
}

/** Lets what is waiting on a resolved Promise run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const ME = { name: 'Ada', hue: 'var(--person-blue-ink)' };

test('the frame says hello, and is ready once the tile has answered', async () => {
	const f = frame();
	assert.deepEqual(f.posted, [{ bridge: BRIDGE, hello: true }]);
	assert.equal(isHello(f.posted[0]), true);
	assert.equal(f.tile.me, null);

	const heard: unknown[] = [];
	f.tile.data.on('todos', (items) => heard.push(plain(items)));
	let ready = false;
	void f.tile.ready.then(() => (ready = true));
	await settle();
	assert.deepEqual([ready, heard], [false, []]);

	// Hello is said again while nobody answers, and no more once someone has.
	f.elapse(500);
	assert.equal(f.posted.length, 2);

	f.send(initOf(ME, [item('todos', 'b', { text: 'Bread' }), item('todos', 'a', { text: 'Milk' })]));
	await settle();
	assert.equal(ready, true);
	assert.deepEqual(plain(f.tile.me), ME);
	// The listener that was waiting hears once, the items in key order.
	assert.deepEqual(heard, [
		[
			{ key: 'a', value: { text: 'Milk' } },
			{ key: 'b', value: { text: 'Bread' } }
		]
	]);
	f.elapse(500);
	assert.equal(f.posted.length, 2);

	// One that starts listening now hears at once.
	const late: unknown[] = [];
	f.tile.data.on('todos', (items) => late.push(plain(items)));
	assert.equal(late.length, 1);
	const none: unknown[] = [];
	f.tile.data.on('votes', (items) => none.push(plain(items)));
	assert.deepEqual(none, [[]]);
});

test('a change from anyone is told once: someone else’s, and the page’s own', async () => {
	const f = frame();
	f.send(initOf(ME, [item('todos', 'a', { text: 'Milk' })]));
	const heard: unknown[] = [];
	const stop = f.tile.data.on('todos', (items) => heard.push(plain(items)));
	assert.equal(heard.length, 1);

	// Someone else adds one; a change elsewhere is none of this listener's business.
	f.send(changeOf(item('todos', 'b', { text: 'Bread' }), false));
	f.send(changeOf(item('votes', 'x', 1), false));
	assert.equal(heard.length, 2);
	assert.deepEqual(heard[1], [
		{ key: 'a', value: { text: 'Milk' } },
		{ key: 'b', value: { text: 'Bread' } }
	]);
	// The same change again is nothing new.
	f.send(changeOf(item('todos', 'b', { text: 'Bread' }), false));
	assert.equal(heard.length, 2);

	// The page's own write: asked, and told only once the tile has taken it.
	let done = false;
	void f.tile.data.set('todos', 'c', { text: 'Tea' }).then(() => (done = true));
	const asked = f.posted.at(-1)!;
	assert.deepEqual(asked, {
		bridge: BRIDGE,
		id: asked.id,
		op: 'set',
		collection: 'todos',
		key: 'c',
		value: { text: 'Tea' }
	});
	await settle();
	assert.deepEqual([done, heard.length], [false, 2]);
	// The tile's word about the change and its answer both arrive; the listener hears once.
	f.send(changeOf(item('todos', 'c', { text: 'Tea' }), false));
	f.send(reply.ok(asked.id as number, null));
	await settle();
	assert.deepEqual([done, heard.length], [true, 3]);

	// With the answer alone (no word about the change), it is told once as well.
	void f.tile.data.remove('todos', 'a');
	const removal = f.posted.at(-1)!;
	assert.deepEqual([removal.op, removal.key], ['remove', 'a']);
	f.send(reply.ok(removal.id as number, null));
	await settle();
	assert.equal(heard.length, 4);
	assert.deepEqual(heard[3], [
		{ key: 'b', value: { text: 'Bread' } },
		{ key: 'c', value: { text: 'Tea' } }
	]);
	// Someone else removes one.
	f.send(changeOf(item('todos', 'b', null), true));
	assert.equal(heard.length, 5);

	// Reads answer from the same copy the listeners hear from.
	assert.deepEqual(plain(await f.tile.data.list('todos')), [{ key: 'c', value: { text: 'Tea' } }]);
	assert.deepEqual(plain(await f.tile.data.get('todos', 'c')), { text: 'Tea' });
	assert.equal(await f.tile.data.get('todos', 'a'), null);
	assert.deepEqual(plain(await f.tile.data.all()), [
		{ collection: 'todos', key: 'c', value: { text: 'Tea' } },
		{ collection: 'votes', key: 'x', value: 1 }
	]);

	// Stopped, it hears no more.
	stop();
	f.send(changeOf(item('todos', 'z', 1), false));
	assert.equal(heard.length, 5);
});

test('a refused or unanswered request rejects with the reason, and null means remove', async () => {
	const f = frame();
	f.send(initOf(ME, []));

	const refused = f.tile.data.set('todos', 'a', 1).catch((e: { code: string }) => e.code);
	f.send(reply.fail(f.posted.at(-1)!.id as number, 'artifact_too_large', 'Full.'));
	assert.equal(await refused, 'artifact_too_large');
	assert.equal(await f.tile.data.get('todos', 'a'), null);

	const silent = f.tile.data.set('todos', 'b', 1).catch((e: { code: string }) => e.code);
	f.elapse(10_000);
	assert.equal(await silent, 'timeout');
	// An answer that comes after all is to nobody.
	f.send(reply.ok(f.posted.at(-1)!.id as number, null));
	assert.equal(await f.tile.data.get('todos', 'b'), null);

	// What cannot be sent as JSON is refused before anything is sent.
	const before = f.posted.length;
	const bad = await f.tile.data.set('todos', 'c', undefined).catch((e: { code: string }) => e.code);
	assert.equal(bad, 'item_invalid');
	assert.equal(f.posted.length, before);

	void f.tile.data.set('todos', 'd', null);
	assert.deepEqual([f.posted.at(-1)!.op, 'value' in f.posted.at(-1)!], ['remove', false]);

	// A listener that throws stops nobody else.
	const heard: unknown[] = [];
	f.tile.data.on('votes', () => {
		throw new Error('broken listener');
	});
	f.tile.data.on('votes', (items) => heard.push(items));
	f.send(changeOf(item('votes', 'x', 1), false));
	assert.equal(heard.length, 2);
	assert.equal(f.logged.length, 2);
});

test('the frame listens to its parent and to nobody else', async () => {
	const f = frame();
	const stranger = {};
	let ready = false;
	void f.tile.ready.then(() => (ready = true));
	f.send(initOf({ name: 'Mallory', hue: 'red' }, [item('todos', 'evil', 1)]), stranger);
	f.send({ event: 'init', me: ME, items: [] });
	await settle();
	assert.deepEqual([ready, f.tile.me], [false, null]);

	f.send(initOf(ME, []));
	const heard: unknown[] = [];
	f.tile.data.on('todos', (items) => heard.push(items));
	f.send(changeOf(item('todos', 'evil', 1), false), stranger);
	assert.equal(heard.length, 1);

	let done = false;
	void f.tile.data.set('todos', 'a', 1).then(() => (done = true));
	f.send(reply.ok(f.posted.at(-1)!.id as number, null), stranger);
	await settle();
	assert.equal(done, false);
});

test('reads wait for the tile, and give up when it never answers', async () => {
	const f = frame();
	const early = f.tile.data.list('todos');
	const never = f.tile.data.get('todos', 'a').catch((e: { code: string }) => e.code);
	f.send(initOf(ME, [item('todos', 'a', 1)]));
	assert.deepEqual(plain(await early), [{ key: 'a', value: 1 }]);
	assert.equal(await never, 1);

	const lonely = frame();
	const waiting = lonely.tile.data.all().catch((e: { code: string }) => e.code);
	lonely.elapse(10_000);
	assert.equal(await waiting, 'timeout');
});

test('the tile read anew tells only the collections that differ', async () => {
	const f = frame();
	f.send(initOf(ME, [item('todos', 'a', 1), item('votes', 'x', 1)]));
	const todos: unknown[] = [];
	const votes: unknown[] = [];
	f.tile.data.on('todos', (items) => todos.push(plain(items)));
	f.tile.data.on('votes', (items) => votes.push(plain(items)));
	f.send(initOf(ME, [item('todos', 'a', 2), item('votes', 'x', 1)]));
	assert.deepEqual([todos.length, votes.length], [2, 1]);
	assert.deepEqual(todos[1], [{ key: 'a', value: 2 }]);
});

test('a new key is a name an item can be filed under', () => {
	const key = frame().tile.key();
	assert.equal(key.length, 16);
	assert.equal(checkName(key, 'key'), key);
});

test('the whole conversation: a page’s requests through the host’s checks and back', async () => {
	const f = frame();
	// The host as the view runs it: the items in a map, every message from the frame checked.
	const items = new Map<string, ItemRecord>([
		['item:todos:a', item('todos', 'a', { text: 'Milk' })]
	]);
	const gate = new Gate(20, 1, () => 0);
	const serve = () => {
		for (const message of f.posted.splice(0)) {
			if (isHello(message)) {
				f.send(initOf(ME, items.values()));
				continue;
			}
			const re = requestId(message);
			try {
				const request = readRequest(message);
				if (!request) continue;
				if (!gate.allow()) {
					f.send(reply.fail(request.id, 'too_fast', 'Slow down.'));
					continue;
				}
				const found = items.get(`item:${request.collection}:${request.key}`);
				const { put, remove } = answer(found, request, { items: items.size, chars: 0 });
				if (put) {
					items.set(put.id, put);
					f.send(changeOf(put, false));
				}
				if (remove) {
					const gone = items.get(remove)!;
					items.delete(remove);
					f.send(changeOf(gone, true));
				}
				f.send(reply.ok(request.id, null));
			} catch (e) {
				if (re === null || !(e instanceof ArtifactError)) throw e;
				f.send(reply.fail(re, e.code, e.message));
			}
		}
	};
	serve();
	await settle();

	const heard: unknown[] = [];
	f.tile.data.on('todos', (list) => heard.push(plain(list)));
	const added = f.tile.data.set('todos', 'b', { text: 'Bread' });
	serve();
	await added;
	assert.deepEqual(items.get('item:todos:b'), item('todos', 'b', { text: 'Bread' }));
	assert.equal(heard.length, 2);

	// A bad name is refused by the host, with its code, and nothing is kept.
	const bad = f.tile.data.set('to dos', 'c', 1).catch((e: { code: string }) => e.code);
	serve();
	assert.equal(await bad, 'item_invalid');
	assert.equal(items.size, 2);

	// The gate (one write at once here): the first write went through, the next is too fast.
	const fast = f.tile.data.remove('todos', 'a').catch((e: { code: string }) => e.code);
	serve();
	assert.equal(await fast, 'too_fast');
	assert.equal(items.size, 2);
	assert.equal(heard.length, 2);
});

// ── the file ─────────────────────────────────────────────────────────────────────────────

test('a page’s file brings the same page back, in the same order every time', () => {
	const records: PageRecord[] = [
		item('votes', 'b', { choice: 'Soup' }),
		source('<h1>Lunch</h1>'),
		item('votes', 'a', { choice: 'Salad' }),
		item('notes', 'n1', 'Bring cash')
	];
	const file = toPageFile('Lunch poll', records);
	// As it is written to disk (its data stand on objects without a prototype, so a name is
	// only ever a name; as JSON they are the same file).
	assert.deepEqual(JSON.parse(JSON.stringify(file)), {
		format: PAGE_FORMAT,
		title: 'Lunch poll',
		version: PAGE_VERSION,
		html: '<h1>Lunch</h1>',
		data: {
			notes: { n1: 'Bring cash' },
			votes: { a: { choice: 'Salad' }, b: { choice: 'Soup' } }
		}
	});
	assert.deepEqual(Object.keys(file.data), ['notes', 'votes']);
	assert.deepEqual(Object.keys(file.data.votes), ['a', 'b']);

	const back = parsePageFile(JSON.stringify(file));
	assert.equal(back.title, 'Lunch poll');
	assert.deepEqual(toPageFile('Lunch poll', back.records), file);
	assert.deepEqual(back.records[0], source('<h1>Lunch</h1>'));
	for (const record of back.records) assert.deepEqual(checkRecord(record), record);

	// A page with nothing in it is still a file, and a null in a file is no item.
	assert.deepEqual(parsePageFile(toPageFile('Empty', [])).records, [source('')]);
	assert.equal(parsePageFile({ ...file, data: { votes: { a: null, b: 1 } } }).records.length, 2);
});

test('a file that is no page’s, damaged or too big says so', () => {
	const file = toPageFile('Lunch', [source('<p>Hi</p>')]);
	const refused: [unknown, string][] = [
		['{not json', 'file_invalid'],
		[{ ...file, format: 'tiles-sheet' }, 'file_invalid'],
		[[], 'file_invalid'],
		[{ ...file, version: PAGE_VERSION + 1 }, 'file_invalid'],
		[{ ...file, version: '1' }, 'file_invalid'],
		[{ ...file, html: 7 }, 'file_invalid'],
		[{ ...file, html: 'x'.repeat(PAGE_LIMITS.html + 1) }, 'artifact_too_large'],
		[{ ...file, data: [] }, 'item_invalid'],
		[{ ...file, data: { 'to dos': {} } }, 'item_invalid'],
		[{ ...file, data: { todos: [] } }, 'item_invalid'],
		[{ ...file, data: { todos: { 'a b': 1 } } }, 'item_invalid'],
		[
			{
				...file,
				data: {
					todos: Object.fromEntries(
						Array.from({ length: PAGE_LIMITS.items + 1 }, (_, i) => [`k${i}`, i])
					)
				}
			},
			'artifact_too_large'
		]
	];
	for (const [input, expected] of refused) {
		assert.equal(
			code(() => parsePageFile(input)),
			expected
		);
	}
});

test('a file opens as a new page: HTML as its screen, its own JSON whole, others’ JSON not at all', () => {
	const html = '<!doctype html><title>Lunch &amp; more</title><h1>Lunch</h1>';
	const opened = openPageFile({ name: 'Poll.HTML', text: html })!;
	assert.equal(opened.title, 'Lunch & more');
	assert.equal(opened.schema, PAGE_VERSION);
	assert.deepEqual(
		opened.records.map((r) => [r.id, JSON.parse(r.json)]),
		[[SOURCE_ID, source(html)]]
	);
	// No title in it: the file's name will do (the importer's business).
	assert.equal(openPageFile({ name: 'poll.htm', text: '<h1>Lunch</h1>' })!.title, undefined);
	assert.equal(
		openPageFile({ name: 'poll.html', text: '<title> </title><h1>Lunch</h1>' })!.title,
		undefined
	);
	assert.equal(
		code(() => openPageFile({ name: 'big.html', text: 'x'.repeat(PAGE_LIMITS.html + 1) })),
		'artifact_too_large'
	);

	const file = toPageFile('Lunch poll', [source('<p>Hi</p>'), item('votes', 'a', 1)]);
	const own = openPageFile({ name: 'Lunch.page.json', text: JSON.stringify(file) })!;
	assert.equal(own.title, 'Lunch poll');
	assert.deepEqual(
		own.records.map((r) => r.id),
		[SOURCE_ID, 'item:votes:a']
	);
	for (const r of own.records) assert.deepEqual(pageSync.read(r.json, r.id)?.id, r.id);

	assert.equal(
		openPageFile({ name: 'sheet.json', text: '{"format":"tiles-sheet","cells":{}}' }),
		null
	);
	assert.equal(openPageFile({ name: 'list.json', text: '[1,2]' }), null);
	assert.equal(openPageFile({ name: 'notes.md', text: '# Hi' }), null);
	assert.equal(
		code(() => openPageFile({ name: 'broken.json', text: '{not json' })),
		'file_invalid'
	);
});

// ── what an agent does ───────────────────────────────────────────────────────────────────

test('a new page starts with its HTML and the items it is given', () => {
	assert.deepEqual(startRecords('<h1>Hi</h1>'), [source('<h1>Hi</h1>')]);
	assert.deepEqual(startRecords('<h1>Hi</h1>', { todos: { a: { text: 'Milk' }, b: null } }), [
		source('<h1>Hi</h1>'),
		item('todos', 'a', { text: 'Milk' })
	]);
	assert.equal(
		code(() => startRecords('x'.repeat(PAGE_LIMITS.html + 1))),
		'page_invalid'
	);
	assert.equal(
		code(() => startRecords('', 'todos')),
		'item_invalid'
	);
});

test('an agent’s edit puts and removes only what really differs', () => {
	const current: PageRecord[] = [
		source('<h1>Lunch</h1>'),
		item('votes', 'a', { choice: 'Salad' }),
		item('votes', 'b', { choice: 'Soup' }),
		item('notes', 'n1', 'Bring cash')
	];
	// The same page sent again changes nothing.
	assert.deepEqual(
		applyPageOps(current, {
			html: '<h1>Lunch</h1>',
			set: [{ collection: 'votes', key: 'a', value: { choice: 'Salad' } }]
		}),
		{ put: [], remove: [] }
	);
	assert.deepEqual(applyPageOps(current, {}), { put: [], remove: [] });

	assert.deepEqual(applyPageOps(current, { html: '<h1>Dinner</h1>' }), {
		put: [source('<h1>Dinner</h1>')],
		remove: []
	});
	// A page that never had a source gets one, even an empty one.
	assert.deepEqual(applyPageOps([], { html: '' }).put, [source('')]);

	assert.deepEqual(
		applyPageOps(current, {
			set: [
				{ collection: 'votes', key: 'b', value: { choice: 'Stew' } },
				{ collection: 'votes', key: 'c', value: { choice: 'Soup' } }
			]
		}),
		{
			put: [item('votes', 'b', { choice: 'Stew' }), item('votes', 'c', { choice: 'Soup' })],
			remove: []
		}
	);

	// One item; one that is not there (skipped); a whole collection.
	assert.deepEqual(
		applyPageOps(current, {
			remove: [
				{ collection: 'notes', key: 'n1' },
				{ collection: 'notes', key: 'nope' }
			]
		}),
		{ put: [], remove: ['item:notes:n1'] }
	);
	assert.deepEqual(applyPageOps(current, { remove: [{ collection: 'votes' }] }), {
		put: [],
		remove: ['item:votes:a', 'item:votes:b']
	});

	// Remove runs before set: a collection emptied and one item put back stays as that one.
	assert.deepEqual(
		applyPageOps(current, {
			remove: [{ collection: 'votes' }],
			set: [{ collection: 'votes', key: 'a', value: { choice: 'Salad' } }]
		}),
		{ put: [], remove: ['item:votes:b'] }
	);
	// Setting null takes the item away.
	assert.deepEqual(
		applyPageOps(current, { set: [{ collection: 'notes', key: 'n1', value: null }] }),
		{ put: [], remove: ['item:notes:n1'] }
	);
});

test('an edit that is not one, or makes the page too big, is refused whole', () => {
	const current = [source('')];
	const refused: [Parameters<typeof applyPageOps>[1], string][] = [
		[{ html: 7 }, 'page_invalid'],
		[{ set: {} }, 'argument_invalid'],
		[{ remove: 'votes' }, 'argument_invalid'],
		[{ set: ['votes'] }, 'argument_invalid'],
		[{ remove: [null] }, 'argument_invalid'],
		[{ set: [{ collection: 'votes', key: 'a b', value: 1 }] }, 'item_invalid'],
		[{ set: [{ collection: 'votes', key: 'a' }] }, 'item_invalid'],
		[{ remove: [{ key: 'a' }] }, 'item_invalid'],
		[
			{
				set: Array.from({ length: PAGE_LIMITS.items + 1 }, (_, i) => ({
					collection: 'rows',
					key: `k${i}`,
					value: i
				}))
			},
			'artifact_too_large'
		]
	];
	for (const [ops, expected] of refused) {
		assert.equal(
			code(() => applyPageOps(current, ops)),
			expected,
			JSON.stringify(ops).slice(0, 80)
		);
	}
});

test('an agent reads a page as its HTML and its data in order', () => {
	// As the door sends it (its data stand on objects without a prototype; as JSON the same).
	const sent = (records: PageRecord[]) => JSON.parse(JSON.stringify(readPage(records)));
	assert.deepEqual(sent([item('votes', 'b', 2), source('<h1>Lunch</h1>'), item('votes', 'a', 1)]), {
		html: '<h1>Lunch</h1>',
		data: { votes: { a: 1, b: 2 } },
		items: 2
	});
	assert.deepEqual(sent([]), { html: '', data: {}, items: 0 });
	assert.equal(recordName(SOURCE_ID), 'the page’s HTML');
	assert.equal(recordName('item:votes:a'), 'item votes/a');
	assert.equal(recordName('cell:A1'), 'cell:A1');
});

// ── words ────────────────────────────────────────────────────────────────────────────────

test('a page’s HTML fits a record as JSON too, not only by its length', () => {
	// Quotes and line breaks take two characters once written as JSON: 110,000 quotes are within
	// the length a page holds and past what one record takes.
	const quotes = '"'.repeat(110_000);
	assert.ok(quotes.length < PAGE_LIMITS.html);
	assert.equal(
		code(() => checkHtml(quotes)),
		'page_invalid'
	);
	assert.equal(
		code(() => startRecords(quotes)),
		'page_invalid'
	);
	assert.equal(
		code(() => applyPageOps([source('<p>x</p>')], { html: quotes })),
		'page_invalid'
	);
});

test('reading a page’s words takes time in line with its length, whatever it is made of', () => {
	// Each of these took seconds with a pattern that tried again from every „<“; the search
	// refresh has one second.
	const started = Date.now();
	for (const html of [
		'<'.repeat(PAGE_LIMITS.html),
		'<script '.repeat(22_000),
		'<!--'.repeat(45_000),
		'<title '.repeat(25_000),
		'<a <b <c '.repeat(20_000) + '>'
	]) {
		htmlText(html);
		htmlTitle(html);
	}
	assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
	// And it reads what a person reads.
	assert.equal(
		htmlText('<h1>Lunch</h1> <p>Soup &amp; bread</p><!-- note --><style>p{}</style>'),
		'Lunch Soup & bread'
	);
	assert.equal(
		htmlText('<p>Shown</p><SCRIPT type="x">let hidden = 1;</SCRIPT><p>too</p>'),
		'Shown too'
	);
	assert.equal(htmlText('<scripted>kept</scripted>'), 'kept');
	assert.equal(htmlText('a < b'), 'a');
	assert.equal(
		htmlTitle('<head><TITLE lang="en"> Lunch &amp; poll </TITLE></head>'),
		'Lunch & poll'
	);
	assert.equal(htmlTitle('<titlebar>no</titlebar><title>Yes</title>'), 'Yes');
	assert.equal(htmlTitle('<p>none</p>'), '');
	assert.equal(htmlTitle('<title>never closed'), '');
});

test('a page that is already past what it may hold can still be given new HTML, or be emptied', () => {
	// Two screens can each fill the last places at once: the page then holds a few too many.
	const over: PageRecord[] = [
		source('<p>x</p>'),
		...Array.from({ length: PAGE_LIMITS.items + 1 }, (_, i) => item('rows', `k${i}`, i))
	];
	assert.deepEqual(applyPageOps(over, { html: '<p>new</p>' }).put, [source('<p>new</p>')]);
	assert.equal(
		applyPageOps(over, { remove: [{ collection: 'rows' }] }).remove.length,
		PAGE_LIMITS.items + 1
	);
	assert.equal(
		code(() => applyPageOps(over, { set: [{ collection: 'rows', key: 'one-more', value: 1 }] })),
		'artifact_too_large'
	);
	// All its items together: an edit that adds past the room is refused.
	const big = 'x'.repeat(PAGE_LIMITS.value - 100);
	const nearly: PageRecord[] = Array.from(
		{ length: Math.floor(PAGE_LIMITS.chars / PAGE_LIMITS.value) },
		(_, i) => item('rows', `k${i}`, big)
	);
	assert.equal(
		code(() =>
			applyPageOps(nearly, {
				set: Array.from({ length: 3 }, (_, i) => ({ collection: 'more', key: `m${i}`, value: big }))
			})
		),
		'artifact_too_large'
	);
});

test('a page’s words are what its screen says and what its items hold', () => {
	const html = `<!doctype html><html><head><title>Lunch</title>
		<style>h1 { color: red } /* hidden words */</style></head>
		<body><!-- a comment --><h1>Lunch &amp; dinner</h1>
		<p>Fish &lt;or&gt; &quot;chips&quot;, it&#39;s &amp;lt; fine</p>
		<script>const secret = 'not shown'; if (1 < 2) document.title = '</p>';</script>
		<button onclick="go()">Vote</button></body></html>`;
	assert.equal(
		pageText(source(html)),
		'Lunch Lunch & dinner Fish <or> "chips", it\'s &lt; fine Vote'
	);
	// A script that is never closed hides everything after it.
	assert.equal(pageText(source('<p>Shown</p><script>let hidden = 1;')), 'Shown');
	assert.equal(pageText(source('x'.repeat(30_000))).length, 20_000);

	assert.equal(
		pageText(item('votes', 'a', { name: 'Ada', picks: ['Soup', { extra: 'Bread' }], count: 3 })),
		'Ada Soup Bread'
	);
	assert.equal(pageText(item('votes', 'a', 'x'.repeat(5_000))).length, 2_000);
	assert.equal(pageText(item('votes', 'a', 42)), '');
	assert.equal(pageText({ type: 'cell', input: 'Rent' }), '');
	assert.equal(pageText(null), '');
});
