import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHARE_DAYS } from '../../src/lib/share/service.ts';
import { cleanTitle, type Copy } from '../src/server/copy.ts';
import { ShareError } from '../src/server/errors.ts';
import { report } from '../src/server/report.ts';
import { change, DAY, fileOf, find, keep, remove, sweep } from '../src/server/store.ts';
import { fakeEnv } from './fakes.ts';

/* Keeping, finding, changing, deleting and the days, with a clock the test sets. */

const START = Date.UTC(2026, 11, 3, 12);
const END = START + SHARE_DAYS * DAY;
const copy = (title: string, file = 'words'): Copy => ({
	kind: 'document',
	title,
	file,
	size: file.length
});
const code = async (work: Promise<unknown>) => {
	try {
		await work;
		return 'no refusal';
	} catch (e) {
		assert.ok(e instanceof ShareError, String(e));
		return e.code;
	}
};

test('a copy is kept under a link of its own, and nothing is kept about who sent it', async () => {
	const { env, db, files } = fakeEnv();
	const one = await keep(env, copy('Menu', 'Pies'), START);
	const two = await keep(env, copy('Menu', 'Pies'), START);
	assert.notEqual(one.tile.token, two.tile.token);
	const found = await find(env, one.tile.token, START);
	assert.deepEqual(found, one.tile);
	assert.equal(await new Response(await fileOf(env, found)).text(), 'Pies');
	const row = db.prepare('SELECT * FROM tiles').get()!;
	assert.deepEqual(Object.keys(row).sort(), [
		'expires_at',
		'key_hash',
		'kind',
		'made_at',
		'size',
		'title',
		'token'
	]);
	// The key that changes it is not in the database, only what it can be checked with.
	assert.ok(!JSON.stringify(row).includes(one.key));
	assert.equal(files.size, 2);
});

test('on its last day it is gone for everyone at once, and the clean-up takes the file', async () => {
	const { env, db, files } = fakeEnv();
	const { tile } = await keep(env, copy('a'), START);
	const later = await keep(env, copy('b'), START + DAY);
	assert.equal(tile.expiresAt, END);
	assert.equal((await find(env, tile.token, END - 1)).title, 'a');
	assert.equal(await code(find(env, tile.token, END)), 'tile_not_found');
	assert.equal(files.size, 2);
	assert.equal(await sweep(env, END), 1);
	assert.deepEqual([...files.keys()], [later.tile.token]);
	assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tiles').get()!.n, 1);
	assert.equal(await sweep(env, END), 0);
});

test('the clean-up takes more than one round', async () => {
	const { env, files } = fakeEnv();
	for (let i = 0; i < 230; i++) await keep(env, copy(String(i)), START);
	assert.equal(await sweep(env, END), 230);
	assert.equal(files.size, 0);
});

test('its key puts a newer copy behind the link, and the days count anew', async () => {
	const { env } = fakeEnv();
	const { tile, key } = await keep(env, copy('Menu', 'old'), START);
	const other = await keep(env, copy('Other'), START);
	for (const wrong of ['', 'guess', other.key]) {
		assert.equal(
			await code(change(env, tile.token, wrong, copy('x'), START)),
			'key_invalid',
			wrong
		);
	}
	const at = START + 10 * DAY;
	const changed = await change(env, tile.token, key, copy('New menu', 'new'), at);
	assert.equal(changed.token, tile.token);
	assert.equal(changed.expiresAt, at + SHARE_DAYS * DAY);
	const found = await find(env, tile.token, END + DAY);
	assert.deepEqual(found, changed);
	assert.equal(await new Response(await fileOf(env, found)).text(), 'new');
	// Once its days are over, no key brings it back.
	assert.equal(
		await code(change(env, tile.token, key, copy('x'), changed.expiresAt)),
		'tile_not_found'
	);
	assert.equal(await code(change(env, 'nothing', key, copy('x'), START)), 'tile_not_found');
});

test('only its key deletes a copy; deleted twice is deleted', async () => {
	const { env, files } = fakeEnv();
	const { tile, key } = await keep(env, copy('a'), START);
	const other = await keep(env, copy('b'), START);
	assert.equal(await code(remove(env, tile.token, '')), 'key_invalid');
	assert.equal(await code(remove(env, tile.token, other.key)), 'key_invalid');
	await remove(env, tile.token, key);
	await remove(env, tile.token, key);
	await remove(env, 'never there', key);
	assert.equal(await code(find(env, tile.token, START)), 'tile_not_found');
	assert.deepEqual([...files.keys()], [other.tile.token]);
});

test('when sharing is paused or full, what is there stays, and nothing new stays behind', async () => {
	const { env, db, files } = fakeEnv();
	const { tile } = await keep(env, copy('a'), START);
	db.prepare("INSERT INTO settings VALUES ('sharing', 'off')").run();
	assert.equal(await code(keep(env, copy('b'), START)), 'sharing_paused');
	assert.equal((await find(env, tile.token, START)).title, 'a');
	assert.equal(files.size, 1);
	const full = fakeEnv({ STORAGE_GB: '0.000000005' });
	const first = await keep(full.env, copy('a', 'abc'), START);
	assert.equal(await code(keep(full.env, copy('b', 'abc'), START)), 'storage_full');
	// What replaces a copy counts for what it adds.
	await change(full.env, first.tile.token, first.key, copy('a', 'abcd'), START);
	assert.equal(
		await code(change(full.env, first.tile.token, first.key, copy('a', 'abcdef'), START)),
		'storage_full'
	);
	// What has run out takes room until the clean-up has deleted its file.
	assert.equal(await code(keep(full.env, copy('b', 'abc'), END)), 'storage_full');
	await sweep(full.env, END);
	await keep(full.env, copy('b', 'abc'), END);
});

test('pages can be turned off alone: none is taken, and those there open for nobody', async () => {
	const { env, db } = fakeEnv();
	const page = await keep(env, { ...copy('a page'), kind: 'page' }, START);
	const { tile } = await keep(env, copy('words'), START);
	db.prepare("INSERT INTO settings VALUES ('pages', 'off')").run();
	assert.equal(await code(find(env, page.tile.token, START)), 'tile_not_found');
	assert.equal(await code(keep(env, { ...copy('b'), kind: 'page' }, START)), 'sharing_paused');
	assert.equal((await find(env, tile.token, START)).title, 'words');
	await keep(env, copy('c'), START);
	// Whoever shared one can still end it.
	await remove(env, page.tile.token, page.key);
	db.prepare("UPDATE settings SET value = 'on'").run();
	await keep(env, { ...copy('d'), kind: 'page' }, START);
});

test('a title is safe to show and to save under', () => {
	assert.equal(cleanTitle('  Autumn\n menu\u202egpj.exe '), 'Autumn menu gpj.exe');
	assert.equal(cleanTitle('\u0000\u200b'), 'Untitled');
	assert.equal([...cleanTitle('🥧'.repeat(500))].length, 200);
});

test('a report is written down and an email goes out; the copy stays until a person decides', async () => {
	const mails: Record<string, unknown>[] = [];
	const { env, db } = fakeEnv({
		EMAIL: { send: async (mail) => void mails.push(mail) },
		REPORTS_TO: 'to@example.com',
		REPORTS_FROM: 'from@example.com'
	});
	const { tile } = await keep(env, copy('a'), START);
	const say = (body: unknown) => report(env, tile, body, `https://x/${tile.token}`, START);
	await say({ reason: 'harmful', note: ' a trick ', contact: '' });
	assert.equal(db.prepare('SELECT note FROM reports').get()!.note, 'a trick');
	assert.equal(mails.length, 1);
	assert.match(String(mails[0].text), /a trick/);
	assert.equal((await find(env, tile.token, START)).title, 'a');
	for (const body of [
		null,
		'harmful',
		{ reason: 'boring' },
		{ reason: 'other', note: 'x'.repeat(2001) },
		{ reason: 'other', contact: 'x'.repeat(255) }
	]) {
		assert.equal(await code(say(body)), 'report_invalid', JSON.stringify(body)?.slice(0, 40));
	}
	// Reports go with time too.
	await sweep(env, START + 181 * DAY);
	assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reports').get()!.n, 0);
});

test('a report is kept even when the email does not go out', async () => {
	const { env, db } = fakeEnv({
		EMAIL: {
			send: async () => {
				throw new Error('no');
			}
		},
		REPORTS_TO: 'to@example.com',
		REPORTS_FROM: 'from@example.com'
	});
	const { tile } = await keep(env, copy('a'), START);
	await report(env, tile, { reason: 'other' }, 'https://x', START);
	assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reports').get()!.n, 1);
});
