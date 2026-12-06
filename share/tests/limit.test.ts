import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShareError } from '../src/server/errors.ts';
import { countUse } from '../src/server/limit.ts';
import { DAY } from '../src/server/store.ts';
import { newToken } from '../src/server/token.ts';
import { fakeEnv } from './fakes.ts';

const NOON = Date.UTC(2026, 11, 3, 12);
const FILE = '/[token]/file';
type Asked = Parameters<typeof countUse>[1];
const ask = (id: string | null, method = 'GET', token = newToken(), address = '192.0.2.1') =>
	({
		route: { id },
		params: { token },
		request: new Request('https://x/', { method, headers: { 'cf-connecting-ip': address } })
	}) as Asked;
/** `ok`, or the refusal's code. */
const said = (env: Parameters<typeof countUse>[0], asked: Asked, now = NOON) =>
	countUse(env, asked, now).then(
		() => 'ok',
		(e) => (e instanceof ShareError ? `${e.status} ${e.code}` : String(e))
	);

test('the day’s uses are counted together, and the next day begins anew', async () => {
	const { env, db } = fakeEnv({ USES_A_DAY: '3' });
	assert.equal(await said(env, ask('/api/tiles', 'POST')), 'ok');
	assert.equal(await said(env, ask('/api/tiles/[token]', 'PUT')), 'ok');
	assert.equal(await said(env, ask(FILE)), 'ok');
	for (const asked of [ask(FILE), ask(FILE, 'HEAD'), ask('/api/tiles', 'POST')]) {
		assert.equal(await said(env, asked), '503 day_used_up');
	}
	assert.equal(db.prepare('SELECT uses FROM days').get()!.uses, 3);
	assert.equal(await said(env, ask(FILE), NOON + DAY), 'ok');
});

test('what cannot reach a copy is not counted, and one can always be deleted', async () => {
	const { env, db } = fakeEnv({ USES_A_DAY: '1' });
	assert.equal(await said(env, ask(FILE)), 'ok');
	for (const asked of [
		ask('/'),
		ask(null),
		ask('/[token]'),
		ask('/[token]/report', 'POST'),
		ask(FILE, 'GET', 'wp-login'),
		ask('/api/tiles'),
		ask('/api/tiles', 'OPTIONS'),
		ask('/api/tiles/[token]', 'DELETE')
	]) {
		assert.equal(await said(env, asked), 'ok', `${asked.request.method} ${asked.route.id}`);
	}
	assert.equal(db.prepare('SELECT uses FROM days').get()!.uses, 1);
});

test('asked for at once, no more than the limit get through', async () => {
	const { env } = fakeEnv({ USES_A_DAY: '20' });
	const answers = await Promise.all(Array.from({ length: 50 }, () => said(env, ask(FILE))));
	assert.equal(answers.filter((answer) => answer === 'ok').length, 20);
});

test('one address that asks too often is refused before it takes anything from the day', async () => {
	const PER_ADDRESS = { limit: async ({ key }: { key: string }) => ({ success: key !== 'busy' }) };
	const { env, db } = fakeEnv({ PER_ADDRESS } as Partial<Parameters<typeof countUse>[0]>);
	assert.equal(await said(env, ask(FILE, 'GET', undefined, 'busy')), '429 rate_limited');
	assert.equal(db.prepare('SELECT uses FROM days').get(), undefined);
	assert.equal(await said(env, ask(FILE, 'GET', undefined, 'calm')), 'ok');
});

test('a limit that is missing or no number lets nothing more through', async () => {
	for (const USES_A_DAY of [undefined, 'many', '']) {
		const { env } = fakeEnv({ USES_A_DAY });
		await countUse(env, ask(FILE), NOON);
		assert.equal(await said(env, ask(FILE)), '503 day_used_up', String(USES_A_DAY));
	}
});
