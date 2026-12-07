/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KIND_IDS, type Kind } from '../src/lib/kinds/records';
import { ownHue } from '../src/lib/live/presence';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { threadStatus } from './notes';
import schema from './schema';

/*
 * Notes on a tile of any kind (on the screen: comments): where a thread is (a passage, a thing,
 * the whole tile), its number, where it stands between a person and an agent, and every field
 * `notes.list` and the agent's `document_notes` answer with for a passage note on a document,
 * which the document's screen and agents rely on.
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);

/** The error code a call fails with, or 'ok'. */
async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

const TOKEN_A = 'a'.repeat(40);
const TOKEN_B = 'b'.repeat(40);

/** One paragraph of a document, as a record. */
const paragraph = (id: string, text: string, order = 'a0') => ({
	id,
	json: JSON.stringify({
		id,
		type: 'block',
		order,
		block: { type: 'paragraph', runs: [{ text }], text }
	})
});

const TEXT = 'The harvest begins in the last week of September.';
const passage = {
	blockId: 'p1',
	start: 4,
	end: 11,
	exact: 'harvest',
	prefix: 'The ',
	suffix: ' begins'
};
const card = { record: 'card:revenue', about: 'Revenue by month' };

/**
 * Two people, each in a workspace of their own, each with one agent token; in the first one's
 * workspace a document of one paragraph.
 */
async function world() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
	await alice.mutation(api.tokens.create, { workspaceId: a, name: 'Agent A', token: TOKEN_A });
	await bob.mutation(api.tokens.create, { workspaceId: b, name: 'Agent B', token: TOKEN_B });
	const make = (kind: Kind, records?: { id: string; json: string }[]) =>
		alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: `A ${kind}`,
			content: { kind, schema: 1 },
			records
		});
	const document = await make('document', [paragraph('p1', TEXT)]);
	const aliceId = await t.run(
		async (ctx) =>
			(await ctx.db
				.query('users')
				.withIndex('by_token_identifier', (q) => q.eq('tokenIdentifier', 'test|alice'))
				.unique())!._id
	);

	const list = (artifactId: string) => alice.query(api.notes.list, { artifactId });
	/** A tile's threads as `notes.list` shows them: number, words, where each stands. */
	const threads = async (artifactId: string) =>
		(await list(artifactId))
			.filter((note) => !note.parentId)
			.map((note) => [note.n, note.text, note.status]);
	const read = (artifactId: string, token = TOKEN_A) =>
		t.query(api.agent.noteThreads, { token, artifactId });
	const answer = (artifactId: string, n: number, text: string, token = TOKEN_A) =>
		t.mutation(api.agent.answerNote, { token, artifactId, n, text });
	/** The artifact's row: its counters and the last number given. */
	const counters = (artifactId: Id<'artifacts'>) =>
		t.run(async (ctx) => {
			const row = (await ctx.db.get('artifacts', artifactId))!;
			return { all: row.noteCount, open: row.openNoteCount, seq: row.noteSeq };
		});
	return { t, alice, bob, a, b, aliceId, make, document, list, threads, read, answer, counters };
}

/**
 * Three threads as they were written before threads had numbers, put in out of order, with the
 * counters such a tile has: no `n`, no `on`, no `noteSeq`.
 */
async function legacy(w: Awaited<ReturnType<typeof world>>) {
	const { t, aliceId, document } = w;
	return t.run(async (ctx) => {
		const root = (text: string, createdAt: number) =>
			ctx.db.insert('notes', {
				artifactId: document,
				anchor: passage,
				text,
				authorId: aliceId,
				state: 'open',
				createdAt,
				updatedAt: createdAt
			});
		const third = await root('third', 3000);
		const first = await root('first', 1000);
		const second = await root('second', 2000);
		await ctx.db.insert('notes', {
			artifactId: document,
			parentId: first,
			anchor: passage,
			text: 'a reply',
			authorId: aliceId,
			state: 'open',
			createdAt: 1500,
			updatedAt: 1500
		});
		await ctx.db.patch('artifacts', document, { noteCount: 3, openNoteCount: 3 });
		return { first, second, third };
	});
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-01-05T09:00:00.000Z'));
});
afterEach(() => void vi.useRealTimers());

/** Time passes between two writes. */
const tick = () => vi.advanceTimersByTime(1000);

/**
 * The fields of a listed note the document's screen reads: all but its thread's number,
 * standing and thing, and whether an agent wrote it.
 */
function passageFields(note: Record<string, unknown>) {
	const { author, ...rest } = note;
	for (const other of ['n', 'status', 'on']) delete rest[other];
	const who = { ...(author as Record<string, unknown>) };
	delete who.agent;
	return { ...rest, author: who };
}

describe('a passage note on a document', () => {
	test('notes.list and document_notes answer with exactly these fields', async () => {
		const { t, alice, aliceId, document, list } = await world();
		const root = await alice.mutation(api.notes.add, {
			artifactId: document,
			anchor: passage,
			text: '  Which week exactly?  '
		});
		tick();
		const reply = await alice.mutation(api.notes.add, {
			artifactId: document,
			parentId: root,
			text: 'The 39th.'
		});
		const author = { name: 'Alice', hue: ownHue(aliceId) };

		const listed = await list(document);
		const [wrote, replied] = listed.map((note) => note.createdAt);
		expect(replied - wrote).toBeGreaterThan(0);
		expect(listed.map(passageFields)).toEqual([
			{
				id: root,
				anchor: passage,
				text: 'Which week exactly?',
				state: 'open',
				author,
				mine: true,
				createdAt: wrote,
				updatedAt: wrote
			},
			{
				id: reply,
				parentId: root,
				anchor: passage,
				text: 'The 39th.',
				state: 'open',
				author,
				mine: true,
				createdAt: replied,
				updatedAt: replied
			}
		]);

		expect(await t.query(api.agent.results, { token: TOKEN_A, artifactId: document })).toEqual({
			artifactId: document,
			title: 'A document',
			rev: 1,
			noteCount: 1,
			openCount: 1,
			notes: [
				{
					id: root,
					state: 'open',
					blockId: 'p1',
					blockType: 'paragraph',
					blockText: TEXT,
					kind: 'highlight',
					exact: 'harvest',
					prefix: 'The ',
					suffix: ' begins',
					detached: false,
					text: 'Which week exactly?',
					author: 'Alice',
					createdAt: new Date(wrote).toISOString(),
					replies: [
						{
							id: reply,
							text: 'The 39th.',
							author: 'Alice',
							createdAt: new Date(replied).toISOString()
						}
					]
				}
			]
		});
	});

	test('document_notes leaves out threads that are on no passage, and names an agent by its token', async () => {
		const { t, alice, document, answer } = await world();
		await alice.mutation(api.notes.add, { artifactId: document, text: 'On the whole plan' });
		await alice.mutation(api.notes.add, { artifactId: document, on: card, text: 'On a thing' });
		await alice.mutation(api.notes.add, { artifactId: document, anchor: passage, text: 'Why?' });
		tick();
		await answer(document, 3, 'Because of the frost.');

		const results = await t.query(api.agent.results, { token: TOKEN_A, artifactId: document });
		expect([results.noteCount, results.openCount]).toEqual([1, 1]);
		expect(results.notes.map((note) => [note.text, note.exact])).toEqual([['Why?', 'harvest']]);
		expect(results.notes[0].replies.map((r) => [r.author, r.text])).toEqual([
			['Agent A', 'Because of the frost.']
		]);
	});

	test('a row written before threads had numbers (a person, a passage, no number) is a valid row', async () => {
		const w = await world();
		const { first } = await legacy(w);
		const [note] = await w.list(w.document);
		expect(note).toMatchObject({ id: first, n: 1, status: 'open', anchor: passage, mine: true });
		expect(note.on).toBeUndefined();
		expect(note.author).toEqual({ name: 'Alice', hue: ownHue(w.aliceId), agent: false });
	});
});

describe('where a thread is', () => {
	test('on the whole tile, on a thing of it, or on a passage of a document', async () => {
		const { alice, document, list, read, counters } = await world();
		const add = (place: object, text: string) =>
			alice.mutation(api.notes.add, { artifactId: document, text, ...place });
		await add({}, 'Whole');
		tick();
		await add({ on: { record: ' p1 ', about: ' First paragraph ', detail: '  ' } }, 'Thing');
		tick();
		await add({ anchor: { ...passage, exact: 'something else' } }, 'Passage');

		const listed = await list(document);
		expect(listed.map((note) => [note.n, note.text, note.anchor, note.on])).toEqual([
			[1, 'Whole', undefined, undefined],
			// Trimmed, and a detail without words is left out.
			[2, 'Thing', undefined, { record: 'p1', about: 'First paragraph' }],
			// The words are the block's own at those offsets, whatever was sent.
			[3, 'Passage', passage, undefined]
		]);
		expect((await read(document)).comments.map((c) => [c.n, c.on])).toEqual([
			[1, { kind: 'whole' }],
			[2, { kind: 'record', record: 'p1', about: 'First paragraph' }],
			[3, { kind: 'passage', blockId: 'p1', exact: 'harvest' }]
		]);
		expect(await counters(document)).toEqual({ all: 3, open: 3, seq: 3 });
	});

	for (const kind of KIND_IDS) {
		test(`a ${kind} takes a note on the whole of it and on a thing of it`, async () => {
			const { alice, make, list, read, counters } = await world();
			const artifactId = await make(kind);
			await alice.mutation(api.notes.add, { artifactId, text: 'Whole' });
			tick();
			// A thing that has no record (a sheet's empty cell) takes a note as well.
			const on = { record: 'cell:B2', about: 'B2', detail: 'B2:C5' };
			await alice.mutation(api.notes.add, { artifactId, on, text: 'Thing' });

			expect((await list(artifactId)).map((note) => [note.n, note.on])).toEqual([
				[1, undefined],
				[2, on]
			]);
			const answered = await read(artifactId);
			expect([answered.kind, answered.open]).toEqual([kind, 2]);
			expect(answered.comments[1].on).toEqual({ kind: 'record', ...on });
			expect(await counters(artifactId)).toEqual({ all: 2, open: 2, seq: 2 });
		});
	}

	test('a note at a place of a thing: an agent reads the point beside the detail', async () => {
		const { alice, make, read } = await world();
		const artifactId = await make('slides');
		const on = { record: 'slide:1', about: 'A place on Slide 1', detail: 'at:0.25,0.5' };
		await alice.mutation(api.notes.add, { artifactId, on, text: 'Here' });
		expect((await read(artifactId)).comments[0].on).toEqual({
			kind: 'record',
			...on,
			at: { x: 0.25, y: 0.5 }
		});
	});

	test('a passage is a document’s alone, and a thread has one place', async () => {
		const { alice, make, document, list } = await world();
		const sheet = await make('sheet');
		const add = (artifactId: Id<'artifacts'>, place: object, text = 'A note') =>
			code(alice.mutation(api.notes.add, { artifactId, text, ...place }));

		expect(await add(sheet, { anchor: passage })).toBe('kind_mismatch');
		expect(await add(document, { anchor: passage, on: card })).toBe('argument_invalid');
		expect(await add(document, { anchor: { ...passage, blockId: 'gone' } })).toBe(
			'anchor_block_missing'
		);
		expect(await add(document, { anchor: { ...passage, end: 900 } })).toBe('anchor_out_of_range');

		const long = 'x'.repeat(201);
		for (const on of [
			{ record: '   ', about: 'Nothing' },
			{ record: long, about: 'Too long an id' },
			{ record: 'card:a', about: long },
			{ record: 'card:a', about: 'A card', detail: long }
		]) {
			expect(await add(sheet, { on })).toBe('argument_invalid');
		}
		expect(await add(sheet, { on: { record: 'x'.repeat(200), about: '' } })).toBe('ok');

		expect(await add(sheet, {}, '   ')).toBe('note_empty');
		expect(await add(sheet, {}, 'x'.repeat(16_001))).toBe('note_too_long');
		expect(await add(sheet, {}, 'x'.repeat(16_000))).toBe('ok');
		expect((await list(document)).length).toBe(0);
		expect((await list(sheet)).length).toBe(2);
	});

	test('a reply takes its thread’s place, whatever it is sent with', async () => {
		const { alice, make, document, list } = await world();
		const board = await make('board');
		const onThing = await alice.mutation(api.notes.add, {
			artifactId: board,
			on: card,
			text: 'Root'
		});
		tick();
		const reply = await alice.mutation(api.notes.add, {
			artifactId: board,
			parentId: onThing,
			on: { record: 'shape:other', about: 'Another shape' },
			text: 'Reply'
		});
		tick();
		// A reply to a reply hangs under the root.
		await alice.mutation(api.notes.add, { artifactId: board, parentId: reply, text: 'Again' });
		expect((await list(board)).map((note) => [note.text, note.parentId, note.on, note.n])).toEqual([
			['Root', undefined, card, 1],
			['Reply', onThing, card, undefined],
			['Again', onThing, card, undefined]
		]);

		const onPassage = await alice.mutation(api.notes.add, {
			artifactId: document,
			anchor: passage,
			text: 'Root'
		});
		const whole = await alice.mutation(api.notes.add, { artifactId: document, text: 'Whole' });
		tick();
		await alice.mutation(api.notes.add, { artifactId: document, parentId: onPassage, text: 'R1' });
		tick();
		await alice.mutation(api.notes.add, { artifactId: document, parentId: whole, text: 'R2' });
		const replies = (await list(document)).filter((note) => note.parentId);
		expect(replies.map((note) => [note.text, note.anchor, note.on])).toEqual([
			['R1', passage, undefined],
			['R2', undefined, undefined]
		]);
		// A thread of another tile is not one of this tile's.
		expect(
			await code(alice.mutation(api.notes.add, { artifactId: board, parentId: whole, text: 'X' }))
		).toBe('note_not_found');
	});
});

describe('a thread’s number', () => {
	test('1, 2, 3 in the order they were written, and never given again', async () => {
		const { alice, make, threads, counters } = await world();
		const slides = await make('slides');
		const ids: Id<'notes'>[] = [];
		for (const text of ['one', 'two', 'three']) {
			ids.push(await alice.mutation(api.notes.add, { artifactId: slides, text }));
			tick();
		}
		// A reply takes no number.
		await alice.mutation(api.notes.add, { artifactId: slides, parentId: ids[0], text: 'reply' });
		expect(await threads(slides)).toEqual([
			[1, 'one', 'open'],
			[2, 'two', 'open'],
			[3, 'three', 'open']
		]);

		await alice.mutation(api.notes.remove, { noteId: ids[1] });
		await alice.mutation(api.notes.remove, { noteId: ids[2] });
		tick();
		await alice.mutation(api.notes.add, { artifactId: slides, text: 'four' });
		expect(await threads(slides)).toEqual([
			[1, 'one', 'open'],
			[4, 'four', 'open']
		]);
		expect(await counters(slides)).toEqual({ all: 2, open: 2, seq: 4 });

		// Another tile counts for itself.
		const page = await make('page');
		await alice.mutation(api.notes.add, { artifactId: page, text: 'one' });
		expect(await threads(page)).toEqual([[1, 'one', 'open']]);
	});

	test('threads written before they had numbers show theirs at once, and keep them after a write', async () => {
		const w = await world();
		const { t, alice, document, threads, read, counters } = w;
		const { first, second, third } = await legacy(w);
		const numbered = [
			[1, 'first', 'open'],
			[2, 'second', 'open'],
			[3, 'third', 'open']
		];

		// Before any write: by when they were written, not by the order of their rows.
		expect(await threads(document)).toEqual(numbered);
		expect((await read(document)).comments.map((c) => [c.n, c.text, c.status])).toEqual(numbered);
		expect(await counters(document)).toEqual({ all: 3, open: 3, seq: undefined });
		const stored = () =>
			t.run(async (ctx) =>
				Promise.all(
					[first, second, third].map(async (id) => (await ctx.db.get('notes', id))?.n ?? null)
				)
			);
		expect(await stored()).toEqual([null, null, null]);

		// A write keeps them, and goes on counting after them.
		await alice.mutation(api.notes.add, { artifactId: document, text: 'fourth' });
		expect(await threads(document)).toEqual([...numbered, [4, 'fourth', 'open']]);
		expect(await stored()).toEqual([1, 2, 3]);
		expect(await counters(document)).toEqual({ all: 4, open: 4, seq: 4 });

		// Run again, nothing moves.
		await alice.mutation(api.notes.add, { artifactId: document, parentId: second, text: 'r' });
		expect(await stored()).toEqual([1, 2, 3]);
		expect(await counters(document)).toEqual({ all: 4, open: 4, seq: 4 });
	});

	test('a reply as the first write keeps the numbers that were shown', async () => {
		const w = await world();
		const { second } = await legacy(w);
		await w.alice.mutation(api.notes.add, {
			artifactId: w.document,
			parentId: second,
			text: 'reply'
		});
		expect(await w.threads(w.document)).toEqual([
			[1, 'first', 'open'],
			[2, 'second', 'open'],
			[3, 'third', 'open']
		]);
		expect(await w.counters(w.document)).toEqual({ all: 3, open: 3, seq: 3 });
	});

	test('a delete as the first write leaves the other threads their numbers', async () => {
		const w = await world();
		const { second } = await legacy(w);
		await w.alice.mutation(api.notes.remove, { noteId: second });
		expect(await w.threads(w.document)).toEqual([
			[1, 'first', 'open'],
			[3, 'third', 'open']
		]);
		await w.alice.mutation(api.notes.add, { artifactId: w.document, text: 'fourth' });
		expect((await w.threads(w.document)).map(([n]) => n)).toEqual([1, 3, 4]);
		expect(await w.counters(w.document)).toEqual({ all: 3, open: 3, seq: 4 });
	});

	test('an agent’s answer as the first write lands on the thread it read the number of', async () => {
		const w = await world();
		await legacy(w);
		const second = (await w.read(w.document)).comments.find((c) => c.text === 'second')!;
		expect(second.n).toBe(2);
		await w.answer(w.document, second.n, 'Done.');
		expect(await w.threads(w.document)).toEqual([
			[1, 'first', 'open'],
			[2, 'second', 'answered'],
			[3, 'third', 'open']
		]);
		expect(await w.counters(w.document)).toEqual({ all: 3, open: 3, seq: 3 });
	});

	test('a note left on a document’s old version stays unshown and takes no number', async () => {
		const w = await world();
		const { t, aliceId, document } = w;
		await t.run(async (ctx) => {
			const versionId = await ctx.db.insert('versions', {
				artifactId: document,
				n: 1,
				blocks: [],
				contentSha256: 'none',
				createdAt: 1
			});
			await ctx.db.insert('notes', {
				artifactId: document,
				versionId,
				anchor: passage,
				text: 'on an old version',
				authorId: aliceId,
				state: 'open',
				createdAt: 1,
				updatedAt: 1
			});
		});
		await w.alice.mutation(api.notes.add, { artifactId: document, text: 'first shown' });
		expect(await w.threads(document)).toEqual([[1, 'first shown', 'open']]);
		expect((await w.read(document)).comments.map((c) => c.n)).toEqual([1]);
	});
});

describe('where a thread stands', () => {
	test('open, answered by an agent, open again when a person replies, then resolved', async () => {
		const { alice, make, list, threads, read, answer, counters } = await world();
		const dashboard = await make('dashboard');
		const root = await alice.mutation(api.notes.add, {
			artifactId: dashboard,
			on: card,
			text: 'Show the year, not the month'
		});
		tick();
		const other = await alice.mutation(api.notes.add, { artifactId: dashboard, text: 'Later' });
		const stands = async () => {
			const answered = await read(dashboard);
			return [answered.open, ...answered.comments.map((c) => `${c.n} ${c.status}`)];
		};
		expect(await stands()).toEqual([2, '1 open', '2 open']);

		tick();
		const before = (await list(dashboard)).length;
		expect(await answer(dashboard, 1, '  It shows the year now.  ')).toEqual({
			artifactId: dashboard,
			n: 1,
			status: 'answered'
		});
		expect(await stands()).toEqual([1, '1 answered', '2 open']);
		expect(await threads(dashboard)).toEqual([
			[1, 'Show the year, not the month', 'answered'],
			[2, 'Later', 'open']
		]);
		// An answered thread is not done: the tile's counters go by what a person marked.
		expect(await counters(dashboard)).toEqual({ all: 2, open: 2, seq: 2 });

		// The agent's words in the list a screen reads: its token's name, nobody's own.
		const listed = await list(dashboard);
		expect(listed.length).toBe(before + 1);
		const reply = listed.find((note) => note.parentId === root)!;
		expect(reply).toMatchObject({
			text: 'It shows the year now.',
			on: card,
			state: 'open',
			author: { name: 'Agent A', hue: 0, agent: true },
			mine: false
		});
		expect(reply.author.picture).toBeUndefined();
		expect([reply.n, reply.status]).toEqual([undefined, undefined]);
		expect((await read(dashboard)).comments[0].replies).toEqual([
			{
				author: 'Agent A',
				agent: true,
				text: 'It shows the year now.',
				at: new Date(reply.createdAt).toISOString()
			}
		]);

		tick();
		await alice.mutation(api.notes.add, { artifactId: dashboard, parentId: root, text: 'Both?' });
		expect(await stands()).toEqual([2, '1 open', '2 open']);
		expect((await read(dashboard)).comments[0].replies.map((r) => [r.author, r.agent])).toEqual([
			['Agent A', true],
			['Alice', false]
		]);

		tick();
		await answer(dashboard, 1, 'Both now.');
		expect(await stands()).toEqual([1, '1 answered', '2 open']);

		// Done is a person's word; resolved threads come last.
		await alice.mutation(api.notes.setState, { noteId: root, state: 'resolved' });
		expect(await stands()).toEqual([1, '2 open', '1 resolved']);
		expect(await threads(dashboard)).toEqual([
			[1, 'Show the year, not the month', 'resolved'],
			[2, 'Later', 'open']
		]);
		expect(await counters(dashboard)).toEqual({ all: 2, open: 1, seq: 2 });

		// Opened again, it is where its last word left it.
		await alice.mutation(api.notes.setState, { noteId: other, state: 'resolved' });
		await alice.mutation(api.notes.setState, { noteId: root, state: 'open' });
		expect(await stands()).toEqual([0, '1 answered', '2 resolved']);
		expect(await counters(dashboard)).toEqual({ all: 2, open: 1, seq: 2 });
	});

	test('the last word decides, also between words of the same moment', () => {
		const person = (createdAt: number) => ({ createdAt });
		const agent = (createdAt: number) => ({ createdAt, tokenId: 'token' as Id<'tokens'> });
		const open = { state: 'open' as const, createdAt: 5 };

		expect(threadStatus(open, [])).toBe('open');
		expect(threadStatus(open, [agent(6)])).toBe('answered');
		expect(threadStatus(open, [agent(6), person(7)])).toBe('open');
		expect(threadStatus(open, [person(6), agent(7)])).toBe('answered');
		// Written in the same millisecond: the later row has the last word.
		expect(threadStatus(open, [agent(5)])).toBe('answered');
		expect(threadStatus(open, [agent(5), person(5)])).toBe('open');
		expect(threadStatus(open, [person(5), agent(5)])).toBe('answered');
		expect(threadStatus({ ...open, state: 'resolved' }, [person(6)])).toBe('resolved');
		expect(threadStatus({ ...open, state: 'resolved' }, [agent(6)])).toBe('resolved');
	});

	test('words of the same moment, through the functions: the one written last has the last word', async () => {
		const { alice, make, threads, answer } = await world();
		const page = await make('page');
		const root = await alice.mutation(api.notes.add, { artifactId: page, text: 'Root' });
		await answer(page, 1, 'Answer');
		expect(await threads(page)).toEqual([[1, 'Root', 'answered']]);
		await alice.mutation(api.notes.add, { artifactId: page, parentId: root, text: 'And?' });
		expect(await threads(page)).toEqual([[1, 'Root', 'open']]);
	});

	test('an answer moves the tile’s date, like a person’s reply', async () => {
		const { t, alice, make, answer } = await world();
		const sheet = await make('sheet');
		await alice.mutation(api.notes.add, { artifactId: sheet, text: 'Sum the column' });
		const updatedAt = () => t.run(async (ctx) => (await ctx.db.get('artifacts', sheet))!.updatedAt);
		const was = await updatedAt();
		tick();
		await answer(sheet, 1, 'Summed.');
		expect(await updatedAt()).toBeGreaterThan(was);
	});
});

describe('what an agent’s answer is refused for', () => {
	test('no such thread, a thread marked as done, no words, too many', async () => {
		const { alice, make, answer, read, list } = await world();
		const page = await make('page');
		const root = await alice.mutation(api.notes.add, { artifactId: page, text: 'Bigger title' });

		expect(await code(answer(page, 2, 'Done.'))).toBe('note_not_found');
		expect(await code(answer(page, 0, 'Done.'))).toBe('note_not_found');
		expect(await code(answer(page, 1, '   '))).toBe('note_empty');
		expect(await code(answer(page, 1, 'x'.repeat(16_001)))).toBe('note_too_long');

		await alice.mutation(api.notes.setState, { noteId: root, state: 'resolved' });
		expect(await code(answer(page, 1, 'Done.'))).toBe('note_resolved');
		expect((await list(page)).length).toBe(1);
		expect((await read(page)).comments[0].replies).toEqual([]);

		// A person opens it again, and the agent answers.
		await alice.mutation(api.notes.setState, { noteId: root, state: 'open' });
		expect(await code(answer(page, 1, 'x'.repeat(16_000)))).toBe('ok');
	});

	test('a tile out of the token’s reach, or no token', async () => {
		const { alice, make, answer, read } = await world();
		const board = await make('board');
		await alice.mutation(api.notes.add, { artifactId: board, text: 'Align the boxes' });

		// Another workspace's agent.
		expect(await code(read(board, TOKEN_B))).toBe('artifact_not_found');
		expect(await code(answer(board, 1, 'Done.', TOKEN_B))).toBe('artifact_not_found');
		// An id an agent made up.
		expect(await code(read('no-such-tile'))).toBe('artifact_not_found');
		expect(await code(answer('no-such-tile', 1, 'Done.'))).toBe('artifact_not_found');
		// A token nobody made.
		expect(await code(read(board, 'c'.repeat(40)))).toBe('token_invalid');
		expect(await code(answer(board, 1, 'Done.', 'c'.repeat(40)))).toBe('token_invalid');
		// The trash is out of an agent's reach.
		await alice.mutation(api.artifacts.trash, { artifactId: board });
		expect(await code(read(board))).toBe('artifact_not_found');
		expect(await code(answer(board, 1, 'Done.'))).toBe('artifact_not_found');
	});
});

describe('whose a note is', () => {
	test('an agent’s note is nobody’s to edit or delete; its thread’s author takes it along', async () => {
		const { t, alice, make, list, answer, counters } = await world();
		const slides = await make('slides');
		const root = await alice.mutation(api.notes.add, { artifactId: slides, text: 'Shorter' });
		tick();
		await answer(slides, 1, 'Cut to three lines.');
		const reply = (await list(slides)).find((note) => note.parentId === root)!;

		expect(await code(alice.mutation(api.notes.update, { noteId: reply.id, text: 'Mine' }))).toBe(
			'note_not_yours'
		);
		expect(await code(alice.mutation(api.notes.remove, { noteId: reply.id }))).toBe(
			'note_not_yours'
		);
		expect((await list(slides)).map((note) => note.text)).toEqual([
			'Shorter',
			'Cut to three lines.'
		]);

		await alice.mutation(api.notes.remove, { noteId: root });
		expect(await list(slides)).toEqual([]);
		expect(await t.run((ctx) => ctx.db.query('notes').take(10))).toEqual([]);
		expect(await counters(slides)).toEqual({ all: 0, open: 0, seq: 1 });
	});

	test('a person of another workspace reaches no note', async () => {
		const { alice, bob, make, list } = await world();
		const sheet = await make('sheet');
		const root = await alice.mutation(api.notes.add, { artifactId: sheet, text: 'Ours' });

		expect(await code(bob.query(api.notes.list, { artifactId: sheet }))).toBe('artifact_not_found');
		expect(await code(bob.mutation(api.notes.add, { artifactId: sheet, text: 'Theirs' }))).toBe(
			'artifact_not_found'
		);
		expect(
			await code(bob.mutation(api.notes.add, { artifactId: sheet, parentId: root, text: 'Theirs' }))
		).toBe('artifact_not_found');
		expect(await code(bob.mutation(api.notes.update, { noteId: root, text: 'Theirs' }))).toBe(
			'note_not_found'
		);
		expect(await code(bob.mutation(api.notes.remove, { noteId: root }))).toBe('note_not_found');
		expect(await code(bob.mutation(api.notes.setState, { noteId: root, state: 'resolved' }))).toBe(
			'note_not_found'
		);
		expect((await list(sheet)).map((note) => [note.text, note.state])).toEqual([['Ours', 'open']]);
	});
});

describe('the counters lists read', () => {
	test('count threads, on every kind: replies and answers leave them, done and delete move them', async () => {
		const { alice, a, make, answer, counters } = await world();
		const sheet = await make('sheet');
		const first = await alice.mutation(api.notes.add, { artifactId: sheet, text: 'one' });
		tick();
		const second = await alice.mutation(api.notes.add, {
			artifactId: sheet,
			on: card,
			text: 'two'
		});
		expect(await counters(sheet)).toEqual({ all: 2, open: 2, seq: 2 });

		await alice.mutation(api.notes.add, { artifactId: sheet, parentId: first, text: 'reply' });
		await answer(sheet, 2, 'answer');
		expect(await counters(sheet)).toEqual({ all: 2, open: 2, seq: 2 });

		// Marked as done twice is done once.
		await alice.mutation(api.notes.setState, { noteId: first, state: 'resolved' });
		await alice.mutation(api.notes.setState, { noteId: first, state: 'resolved' });
		expect(await counters(sheet)).toEqual({ all: 2, open: 1, seq: 2 });
		const row = (await alice.query(api.artifacts.list, { workspaceId: a })).find(
			(r) => r.id === sheet
		);
		expect([row?.noteCount, row?.openNoteCount]).toEqual([2, 1]);

		await alice.mutation(api.notes.remove, { noteId: first });
		expect(await counters(sheet)).toEqual({ all: 1, open: 1, seq: 2 });
		await alice.mutation(api.notes.remove, { noteId: second });
		expect(await counters(sheet)).toEqual({ all: 0, open: 0, seq: 2 });
	});

	test('a tile deleted for good takes all its notes, an agent’s among them', async () => {
		const { t, alice, make, answer } = await world();
		const board = await make('board');
		const kept = await make('sheet');
		await alice.mutation(api.notes.add, { artifactId: board, text: 'Whole' });
		await alice.mutation(api.notes.add, { artifactId: board, on: card, text: 'Thing' });
		await answer(board, 1, 'Done.');
		await alice.mutation(api.notes.add, { artifactId: kept, text: 'Stays' });

		await alice.mutation(api.artifacts.trash, { artifactId: board });
		await alice.mutation(api.artifacts.deleteForGood, { artifactId: board });
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		const left = await t.run((ctx) => ctx.db.query('notes').take(10));
		expect(left.map((note) => [note.artifactId, note.text])).toEqual([[kept, 'Stays']]);
	});
});
