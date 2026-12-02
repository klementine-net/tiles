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
