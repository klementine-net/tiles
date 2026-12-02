/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { snippetOf } from './search';

/*
 * The places of the frame beyond the lists: a person's pinned tiles, the trash (restore,
 * delete for good, emptying, the daily clean-up), finding a tile by its title and its words,
 * and a tile's Info. Two people in two workspaces, so the walls between them are proven too.
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);

async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

const sheet = { kind: 'sheet' as const, schema: 1 };
const cell = (ref: string, input: string) => ({
	id: `cell:${ref}`,
	json: JSON.stringify({ id: `cell:${ref}`, type: 'cell', input })
});

async function world() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
	const make = async (title: string, workspaceId = a, who = alice) =>
		(await who.mutation(api.artifacts.create, {
			workspaceId,
			title,
			content: sheet
		})) as Id<'artifacts'>;
	return { t, alice, bob, a, b, make };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('pins', () => {
	test('a person pins and unpins their own; a trashed tile leaves the rail until restored', async () => {
		const { alice, bob, a, make } = await world();
		const one = await make('One');
		const two = await make('Two');
		await alice.mutation(api.pins.set, { artifactId: two, pinned: true });
		await alice.mutation(api.pins.set, { artifactId: one, pinned: true });
		await alice.mutation(api.pins.set, { artifactId: one, pinned: true });
		expect((await alice.query(api.pins.list, { workspaceId: a })).map((p) => p.title)).toEqual([
			'Two',
			'One'
		]);
		// Another workspace's tile cannot be pinned, nor its pins read.
		expect(await code(bob.mutation(api.pins.set, { artifactId: one, pinned: true }))).toBe(
			'artifact_not_found'
		);
		expect(await code(bob.query(api.pins.list, { workspaceId: a }))).toBe('workspace_not_found');

		await alice.mutation(api.artifacts.trash, { artifactId: two });
		expect((await alice.query(api.pins.list, { workspaceId: a })).map((p) => p.title)).toEqual([
			'One'
		]);
		await alice.mutation(api.artifacts.restore, { artifactId: two });
		expect((await alice.query(api.pins.list, { workspaceId: a })).length).toBe(2);

		await alice.mutation(api.pins.set, { artifactId: one, pinned: false });
		await alice.mutation(api.pins.set, { artifactId: one, pinned: false });
		expect((await alice.query(api.pins.list, { workspaceId: a })).map((p) => p.title)).toEqual([
			'Two'
		]);
	});

	test('a template is not pinned', async () => {
		const { alice, make } = await world();
		const one = await make('One');
		const template = await alice.mutation(api.artifacts.copy, { artifactId: one, as: 'template' });
		expect(await code(alice.mutation(api.pins.set, { artifactId: template, pinned: true }))).toBe(
			'pin_not_allowed'
		);
	});
});

describe('every tile, page by page', () => {
	test('Home and a project reach past the newest 100, newest first, own workspace only', async () => {
		const { t, alice, bob, a, b } = await world();
		const project = await alice.mutation(api.projects.create, { workspaceId: a, name: 'Shop' });
		await t.run(async (ctx) => {
			const user = (await ctx.db.query('users').first())!;
			for (let i = 0; i < 130; i++) {
				await ctx.db.insert('artifacts', {
					workspaceId: a,
					projectId: i % 2 === 0 ? project : undefined,
					title: `T${i}`,
					kind: 'sheet',
					status: 'active',
					latestVersion: 1,
					noteCount: 0,
					openNoteCount: 0,
					createdBy: { kind: 'person', userId: user._id },
					createdAt: 0,
					updatedAt: 1000 + i
				});
			}
		});
		const all = async (projectId?: string) => {
			const titles: string[] = [];
			let cursor: string | null = null;
			for (;;) {
				const page: { page: { title: string }[]; isDone: boolean; continueCursor: string } =
					await alice.query(api.artifacts.listPage, {
						workspaceId: a,
						projectId,
						paginationOpts: { numItems: 50, cursor }
					});
				titles.push(...page.page.map((r) => r.title));
				if (page.isDone) return titles;
				cursor = page.continueCursor;
			}
		};
		const home = await all();
		expect([home.length, home[0], home[home.length - 1]]).toEqual([130, 'T129', 'T0']);
		const filed = await all(project);
		expect([filed.length, filed[0], filed[filed.length - 1]]).toEqual([65, 'T128', 'T0']);
		// the unpaged list keeps its newest 100
		expect((await alice.query(api.artifacts.list, { workspaceId: a })).length).toBe(100);
		// Another workspace's tiles, its project and one that was removed: an empty, finished page,
		// never a refusal (ifReachable).
		const paginationOpts = { numItems: 50, cursor: null };
		const nothing = { page: [], isDone: true };
		expect(
			await bob.query(api.artifacts.listPage, { workspaceId: a, paginationOpts })
		).toMatchObject(nothing);
		expect(
			await bob.query(api.artifacts.listPage, {
				workspaceId: b,
				projectId: project,
				paginationOpts
			})
		).toMatchObject(nothing);
		await alice.mutation(api.projects.remove, { projectId: project });
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await all(project)).toEqual([]);
		expect((await all()).length).toBe(130);
	});
});

describe('the trash', () => {
	test('lists what is in it, newest first, and nothing of another workspace', async () => {
		const { alice, bob, a, b, make } = await world();
		const one = await make('One');
		const two = await make('Two');
		await make('Kept');
		await alice.mutation(api.artifacts.trash, { artifactId: one });
		vi.advanceTimersByTime(1000);
		await alice.mutation(api.artifacts.trash, { artifactId: two });
		const { tiles: rows } = await alice.query(api.artifacts.trashed, { workspaceId: a });
		expect(rows.map((r) => r.title)).toEqual(['Two', 'One']);
		expect(await bob.query(api.artifacts.trashed, { workspaceId: b })).toEqual({
			tiles: [],
			more: false
		});
		expect(await code(bob.query(api.artifacts.trashed, { workspaceId: a }))).toBe(
			'workspace_not_found'
		);
	});

	test('deleting for good takes the tile and everything hanging off it; only from the trash', async () => {
		const { t, alice, bob, a, make } = await world();
		const id = await make('Budget');
		await alice.mutation(api.live.apply, { artifactId: id, put: [cell('A1', 'Rent')], remove: [] });
		await alice.mutation(api.pins.set, { artifactId: id, pinned: true });
		expect(await code(alice.mutation(api.artifacts.deleteForGood, { artifactId: id }))).toBe(
			'not_in_trash'
		);
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		expect(await code(bob.mutation(api.artifacts.deleteForGood, { artifactId: id }))).toBe(
			'artifact_not_found'
		);
		await alice.mutation(api.artifacts.deleteForGood, { artifactId: id });
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		expect((await alice.query(api.artifacts.trashed, { workspaceId: a })).tiles).toEqual([]);
		expect(await code(alice.mutation(api.artifacts.restore, { artifactId: id }))).toBe(
			'artifact_not_found'
		);
		const left = await t.run(async (ctx) => ({
			records: await ctx.db
				.query('records')
				.withIndex('by_artifact_and_record', (q) => q.eq('artifactId', id))
				.collect(),
			heads: await ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.collect(),
			pins: await ctx.db
				.query('pins')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.collect(),
			texts: await ctx.db
				.query('searchTexts')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.collect()
		}));
		expect(left).toEqual({ records: [], heads: [], pins: [], texts: [] });
	});

	test('emptying deletes everything in this workspace’s trash and nothing else', async () => {
		const { t, alice, bob, a, b, make } = await world();
		const one = await make('One');
		const two = await make('Two');
		const kept = await make('Kept');
		const theirs = await make('Theirs', b, bob);
		await alice.mutation(api.artifacts.trash, { artifactId: one });
		await alice.mutation(api.artifacts.trash, { artifactId: two });
		await bob.mutation(api.artifacts.trash, { artifactId: theirs });
		await alice.mutation(api.artifacts.emptyTrash, { workspaceId: a });
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		expect((await alice.query(api.artifacts.trashed, { workspaceId: a })).tiles).toEqual([]);
		expect((await alice.query(api.artifacts.list, { workspaceId: a })).map((r) => r.id)).toEqual([
			kept
		]);
		expect(
			(await bob.query(api.artifacts.trashed, { workspaceId: b })).tiles.map((r) => r.id)
		).toEqual([theirs]);
		expect(await code(bob.mutation(api.artifacts.emptyTrash, { workspaceId: a }))).toBe(
			'workspace_not_found'
		);
	});

	test('the clean-up deletes what has been in the trash for 30 days, not what came later', async () => {
		const { t, alice, a, make } = await world();
		const old = await make('Old');
		const recent = await make('Recent');
		await alice.mutation(api.artifacts.trash, { artifactId: old });
		vi.advanceTimersByTime(29 * 24 * 60 * 60 * 1000);
		await alice.mutation(api.artifacts.trash, { artifactId: recent });
		vi.advanceTimersByTime(2 * 24 * 60 * 60 * 1000);
		await t.mutation(internal.purge.expired, {});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(
			(await alice.query(api.artifacts.trashed, { workspaceId: a })).tiles.map((r) => r.id)
		).toEqual([recent]);
	});

	test('past 200 the trash says there are more', async () => {
		const { t, alice, a } = await world();
		await t.run(async (ctx) => {
			const user = (await ctx.db.query('users').first())!;
			for (let i = 0; i < 201; i++) {
				await ctx.db.insert('artifacts', {
					workspaceId: a,
					title: `T${i}`,
					kind: 'sheet',
					status: 'trash',
					trashedFrom: 'active',
					trashedAt: 1000 + i,
					latestVersion: 1,
					noteCount: 0,
					openNoteCount: 0,
					createdBy: { kind: 'person', userId: user._id },
					createdAt: 0,
					updatedAt: 0
				});
			}
		});
		const shown = await alice.query(api.artifacts.trashed, { workspaceId: a });
		expect([shown.tiles.length, shown.more]).toEqual([200, true]);
	});

	test('the clean-up leaves a trash row without a date alone', async () => {
		const { t, alice, a, make } = await world();
		const undated = await make('Undated');
		await alice.mutation(api.artifacts.trash, { artifactId: undated });
		await t.run((ctx) => ctx.db.patch('artifacts', undated, { trashedAt: undefined }));
		vi.advanceTimersByTime(60 * 24 * 60 * 60 * 1000);
		await t.mutation(internal.purge.expired, {});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(
			(await alice.query(api.artifacts.trashed, { workspaceId: a })).tiles.map((r) => r.id)
		).toEqual([undated]);
	});
});

describe('finding a tile', () => {
	test('by its title and by the words inside, only in the caller’s workspace', async () => {
		const { t, alice, bob, a, b, make } = await world();
		const budget = await make('Holiday budget');
		const orders = await make('Orders');
		await make('Holiday plans', b, bob);
		await alice.mutation(api.live.apply, {
			artifactId: orders,
			put: [cell('A1', 'Cinnamon rolls'), cell('B1', '=SUM(C1:C9)')],
			remove: []
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		const byTitle = await alice.query(api.search.find, { workspaceId: a, query: 'holiday' });
		expect(byTitle.tiles.map((h) => h.id)).toEqual([budget]);
		const byWords = await alice.query(api.search.find, { workspaceId: a, query: 'cinnamon' });
		expect(byWords.tiles.map((h) => [h.id, h.snippet])).toEqual([[orders, 'Cinnamon rolls']]);
		// A formula is not words.
		expect((await alice.query(api.search.find, { workspaceId: a, query: 'SUM' })).tiles).toEqual(
			[]
		);
		expect(await code(bob.query(api.search.find, { workspaceId: a, query: 'holiday' }))).toBe(
			'workspace_not_found'
		);
	});

	test('a tile in the trash is not found', async () => {
		const { t, alice, a, make } = await world();
		const id = await make('Holiday budget');
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(
			(await alice.query(api.search.find, { workspaceId: a, query: 'holiday' })).tiles
		).toEqual([]);
	});

	test('the snippet is the words around the first match, cut at the line', () => {
		expect(snippetOf('Rent\nCinnamon rolls for the market', 'rolls')).toBe(
			'Cinnamon rolls for the market'
		);
		expect(snippetOf('nothing here', 'rolls')).toBeUndefined();
		const long = `${'a '.repeat(60)}target ${'b '.repeat(60)}`;
		const cut = snippetOf(long, 'target')!;
		expect(cut.startsWith('…') && cut.endsWith('…') && cut.includes('target')).toBe(true);
	});
});

describe('info', () => {
	test('who made it and who changed it last', async () => {
		const { alice, make } = await world();
		const id = await make('Budget');
		const before = await alice.query(api.artifacts.info, { artifactId: id });
		expect(before.createdBy).toEqual({ kind: 'person', name: 'Alice' });
		expect(before.changedBy).toBeUndefined();
		await alice.mutation(api.live.apply, { artifactId: id, put: [cell('A1', 'x')], remove: [] });
		const after = await alice.query(api.artifacts.info, { artifactId: id });
		expect(after.changedBy).toEqual({ kind: 'person', name: 'Alice' });
		expect(after.records).toBe(1);
	});
});

describe('a file as a new tile', () => {
	test('starts with the file’s records as one change; the rest follows as a person’s writes', async () => {
		const { alice, a } = await world();
		const first = Array.from({ length: 2000 }, (_, n) => cell(`A${n + 1}`, `row ${n + 1}`));
		const id = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Orders',
			content: sheet,
			records: first
		});
		expect((await alice.query(api.artifacts.info, { artifactId: id })).records).toBe(2000);
		await alice.mutation(api.live.apply, {
			artifactId: id,
			put: [cell('B1', 'more')],
			remove: []
		});
		const live = await alice.query(api.live.records, { artifactId: id });
		expect([live.rev, live.records.length]).toEqual([2, 2001]);
	});

	test('more than one write holds, or a record of another kind: refused, and nothing is made', async () => {
		const { alice, a } = await world();
		const tooMany = Array.from({ length: 2001 }, (_, n) => cell(`A${n + 1}`, 'x'));
		expect(
			await code(
				alice.mutation(api.artifacts.create, {
					workspaceId: a,
					title: 'Too many',
					content: sheet,
					records: tooMany
				})
			)
		).toBe('artifact_too_large');
		expect(
			await code(
				alice.mutation(api.artifacts.create, {
					workspaceId: a,
					title: 'Not a sheet',
					content: sheet,
					records: [{ id: 'b1', json: JSON.stringify({ id: 'b1', type: 'block' }) }]
				})
			)
		).toBe('record_invalid');
		expect(await alice.query(api.artifacts.list, { workspaceId: a })).toEqual([]);
	});
});
