/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/*
 * A tile's history: a version at the end of each editing session, restoring one (and undoing
 * that), versions kept for good and read page by page, deleting for good, and the wall between
 * workspaces.
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

const cell = (ref: string, input: string) => ({
	id: `cell:${ref}`,
	json: JSON.stringify({ id: `cell:${ref}`, type: 'cell', input })
});

async function world() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	await bob.mutation(api.account.ensure, {});
	const id = (await alice.mutation(api.artifacts.create, {
		workspaceId: a,
		title: 'Budget',
		content: { kind: 'sheet', schema: 1 }
	})) as Id<'artifacts'>;
	const write = (put: ReturnType<typeof cell>[], remove: string[] = []) =>
		alice.mutation(api.live.apply, { artifactId: id, put, remove });
	const settle = () => t.finishAllScheduledFunctions(vi.runAllTimers);
	const cells = async () =>
		Object.fromEntries(
			(await alice.query(api.live.records, { artifactId: id })).records.map((r) => [
				r.id,
				JSON.parse(r.json).input
			])
		);
	const versions = async () =>
		(
			await alice.query(api.history.listPage, {
				artifactId: id,
				paginationOpts: { numItems: 100, cursor: null }
			})
		).page;
	return { t, alice, bob, a, id, write, settle, cells, versions };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('versions', () => {
	test('one per editing session, kept once nobody has changed it for a while', async () => {
		const { t, id, write, versions } = await world();
		await write([cell('A1', 'Rent')]);
		vi.advanceTimersByTime(3 * MINUTE);
		await t.finishInProgressScheduledFunctions();
		await write([cell('A2', 'Food')]);
		// Five minutes after the first change, the second is only two minutes old: it waits.
		vi.advanceTimersByTime(2 * MINUTE);
		await t.finishInProgressScheduledFunctions();
		expect(await versions()).toEqual([]);
		vi.advanceTimersByTime(4 * MINUTE);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		const [one, ...rest] = await versions();
		expect(rest).toEqual([]);
		expect([one.cause, one.current, one.by.map((b) => b.name)]).toEqual(['edits', true, ['Alice']]);
		const head = await t.run((ctx) =>
			ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.unique()
		);
		expect(head?.historyFrom).toBeUndefined();
	});

	test('a session without a pause is kept at least once an hour', async () => {
		const { t, write, versions } = await world();
		for (let minute = 0; minute < 70; minute += 2) {
			await write([cell('A1', `Rent ${minute}`)]);
			vi.advanceTimersByTime(2 * MINUTE);
			await t.finishInProgressScheduledFunctions();
			await t.finishInProgressScheduledFunctions();
		}
		expect((await versions()).length).toBe(1);
	});
});

describe('restoring', () => {
	test('puts the version back, keeps what was there first, and that one undoes it', async () => {
		const { alice, write, settle, cells, versions } = await world();
		await write([cell('A1', 'Rent'), cell('A2', 'Food')]);
		await settle();
		const [first] = await versions();
		await write([cell('A1', 'Rent, new')], ['cell:A2']);
		await write([cell('A3', 'Bike')]);

		const { before } = await alice.mutation(api.history.restore, { versionId: first.id });
		await settle();
		expect(await cells()).toEqual({ 'cell:A1': 'Rent', 'cell:A2': 'Food' });
		const list = await versions();
		expect(list.find((v) => v.id === before)?.cause).toBe('restore');

		await alice.mutation(api.history.restore, { versionId: before });
		await settle();
		expect(await cells()).toEqual({ 'cell:A1': 'Rent, new', 'cell:A3': 'Bike' });
	});

	test('a version too big for one part comes back whole, and what it lacks goes', async () => {
		const { t, alice, write, settle, cells, versions, id } = await world();
		const long = 'x'.repeat(4000);
		const many = Array.from({ length: 400 }, (_, n) =>
			cell(`B${String(n).padStart(3, '0')}`, long)
		);
		await write(many);
		await settle();
		const [version] = await versions();
		const parts = await t.run((ctx) =>
			ctx.db
				.query('snapshotParts')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.collect()
		);
		expect(parts.length).toBeGreaterThan(1);
		await write([cell('B000', 'changed'), cell('Z1', 'new')], ['cell:B399']);
		await alice.mutation(api.history.restore, { versionId: version.id });
		await settle();
		const now = await cells();
		expect([Object.keys(now).length, now['cell:B000'], now['cell:B399'], now['cell:Z1']]).toEqual([
			400,
			long,
			long,
			undefined
		]);
	});

	test('near the limit of records, other ids come back without passing it halfway', async () => {
		const { alice, write, settle, cells, versions } = await world();
		const block = (prefix: string) =>
			Array.from({ length: 2000 }, (_, n) => cell(`${prefix}${String(n).padStart(4, '0')}`, 'x'));
		await write(block('A'));
		await write(block('B'));
		await settle();
		const [version] = await versions();
		await write(
			[],
			block('A').map((c) => c.id)
		);
		await write(block('C'));
		await write(
			[],
			block('B').map((c) => c.id)
		);
		await write(block('D'));
		await alice.mutation(api.history.restore, { versionId: version.id });
		await settle();
		const now = Object.keys(await cells());
		expect([
			now.length,
			now.every((id) => id.startsWith('cell:A') || id.startsWith('cell:B'))
		]).toEqual([4000, true]);
	});

	test('one at a time; an outdated version, another workspace and a bad id are refused', async () => {
		const { t, alice, bob, id, write, settle, versions } = await world();
		await write([cell('A1', 'Rent')]);
		await settle();
		const [version] = await versions();
		await write([cell('A1', 'Rent, new')]);
		await alice.mutation(api.history.restore, { versionId: version.id });
		expect(await alice.query(api.history.restoring, { artifactId: id })).toBe(true);
		expect(await code(alice.mutation(api.history.restore, { versionId: version.id }))).toBe(
			'restore_running'
		);
		await settle();
		expect(await alice.query(api.history.restoring, { artifactId: id })).toBe(false);
		expect(await code(bob.mutation(api.history.restore, { versionId: version.id }))).toBe(
			'version_not_found'
		);
		// Another workspace's tile reads as one that is gone: no versions, nothing restoring.
		const firstPage = { numItems: 10, cursor: null };
		const seen = await bob.query(api.history.listPage, {
			artifactId: id,
			paginationOpts: firstPage
		});
		expect([seen.page, seen.isDone]).toEqual([[], true]);
		expect(await bob.query(api.history.restoring, { artifactId: id })).toBe(false);
		expect(await code(alice.mutation(api.history.restore, { versionId: 'nope' }))).toBe(
			'version_not_found'
		);
		await t.run(async (ctx) => {
			const head = await ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.unique();
			await ctx.db.patch('heads', head!._id, { schema: 2 });
		});
		expect(await code(alice.mutation(api.history.restore, { versionId: version.id }))).toBe(
			'version_outdated'
		);
	});
});

describe('keeping', () => {
	test('versions are kept for good, newest first, a page at a time', async () => {
		const { alice, id, write, settle } = await world();
		for (const input of ['One', 'Two', 'Three']) {
			await write([cell('A1', input)]);
			await settle();
			vi.advanceTimersByTime(200 * DAY);
		}
		const page = (cursor: string | null) =>
			alice.query(api.history.listPage, {
				artifactId: id,
				paginationOpts: { numItems: 2, cursor }
			});
		const first = await page(null);
		expect(first.isDone).toBe(false);
		expect(first.page.map((v) => v.current)).toEqual([true, false]);
		const second = await page(first.continueCursor);
		expect(second.isDone).toBe(true);
		expect(second.page.map((v) => v.current)).toEqual([false]);
		const all = [...first.page, ...second.page].map((v) => v.takenAt);
		expect(all).toEqual([...all].sort((x, y) => y - x));
		expect(all[0] - all[2]).toBeGreaterThanOrEqual(400 * DAY);
	});

	test('a tile in the trash keeps listing its versions; one deleted for good lists none', async () => {
		const { alice, id, write, settle, versions } = await world();
		await write([cell('A1', 'One')]);
		await settle();
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		expect((await versions()).length).toBe(1);
		expect(await alice.query(api.history.restoring, { artifactId: id })).toBe(false);
		await alice.mutation(api.artifacts.deleteForGood, { artifactId: id });
		await settle();
		// Gone while a panel may still be open on it: an empty list, never a refusal.
		expect(await versions()).toEqual([]);
		expect(await alice.query(api.history.restoring, { artifactId: id })).toBe(false);
	});

	test('deleting a tile for good takes its versions', async () => {
		const { t, alice, id, write, settle } = await world();
		await write([cell('A1', 'One')]);
		await settle();
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		await alice.mutation(api.artifacts.deleteForGood, { artifactId: id });
		await settle();
		const left = await t.run(async (ctx) => [
			(await ctx.db.query('snapshots').collect()).length,
			(await ctx.db.query('snapshotParts').collect()).length
		]);
		expect(left).toEqual([0, 0]);
	});

	test('the backfill gives a tile without versions its first, once', async () => {
		const { t, write, settle, versions, id } = await world();
		await write([cell('A1', 'Old')]);
		// A tile from before history: its session was never kept.
		await t.run(async (ctx) => {
			const head = await ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.unique();
			await ctx.db.patch('heads', head!._id, { historyFrom: undefined });
		});
		await settle();
		expect(await versions()).toEqual([]);
		await t.mutation(internal.history.backfill, {});
		await settle();
		await t.mutation(internal.history.backfill, {});
		await settle();
		expect((await versions()).length).toBe(1);
	});
});
