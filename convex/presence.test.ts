/// <reference types="vite/client" />
import presenceTest from '@convex-dev/presence/test';
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';
import { NOWHERE, type Place } from '../src/lib/live/presence';

/* Who is in an artifact: the presence component behind our access checks. */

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

beforeEach(() => {
	process.env.KINDE_UNMAPPED_ORGS = 'org_default';
});
afterEach(() => {
	delete process.env.KINDE_UNMAPPED_ORGS;
});

const at = (block: string | null): Place => ({ ...NOWHERE, at: block });

/** Alice and Bob in one team, Carol elsewhere; a document of the team. */
async function room() {
	const t = convexTest(schema, modules);
	presenceTest.register(t);
	const team = [{ id: 'org_acme', name: 'Acme' }];
	const person = (name: string, orgs: typeof team) =>
		t.withIdentity({
			tokenIdentifier: `kinde|${name}`,
			name,
			org_codes: orgs.map((o) => o.id),
			organizations: orgs
		});
	const alice = person('Alice', team);
	const bob = person('Bob', team);
	const dan = person('Dan', team);
	const carol = person('Carol', []);
	const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
	await bob.mutation(api.account.ensure, {});
	await dan.mutation(api.account.ensure, {});
	await carol.mutation(api.account.ensure, {});
	const artifactId = await alice.mutation(api.artifacts.create, {
		workspaceId,
		title: 'Plan',
		content: { kind: 'document', schema: 1 }
	});
	return { t, alice, bob, dan, carol, artifactId };
}

test('people see who else is in the artifact, and where they are writing', async () => {
	const { alice, bob, artifactId } = await room();
	await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a1' });
	expect(await alice.query(api.presence.list, { artifactId })).toEqual([]);
	expect(await bob.query(api.presence.list, { artifactId })).toMatchObject([
		{ name: 'Alice', at: null }
	]);

	await alice.mutation(api.presence.place, { artifactId, place: at('b_123') });
	expect(await bob.query(api.presence.list, { artifactId })).toMatchObject([
		{ name: 'Alice', at: 'b_123', caret: null, pointer: null }
	]);
	await alice.mutation(api.presence.place, { artifactId, place: NOWHERE });
	expect(await bob.query(api.presence.list, { artifactId })).toMatchObject([
		{ name: 'Alice', at: null }
	]);

	const { sessionToken } = await bob.mutation(api.presence.heartbeat, {
		artifactId,
		sessionId: 'b1'
	});
	expect((await alice.query(api.presence.list, { artifactId })).map((p) => p.name)).toEqual([
		'Bob'
	]);
	// Each sees the other in a hue of their own, and both screens agree on them.
	const bobSeen = (await alice.query(api.presence.list, { artifactId }))[0].hue;
	const aliceSeen = (await bob.query(api.presence.list, { artifactId }))[0].hue;
	expect(bobSeen).not.toBe(aliceSeen);
	// Leaving ends the session at once.
	await bob.mutation(api.presence.leave, { sessionToken });
	expect(await alice.query(api.presence.list, { artifactId })).toEqual([]);
});

test('where someone was writing does not outlive their visit', async () => {
	const { alice, bob, artifactId } = await room();
	const first = await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a1' });
	const there: Place = {
		at: 'b2',
		caret: { block: 'b2', offset: 4 },
		pointer: { page: 'page:1', x: 10, y: -20, selection: ['shape:a'] },
		cells: { row: 2, col: 1, top: 2, left: 1, bottom: 4, right: 3 }
	};
	await alice.mutation(api.presence.place, { artifactId, place: there });

	// A second screen of someone who is there keeps the first one's place.
	await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a2' });
	expect(await bob.query(api.presence.list, { artifactId })).toMatchObject([
		{ name: 'Alice', ...there }
	]);

	// Gone (the tab closed before the place was cleared), then back: the old place is not hers.
	const second = await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a2' });
	await alice.mutation(api.presence.leave, first);
	await alice.mutation(api.presence.leave, second);
	expect(await bob.query(api.presence.list, { artifactId })).toEqual([]);
	await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a3' });
	expect(await bob.query(api.presence.list, { artifactId })).toMatchObject([
		{ name: 'Alice', ...NOWHERE }
	]);
});

test('nobody changes colour when someone else comes or goes', async () => {
	const { alice, bob, dan, artifactId } = await room();
	await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a1' });
	await bob.mutation(api.presence.heartbeat, { artifactId, sessionId: 'b1' });
	const hueOf = async (name: string) =>
		(await alice.query(api.presence.list, { artifactId })).find((p) => p.name === name)?.hue;
	const bobs = await hueOf('Bob');
	const visit = await dan.mutation(api.presence.heartbeat, { artifactId, sessionId: 'd1' });
	expect(await hueOf('Bob')).toBe(bobs);
	expect(await hueOf('Dan')).not.toBe(bobs);
	await dan.mutation(api.presence.leave, visit);
	expect(await hueOf('Bob')).toBe(bobs);
});

test('a stranger can neither be there nor see who is', async () => {
	const { alice, carol, artifactId } = await room();
	await alice.mutation(api.presence.heartbeat, { artifactId, sessionId: 'a1' });
	expect(await code(carol.mutation(api.presence.heartbeat, { artifactId, sessionId: 'c1' }))).toBe(
		'artifact_not_found'
	);
	expect(await code(carol.query(api.presence.list, { artifactId }))).toBe('artifact_not_found');
	expect(await code(carol.mutation(api.presence.place, { artifactId, place: at('x') }))).toBe(
		'artifact_not_found'
	);
	const bad: Place[] = [
		at('x'.repeat(121)),
		{ ...NOWHERE, caret: { block: 'b1', offset: -1 } },
		{ ...NOWHERE, caret: { block: 'b1', offset: 1.5 } },
		{ ...NOWHERE, pointer: { page: 'p', x: Infinity, y: 0, selection: [] } },
		{ ...NOWHERE, pointer: { page: 'p', x: 0, y: 0, selection: Array(51).fill('s') } },
		{ ...NOWHERE, cells: { row: 0, col: 0, top: 3, left: 0, bottom: 1, right: 0 } },
		{ ...NOWHERE, cells: { row: -1, col: 0, top: 0, left: 0, bottom: 0, right: 0 } }
	];
	for (const place of bad) {
		expect(await code(alice.mutation(api.presence.place, { artifactId, place }))).toBe(
			'argument_invalid'
		);
	}
});
