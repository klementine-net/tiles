/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';

/*
 * A person's name: the sign-in's (or, on one's own computer, the computer's) until the person
 * chooses one in Settings; then theirs, whatever the sign-in says next.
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

/** Signed in as `name`, with the same account every time. */
const signedIn = (t: ReturnType<typeof convexTest>, name: string) =>
	t.withIdentity({ tokenIdentifier: 'kinde|ada', name });

afterEach(() => {
	delete process.env.DEV_USER_ID;
	delete process.env.DEV_USER_NAME;
});

describe('a name of their own', () => {
	test('the sign-in names the person until they choose a name, which then stays', async () => {
		const t = convexTest(schema, modules);
		await signedIn(t, 'Ada').mutation(api.account.ensure, {});
		expect((await signedIn(t, 'Ada').query(api.account.me, {}))?.name).toBe('Ada');

		// The sign-in's name changes, and the person's with it.
		await signedIn(t, 'Ada L.').mutation(api.account.ensure, {});
		expect((await signedIn(t, 'Ada L.').query(api.account.me, {}))?.name).toBe('Ada L.');

		// Chosen in Settings, trimmed; a later sign-in with another name leaves it.
		await signedIn(t, 'Ada L.').mutation(api.account.rename, { name: '  Ada Lovelace ' });
		await signedIn(t, 'A. King').mutation(api.account.ensure, {});
		expect((await signedIn(t, 'A. King').query(api.account.me, {}))?.name).toBe('Ada Lovelace');
	});

	test('a name is 1 to 60 characters, and only someone who has arrived has one to change', async () => {
		const t = convexTest(schema, modules);
		const ada = signedIn(t, 'Ada');
		expect(await code(ada.mutation(api.account.rename, { name: 'Ada' }))).toBe('user_unknown');
		await ada.mutation(api.account.ensure, {});
		expect(await code(ada.mutation(api.account.rename, { name: '   ' }))).toBe('name_invalid');
		expect(await code(ada.mutation(api.account.rename, { name: 'x'.repeat(61) }))).toBe(
			'name_invalid'
		);
		expect(await code(ada.mutation(api.account.rename, { name: 'x'.repeat(60) }))).toBe('ok');
		expect(await code(t.mutation(api.account.rename, { name: 'Ada' }))).toBe('unauthenticated');
	});

	test('on one’s own computer the person is named by the computer, and their own name wins', async () => {
		const t = convexTest(schema, modules);
		process.env.DEV_USER_ID = 'owner';
		process.env.DEV_USER_NAME = 'Grace Hopper';
		await t.mutation(api.account.ensure, {});
		expect((await t.query(api.account.me, {}))?.name).toBe('Grace Hopper');
		await t.mutation(api.account.rename, { name: 'Grace' });
		await t.mutation(api.account.ensure, {});
		expect((await t.query(api.account.me, {}))?.name).toBe('Grace');
	});

	test('without the computer’s name the local person keeps the stand-in', async () => {
		const t = convexTest(schema, modules);
		process.env.DEV_USER_ID = 'owner';
		await t.mutation(api.account.ensure, {});
		expect((await t.query(api.account.me, {}))?.name).toBe('Dev user');
	});
});

describe('what an agent is told when its edit meets someone’s change', () => {
	const TOKEN = 'tok_clash_0123456789abcdef0123456789';

	test('nothing until the person asks; then their words, and none while it is off', async () => {
		const t = convexTest(schema, modules);
		const ada = signedIn(t, 'Ada');
		const { workspaceId } = await ada.mutation(api.account.ensure, {});
		await ada.mutation(api.tokens.create, { workspaceId, name: 'Agent', token: TOKEN });
		const note = () => t.query(api.agent.clashNote, { token: TOKEN });

		expect((await ada.query(api.account.me, {}))?.clash).toBeUndefined();
		expect(await note()).toBeNull();

		await ada.mutation(api.account.setClash, { on: true, text: '  Ask me first.  ' });
		expect((await ada.query(api.account.me, {}))?.clash).toEqual({
			on: true,
			text: 'Ask me first.'
		});
		expect(await note()).toBe('Ask me first.');

		// Off keeps the words for later, and the agent decides for itself again.
		await ada.mutation(api.account.setClash, { on: false, text: 'Ask me first.' });
		expect((await ada.query(api.account.me, {}))?.clash).toEqual({
			on: false,
			text: 'Ask me first.'
		});
		expect(await note()).toBeNull();
	});

	test('on needs 1 to 500 characters; off may be empty; a revoked token is told nothing', async () => {
		const t = convexTest(schema, modules);
		const ada = signedIn(t, 'Ada');
		const { workspaceId } = await ada.mutation(api.account.ensure, {});
		const tokenId = await ada.mutation(api.tokens.create, {
			workspaceId,
			name: 'Agent',
			token: TOKEN
		});

		expect(await code(ada.mutation(api.account.setClash, { on: true, text: '   ' }))).toBe(
			'clash_text_invalid'
		);
		expect(
			await code(ada.mutation(api.account.setClash, { on: false, text: 'x'.repeat(501) }))
		).toBe('clash_text_invalid');
		expect(
			await code(ada.mutation(api.account.setClash, { on: true, text: 'x'.repeat(500) }))
		).toBe('ok');
		expect(await code(ada.mutation(api.account.setClash, { on: false, text: '' }))).toBe('ok');
		expect(await code(t.mutation(api.account.setClash, { on: false, text: '' }))).toBe(
			'unauthenticated'
		);

		await ada.mutation(api.account.setClash, { on: true, text: 'Ask me first.' });
		await ada.mutation(api.tokens.revoke, { tokenId });
		expect(await code(t.query(api.agent.clashNote, { token: TOKEN }))).toBe('token_invalid');
	});
});
