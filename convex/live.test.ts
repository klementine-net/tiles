/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/*
 * Following a live artifact by its changes (live.changes): a screen reads it whole once, then
 * gets only what was written or removed after the `rev` it has.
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

const cell = (id: string, input: string) => ({
	id,
	json: JSON.stringify({ id, type: 'cell', input })
});

async function sheet() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
	await bob.mutation(api.account.ensure, {});
	const artifactId = await alice.mutation(api.artifacts.create, {
		workspaceId,
		title: 'Sheet',
		content: { kind: 'sheet', schema: 1 }
	});
	const write = (put: ReturnType<typeof cell>[], remove: string[] = []) =>
		alice.mutation(api.live.apply, { artifactId, put, remove });
	const changes = (since: number) => alice.query(api.live.changes, { artifactId, since });
	return { t, alice, bob, artifactId, write, changes };
}

describe('following changes', () => {
	test('only what was written or removed after the rev a screen has', async () => {
		const { write, changes } = await sheet();
		expect(await write([cell('cell:A1', '1'), cell('cell:A2', '2')])).toBe(1);
		expect(await write([cell('cell:A1', 'one')])).toBe(2);
		expect(await write([], ['cell:A2'])).toBe(3);

		expect(await changes(3)).toEqual({ reset: false, rev: 3, changed: [], removed: [] });
		const sinceOne = await changes(1);
		expect(sinceOne.reset).toBe(false);
		if (sinceOne.reset) return;
		expect(sinceOne.changed.map((r) => [r.id, JSON.parse(r.json).input, r.rev])).toEqual([
			['cell:A1', 'one', 2]
		]);
		expect(sinceOne.removed).toEqual(['cell:A2']);

		// Removed and written again: it is there, not gone.
		await write([cell('cell:A2', 'back')]);
		const sinceTwo = await changes(2);
		if (sinceTwo.reset) throw new Error('unexpected reset');
		expect(sinceTwo.changed.map((r) => r.id)).toEqual(['cell:A2']);
		expect(sinceTwo.removed).toEqual([]);
	});

	test('too far behind, or ahead: read the whole artifact again', async () => {
		const { t, artifactId, write, changes } = await sheet();
		// More changed records than one answer holds (2,000).
		const many = (from: number) =>
			Array.from({ length: 1100 }, (_, i) => cell(`cell:A${from + i}`, String(from + i)));
		await write(many(1));
		await write(many(2000));
		expect(await changes(0)).toEqual({ reset: true, rev: 2 });
		expect((await changes(1)).reset).toBe(false);
		// A rev the artifact never reached.
		expect(await changes(9)).toEqual({ reset: true, rev: 2 });
		// Behind the horizon, where removals may have been cleaned up.
		await t.run(async (ctx) => {
			const head = await ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId as Id<'artifacts'>))
				.unique();
			await ctx.db.patch('heads', head!._id, { horizon: 2 });
		});
		expect(await changes(1)).toEqual({ reset: true, rev: 2 });
		expect((await changes(2)).reset).toBe(false);
	});

	test('old removals are cleaned up as the artifact moves on, and the horizon says up to where', async () => {
		const { t, artifactId, write } = await sheet();
		const id = artifactId as Id<'artifacts'>;
		await t.run(async (ctx) => {
			for (let rev = 1; rev <= 10; rev++) {
				await ctx.db.insert('removals', { artifactId: id, recordId: `cell:B${rev}`, rev });
			}
			const head = await ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', id))
				.unique();
			await ctx.db.patch('heads', head!._id, { rev: 9_000 });
		});
		await write([cell('cell:A1', 'x')]);
		const state = await t.run(async (ctx) => ({
			removals: (await ctx.db.query('removals').take(50)).length,
			horizon: (
				await ctx.db
					.query('heads')
					.withIndex('by_artifact', (q) => q.eq('artifactId', id))
					.unique()
			)?.horizon
		}));
		expect(state).toEqual({ removals: 0, horizon: 10 });
	});

	test('a stranger follows nothing', async () => {
		const { bob, artifactId } = await sheet();
		expect(await code(bob.query(api.live.changes, { artifactId, since: 0 }))).toBe(
			'artifact_not_found'
		);
	});
});
