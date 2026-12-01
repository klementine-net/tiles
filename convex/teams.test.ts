/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';

/*
 * Teams: a workspace belongs to an organisation of the identity provider (Kinde), and the
 * caller's token decides who is in it. The claims are the ones Kinde's ID token carries
 * (`org_codes`, and `organizations` with the names when the application has that switched on).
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

const ACME = { id: 'org_acme', name: 'Acme' };
const GLOBEX = { id: 'org_globex', name: 'Globex' };

/** A person as their token names them: who they are and the organisations they are in. */
function person(t: ReturnType<typeof convexTest>, name: string, orgs: (typeof ACME)[] | unknown) {
	return t.withIdentity({
		tokenIdentifier: `kinde|${name.toLowerCase()}`,
		name,
		...(Array.isArray(orgs)
			? { org_codes: orgs.map((org) => org.id), organizations: orgs }
			: { org_codes: orgs as never })
	});
}

/** A new, empty document (its paragraphs are records; `paragraph` makes one). */
const doc = (_text?: string) => ({ kind: 'document' as const, schema: 1 });

// The deployment has named its default organisation, as the set-up asks.
beforeEach(() => {
	process.env.KINDE_UNMAPPED_ORGS = 'org_default';
});
afterEach(() => {
	delete process.env.KINDE_UNMAPPED_ORGS;
});

describe('a workspace per organisation', () => {
	test('two people of one organisation are in one workspace and see the same things', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		const bob = person(t, 'Bob', [ACME]);
		const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
		const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
		expect(b).toBe(a);
		expect((await alice.query(api.account.me, {}))?.workspaces).toEqual([
			{ id: a, name: 'Acme', shared: true }
		]);

		const made = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Plan',
			content: doc('ours')
		});
		expect((await bob.query(api.artifacts.list, { workspaceId: a })).map((r) => r.id)).toEqual([
			made
		]);
		expect((await bob.query(api.artifacts.head, { artifactId: made })).title).toBe('Plan');
		const members = await bob.query(api.members.list, { workspaceId: a });
		expect(members.map((m) => [m.name, m.me])).toEqual([
			['Alice', false],
			['Bob', true]
		]);
	});

	test('running the set-up again changes nothing', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME, GLOBEX]);
		const first = await alice.mutation(api.account.ensure, {});
		const second = await alice.mutation(api.account.ensure, {});
		expect([second.workspaceId, second.workspaceIds]).toEqual([
			first.workspaceId,
			first.workspaceIds
		]);
		// Only the call that made a workspace is told so: it gets its first tile once.
		expect([first.started, second.started]).toEqual([first.workspaceIds, []]);
		// Someone who comes into a workspace that is there already made nothing.
		const bob = person(t, 'Bob', [ACME]);
		expect((await bob.mutation(api.account.ensure, {})).started).toEqual([]);
		const count = await t.run(async (ctx) => ({
			workspaces: (await ctx.db.query('workspaces').take(50)).length,
			members: (await ctx.db.query('members').take(50)).length,
			users: (await ctx.db.query('users').take(50)).length
		}));
		expect(count).toEqual({ workspaces: 2, members: 3, users: 2 });
		expect((await alice.query(api.account.me, {}))?.workspaces.map((w) => w.name)).toEqual([
			'Acme',
			'Globex'
		]);
	});

	test('a person in several organisations is in each workspace, a stranger in none of them', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME, GLOBEX]);
		const bob = person(t, 'Bob', [GLOBEX]);
		await alice.mutation(api.account.ensure, {});
		await bob.mutation(api.account.ensure, {});
		const workspaces = (await alice.query(api.account.me, {}))!.workspaces;
		const acme = workspaces.find((w) => w.name === 'Acme')!.id;
		const globex = workspaces.find((w) => w.name === 'Globex')!.id;
		expect((await bob.query(api.account.me, {}))?.workspaces.map((w) => w.id)).toEqual([globex]);
		expect(await code(bob.query(api.artifacts.list, { workspaceId: acme }))).toBe(
			'workspace_not_found'
		);
		expect(await code(bob.query(api.members.list, { workspaceId: acme }))).toBe(
			'workspace_not_found'
		);
		expect(await code(bob.query(api.artifacts.list, { workspaceId: globex }))).toBe('ok');
	});

	test('the workspace follows the organisation’s name; without a name it takes the first person’s', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		await alice.mutation(api.account.ensure, {});
		await person(t, 'Alice', [{ id: 'org_acme', name: 'Acme GmbH' }]).mutation(
			api.account.ensure,
			{}
		);
		expect((await alice.query(api.account.me, {}))?.workspaces[0].name).toBe('Acme GmbH');

		// The application's token has no names: the codes alone.
		const carol = t.withIdentity({
			tokenIdentifier: 'kinde|carol',
			name: 'Carol',
			org_codes: ['org_nameless']
		});
		await carol.mutation(api.account.ensure, {});
		expect((await carol.query(api.account.me, {}))?.workspaces).toMatchObject([
			{ name: 'Carol', shared: true }
		]);
	});
});

describe('the token decides who is in', () => {
	test('a member taken out of the organisation is refused at once, before any set-up runs', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		const bob = person(t, 'Bob', [ACME]);
		const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
		await bob.mutation(api.account.ensure, {});
		const made = await alice.mutation(api.artifacts.create, {
			workspaceId,
			title: 'Plan',
			content: doc('ours')
		});

		// Bob's next token no longer names Acme. His row is still there: nothing has run.
		const bobOut = person(t, 'Bob', []);
		expect(await code(bobOut.query(api.artifacts.list, { workspaceId }))).toBe(
			'workspace_not_found'
		);
		expect(await code(bobOut.query(api.artifacts.head, { artifactId: made }))).toBe(
			'artifact_not_found'
		);
		expect(await code(bobOut.query(api.live.get, { artifactId: made }))).toBe('artifact_not_found');
		expect(
			await code(bobOut.mutation(api.artifacts.rename, { artifactId: made, title: 'Mine now' }))
		).toBe('artifact_not_found');
		expect(
			await code(
				bobOut.mutation(api.artifacts.create, { workspaceId, title: 'X', content: doc('x') })
			)
		).toBe('workspace_not_found');
		expect(await code(bobOut.query(api.members.list, { workspaceId }))).toBe('workspace_not_found');
		expect(await code(bobOut.query(api.projects.list, { workspaceId }))).toBe(
			'workspace_not_found'
		);
		expect((await bobOut.query(api.account.me, {}))?.workspaces).toEqual([]);

		// The set-up then takes his row away and gives him a workspace of his own.
		const own = (await bobOut.mutation(api.account.ensure, {})).workspaceId;
		expect(own).not.toBe(workspaceId);
		expect((await bobOut.query(api.account.me, {}))?.workspaces).toEqual([
			{ id: own, name: 'Bob', shared: false }
		]);
		expect((await alice.query(api.members.list, { workspaceId })).map((m) => m.name)).toEqual([
			'Alice'
		]);
		// What the team made is untouched.
		expect((await alice.query(api.artifacts.head, { artifactId: made })).title).toBe('Plan');
	});

	test('a token we cannot read admits nobody to an organisation’s workspace', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
		const unreadable: unknown[] = [undefined, 'org_acme', { org_acme: true }, [['org_acme']], [42]];
		for (const claim of unreadable) {
			const odd = person(t, 'Alice', claim);
			expect(await code(odd.query(api.artifacts.list, { workspaceId }))).toBe(
				'workspace_not_found'
			);
		}
		// And nobody without a token at all.
		expect(await code(t.query(api.artifacts.list, { workspaceId }))).toBe('unauthenticated');
	});

	test('coming back into the organisation brings the workspace back', async () => {
		const t = convexTest(schema, modules);
		const workspaceId = (await person(t, 'Alice', [ACME]).mutation(api.account.ensure, {}))
			.workspaceId;
		await person(t, 'Alice', []).mutation(api.account.ensure, {});
		const back = person(t, 'Alice', [ACME]);
		// Before the set-up has run there is no row yet: still out.
		expect(await code(back.query(api.artifacts.list, { workspaceId }))).toBe('workspace_not_found');
		await back.mutation(api.account.ensure, {});
		expect(await code(back.query(api.artifacts.list, { workspaceId }))).toBe('ok');
	});
});

describe('the organisation the invitation route acts on', () => {
	test('only a member learns the organisation behind a workspace', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		const bob = person(t, 'Bob', [ACME]);
		const carol = person(t, 'Carol', [GLOBEX]);
		const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
		await bob.mutation(api.account.ensure, {});
		await carol.mutation(api.account.ensure, {});

		expect(await alice.query(api.members.organisation, { workspaceId })).toEqual({
			orgCode: 'org_acme'
		});
		// A stranger, a member whose token no longer names the organisation (before any set-up
		// runs), nobody at all, and an id that is none: all the same answer.
		expect(await code(carol.query(api.members.organisation, { workspaceId }))).toBe(
			'workspace_not_found'
		);
		expect(await code(person(t, 'Bob', []).query(api.members.organisation, { workspaceId }))).toBe(
			'workspace_not_found'
		);
		expect(await code(t.query(api.members.organisation, { workspaceId }))).toBe('unauthenticated');
		expect(await code(alice.query(api.members.organisation, { workspaceId: 'not-an-id' }))).toBe(
			'workspace_not_found'
		);
		// Another table's id is not a workspace either.
		const artifact = await alice.mutation(api.artifacts.create, {
			workspaceId,
			title: 'Plan',
			content: doc('x')
		});
		expect(await code(alice.query(api.members.organisation, { workspaceId: artifact }))).toBe(
			'workspace_not_found'
		);
	});

	test('a workspace of one person has no organisation to invite into', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', []);
		const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
		expect(await alice.query(api.members.organisation, { workspaceId })).toEqual({
			orgCode: null
		});
	});
});

describe('organisations that are never a workspace', () => {
	test('the default organisation is not shared: each person in it gets a workspace of their own', async () => {
		process.env.KINDE_UNMAPPED_ORGS = 'org_default, org_internal';
		const t = convexTest(schema, modules);
		const DEFAULT = { id: 'org_default', name: 'Default' };
		const alice = person(t, 'Alice', [DEFAULT]);
		const bob = person(t, 'Bob', [DEFAULT, { id: 'org_internal', name: 'Internal' }]);
		const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
		const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
		expect(a).not.toBe(b);
		expect((await alice.query(api.account.me, {}))?.workspaces).toEqual([
			{ id: a, name: 'Alice', shared: false }
		]);
		expect(await code(bob.query(api.artifacts.list, { workspaceId: a }))).toBe(
			'workspace_not_found'
		);
		const mapped = await t.run(async (ctx) =>
			(await ctx.db.query('workspaces').take(50)).filter((w) => w.kindeOrgCode !== undefined)
		);
		expect(mapped).toEqual([]);
	});

	test('until the deployment names its default organisation, no organisation is a workspace', async () => {
		delete process.env.KINDE_UNMAPPED_ORGS;
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		const bob = person(t, 'Bob', [ACME]);
		const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
		const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
		expect(a).not.toBe(b);
		expect((await alice.query(api.account.me, {}))?.workspaces).toEqual([
			{ id: a, name: 'Alice', shared: false }
		]);
		for (const empty of ['', ' , ']) {
			process.env.KINDE_UNMAPPED_ORGS = empty;
			expect((await bob.query(api.account.me, {}))?.workspaces).toEqual([
				{ id: b, name: 'Bob', shared: false }
			]);
		}
		// Once it is named, the organisation's workspace appears and both are in it.
		process.env.KINDE_UNMAPPED_ORGS = 'org_default';
		const shared = (await alice.mutation(api.account.ensure, {})).workspaceId;
		expect((await bob.mutation(api.account.ensure, {})).workspaceId).toBe(shared);
		expect(shared).not.toBe(a);
	});

	test('an organisation named there later closes its workspace', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', [ACME]);
		const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
		process.env.KINDE_UNMAPPED_ORGS = 'org_acme';
		expect(await code(alice.query(api.artifacts.list, { workspaceId }))).toBe(
			'workspace_not_found'
		);
	});
});

describe('one person, no organisation', () => {
	test('a person whose token names no organisation has a workspace of their own', async () => {
		const t = convexTest(schema, modules);
		const alice = person(t, 'Alice', []);
		const bob = person(t, 'Bob', []);
		const made = await alice.mutation(api.account.ensure, {});
		const a = made.workspaceId;
		const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
		expect(a).not.toBe(b);
		expect(made.started).toEqual([a]);
		expect((await alice.query(api.account.me, {}))?.workspaces).toEqual([
			{ id: a, name: 'Alice', shared: false }
		]);
		expect(await code(bob.query(api.artifacts.list, { workspaceId: a }))).toBe(
			'workspace_not_found'
		);
		// Joining an organisation later keeps the own workspace and adds the shared one.
		const joined = person(t, 'Alice', [ACME]);
		await joined.mutation(api.account.ensure, {});
		expect((await joined.query(api.account.me, {}))?.workspaces.map((w) => w.shared)).toEqual([
			true,
			false
		]);
		expect(await code(joined.query(api.artifacts.list, { workspaceId: a }))).toBe('ok');
	});
});
