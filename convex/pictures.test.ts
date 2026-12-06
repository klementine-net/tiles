/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SAMPLES } from '../tests/picture-samples';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { sha256hex } from './lib/hash';
import schema from './schema';

/*
 * Pictures: who may add and see one, that a picture a tile names (or once named) outlives every
 * clean-up, whichever way the tile came to name it, and that one nobody names goes.
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);
const DAY = 24 * 60 * 60 * 1000;
const SECRET = 'a-secret-address-of-forty-characters-xyz';

const file = (name: keyof typeof SAMPLES = 'webp') =>
	Uint8Array.from(atob(SAMPLES[name]), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;

async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function world() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
	const token = 'tiles_alices_agent_token_0123456789';
	await t.run(async (ctx) => {
		const member = await ctx.db
			.query('members')
			.withIndex('by_workspace_and_user', (q) => q.eq('workspaceId', a))
			.first();
		await ctx.db.insert('tokens', {
			workspaceId: a,
			createdBy: member!.userId,
			name: 'Agent',
			tokenHash: sha256hex(token),
			createdAt: 0
		});
	});
	const add = (name?: keyof typeof SAMPLES) =>
		alice.action(api.pictures.add, { workspaceId: a, data: file(name) });
	const idOf = (ref: string) => ref.slice('picture:'.length).split('-')[0] as Id<'pictures'>;
	/** Everything that is scheduled, and a clean-up two days later. */
	const later = async () => {
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		vi.setSystemTime(Date.now() + 2 * DAY);
		await t.mutation(internal.pictures.sweep, {});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
	};
	const there = (ref: string) =>
		t.run(async (ctx) => {
			const picture = await ctx.db.get('pictures', idOf(ref));
			return !!picture && !!(await ctx.storage.get(picture.storageId));
		});
	const files = () =>
		t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length);
	const block = (ref: string, id = 'b1') => ({
		id,
		json: JSON.stringify({
			id,
			type: 'block',
			order: 'a0',
			block: { type: 'picture', picture: ref, runs: [{ text: 'Pies' }], text: 'Pies' }
		})
	});
	const tile = (ref?: string, title = 'Menu') =>
		alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title,
			content: { kind: 'document', schema: 1 },
			records: ref ? [block(ref)] : []
		});
	const gone = async (artifactId: Id<'artifacts'>) => {
		await alice.mutation(api.artifacts.trash, { artifactId });
		await alice.mutation(api.artifacts.deleteForGood, { artifactId });
	};
	return { t, alice, bob, a, b, token, add, idOf, later, there, files, block, tile, gone };
}

test('a picture is kept as what it is, and only its workspace sees it', async () => {
	const { t, alice, bob, a, b, token, add, idOf } = await world();
	const ref = await add('photo');
	expect(ref).toMatch(/^picture:[a-z0-9]+-8x12$/);
	const row = await t.run((ctx) => ctx.db.get('pictures', idOf(ref)));
	expect(row).toMatchObject({ type: 'image/jpeg', w: 8, h: 12, used: false, workspaceId: a });
	// What the camera wrote is not in the file that is kept.
	const bytes = await t.run(async (ctx) => (await ctx.storage.get(row!.storageId))!.text());
	expect(bytes).not.toContain('CamMaker');

	expect((await alice.query(api.pictures.open, { id: idOf(ref) })).type).toBe('image/jpeg');
	expect((await t.query(api.pictures.openForAgent, { token, name: idOf(ref) })).type).toBe(
		'image/jpeg'
	);
	expect(await code(bob.query(api.pictures.open, { id: idOf(ref) }))).toBe('picture_not_found');
	expect(await code(t.query(api.pictures.open, { id: idOf(ref) }))).toBe('picture_not_found');
	expect(await code(alice.query(api.pictures.open, { id: 'nothing' }))).toBe('picture_not_found');
	expect(await code(bob.action(api.pictures.add, { workspaceId: a, data: file() }))).toBe(
		'workspace_not_found'
	);
	expect(await code(t.action(api.pictures.addForAgent, { token: 'no', data: file() }))).toBe(
		'token_invalid'
	);
	const other = await bob.action(api.pictures.add, { workspaceId: b, data: file() });
	expect(await code(t.query(api.pictures.openForAgent, { token, name: idOf(other) }))).toBe(
		'picture_not_found'
	);
	const notOne = new TextEncoder().encode('<html>').buffer as ArrayBuffer;
	expect(await code(alice.action(api.pictures.add, { workspaceId: a, data: notOne }))).toBe(
		'picture_invalid'
	);
});

test('one that no tile ever names goes after a day, its file with it', async () => {
	const { t, add, later, there, files } = await world();
	const ref = await add();
	await t.mutation(internal.pictures.sweep, {});
	expect(await there(ref)).toBe(true);
	await later();
	expect(await there(ref)).toBe(false);
	expect(await files()).toBe(0);
});

test('a picture stays as long as a tile names it or once did, whichever way it got there', async () => {
	const { t, alice, token, add, later, there, block, tile, gone } = await world();
	const created = await add();
	const typed = await add();
	const copied = await add();

	// Made with it (an import does this), written into it, and taken out again.
	const one = await tile(created);
	await alice.mutation(api.live.apply, { artifactId: one, put: [block(typed, 'b2')], remove: [] });
	await alice.mutation(api.live.apply, { artifactId: one, put: [], remove: ['b1', 'b2'] });
	// A copy of a tile, whose original goes for good.
	const original = await tile(copied);
	await alice.mutation(api.artifacts.copy, { artifactId: original, as: 'artifact' });
	await later();
	await gone(original);
	// An agent's new tile, and its change to one.
	const byAgent = await t.action(api.pictures.addForAgent, { token, data: file() });
	const edited = await add();
	const { artifactId, rev } = await t.mutation(api.agent.liveCreate, {
		token,
		kind: 'document',
		title: 'By an agent',
		records: [block(byAgent)],
		schema: 1
	});
	await t.mutation(api.agent.liveWrite, {
		token,
		artifactId,
		kind: 'document',
		baseRev: rev,
		put: [block(edited, 'b2')],
		remove: [],
		existing: []
	});
	await later();
	await later();
	for (const [name, ref] of Object.entries({ created, typed, copied, byAgent, edited })) {
		expect(await there(ref), name).toBe(true);
	}
	// The trash is not the end, deleting for good is.
	await alice.mutation(api.artifacts.trash, { artifactId: one });
	await later();
	expect(await there(created)).toBe(true);
	await alice.mutation(api.artifacts.deleteForGood, { artifactId: one });
	await later();
	expect(await there(created)).toBe(false);
	expect(await there(typed)).toBe(false);
	expect(await there(copied)).toBe(true);
});

test('a version that is put back shows its pictures', async () => {
	const { t, alice, add, later, there, block, tile } = await world();
	const ref = await add();
	const id = await tile(ref);
	await later();
	const versions = await t.run((ctx) => ctx.db.query('snapshots').collect());
	expect(versions.length).toBeGreaterThan(0);
	await alice.mutation(api.live.apply, { artifactId: id, put: [], remove: ['b1'] });
	await later();
	expect(await there(ref)).toBe(true);
	await alice.mutation(api.live.apply, { artifactId: id, put: [block(ref)], remove: [] });
	await later();
	expect(await there(ref)).toBe(true);
});

test('naming another workspace’s picture gives nobody a hold on it', async () => {
	const { t, alice, bob, b, idOf, later, there, tile } = await world();
	const theirs = await bob.action(api.pictures.add, { workspaceId: b, data: file() });
	const mine = await tile(theirs);
	expect(await t.run((ctx) => ctx.db.query('pictureUses').collect())).toEqual([]);
	// Not even in a copy that leaves: only a tile's own pictures go along.
	expect(
		await t.query(internal.pictures.ofTile, { artifactId: mine, names: [idOf(theirs)] })
	).toEqual([]);
	expect(await code(alice.query(api.pictures.open, { id: idOf(theirs) }))).toBe(
		'picture_not_found'
	);
	await later();
	expect(await there(theirs)).toBe(false);
});

test('an address takes one picture, for ten minutes, from whoever has it', async () => {
	const { t, token, idOf } = await world();
	await t.mutation(api.pictures.openDoor, { token, secret: SECRET });
	const send = (secret = SECRET, data = file()) =>
		t.action(api.pictures.addThroughDoor, { secret, data });
	expect(await code(send(`${SECRET}x`))).toBe('picture_address_used');
	// Something that is no picture does not use it up.
	const notOne = new TextEncoder().encode('hello').buffer as ArrayBuffer;
	expect(await code(send(SECRET, notOne))).toBe('picture_invalid');
	const ref = await send();
	expect((await t.query(api.pictures.openForAgent, { token, name: idOf(ref) })).type).toBe(
		'image/webp'
	);
	expect(await code(send())).toBe('picture_address_used');

	await t.mutation(api.pictures.openDoor, { token, secret: SECRET });
	vi.setSystemTime(Date.now() + 11 * 60 * 1000);
	expect(await code(send())).toBe('picture_address_used');
	await t.mutation(internal.pictures.sweep, {});
	expect(await t.run((ctx) => ctx.db.query('pictureDoors').collect())).toEqual([]);
	// A token that was taken back opens nothing, also not an address it asked for earlier.
	await t.mutation(api.pictures.openDoor, { token, secret: SECRET });
	await t.run(async (ctx) => {
		const row = await ctx.db.query('tokens').first();
		await ctx.db.patch('tokens', row!._id, { revokedAt: 1 });
	});
	expect(await code(send())).toBe('picture_address_used');
});
