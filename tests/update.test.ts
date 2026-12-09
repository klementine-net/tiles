import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newerThan, updateAnswer, versionOf } from '../src/lib/update.ts';
import { answerFor, askGitHub, Looker, looks } from '../src/lib/server/update.ts';
import { setShowWindow } from '../src/lib/server/window.ts';

/*
 * Looking for a newer version (docs/desktop.md, New versions). Nothing here reaches GitHub:
 * the answer is handed in.
 */

const HOUR = 60 * 60 * 1000;

test('versions are compared as numbers', () => {
	assert.deepEqual(versionOf('v0.0.3'), [0, 0, 3]);
	assert.deepEqual(versionOf(' 1.20.300 '), [1, 20, 300]);
	for (const not of ['', '1.2', '1.2.3.4', '1.2.x', '1.2.3-beta', 'latest', 3, null, undefined]) {
		assert.equal(versionOf(not), null, String(not));
	}
	assert.equal(newerThan('0.0.10', '0.0.9'), true);
	assert.equal(newerThan('0.1.0', '0.0.99'), true);
	assert.equal(newerThan('v1.0.0', '0.9.9'), true);
	assert.equal(newerThan('0.0.3', '0.0.3'), false);
	assert.equal(newerThan('0.0.2', '0.0.3'), false);
	// What is not a version is never newer, whichever side it stands on.
	assert.equal(newerThan('next', '0.0.3'), false);
	assert.equal(newerThan('0.0.4', 'dev'), false);
});

test('a copy the desktop app did not start asks nobody', async () => {
	assert.equal(looks(), false);
	let asked = 0;
	const looker = new Looker(async () => (asked++, '9.9.9'));
	assert.deepEqual(await answerFor('0.0.3', looker), { state: 'off' });
	assert.equal(asked, 0);
	setShowWindow(async () => {});
	try {
		assert.equal(looks(), true);
		assert.deepEqual(await answerFor('0.0.3', looker), { state: 'newer', latest: '9.9.9' });
		assert.equal(asked, 1);
	} finally {
		setShowWindow(undefined);
	}
});

test('the answer is one of newer, current and unknown', async () => {
	const says = (latest: string | null) => new Looker(async () => latest);
	assert.deepEqual(await answerFor('0.0.3', says('0.0.4'), true), {
		state: 'newer',
		latest: '0.0.4'
	});
	assert.deepEqual(await answerFor('0.0.3', says('0.0.3'), true), { state: 'current' });
	// A copy ahead of the latest release (built from the checkout) is current too.
	assert.deepEqual(await answerFor('0.0.4', says('0.0.3'), true), { state: 'current' });
	assert.deepEqual(await answerFor('0.0.3', says(null), true), { state: 'unknown' });
});

test('GitHub is asked once a day, and an hour after an ask that failed', async () => {
	let now = 0;
	let asked = 0;
	let next: string | null = '0.0.4';
	const looker = new Looker(
		async () => (asked++, next),
		() => now
	);
	// Asks that arrive together share one.
	assert.deepEqual(await Promise.all([looker.latest(), looker.latest()]), ['0.0.4', '0.0.4']);
	assert.equal(asked, 1);
	now = 23 * HOUR;
	assert.equal(await looker.latest(), '0.0.4');
	assert.equal(asked, 1);
	// A day later it asks again; a failure keeps what was known.
	now = 25 * HOUR;
	next = null;
	assert.equal(await looker.latest(), '0.0.4');
	assert.equal(asked, 2);
	now += HOUR / 2;
	assert.equal(await looker.latest(), '0.0.4');
	assert.equal(asked, 2);
	now += HOUR;
	next = '0.0.5';
	assert.equal(await looker.latest(), '0.0.5');
	assert.equal(asked, 3);
});

test('an ask that throws is an ask that failed', async () => {
	const looker = new Looker(async () => {
		throw new Error('no network');
	});
	assert.equal(await looker.latest(), null);
	assert.deepEqual(await answerFor('0.0.3', looker, true), { state: 'unknown' });
});

test('the app adds a client name to its question to GitHub and nothing else', async () => {
	const seen: { url: string; init: RequestInit | undefined }[] = [];
	const answers =
		(status: number, body: string): typeof fetch =>
		async (url, init) => {
			seen.push({ url: String(url), init });
			return new Response(body, { status });
		};
	assert.equal(await askGitHub(answers(200, '{"tag_name":"v0.0.4"}')), '0.0.4');
	assert.equal(seen.length, 1);
	assert.equal(seen[0].url, 'https://api.github.com/repos/klementine-net/tiles/releases/latest');
	assert.deepEqual(seen[0].init?.headers, {
		accept: 'application/vnd.github+json',
		'user-agent': 'Tiles'
	});
	assert.equal(seen[0].init?.method, undefined);
	assert.equal(seen[0].init?.body, undefined);
	assert.ok(seen[0].init?.signal instanceof AbortSignal);

	// What is not an answer about a version is no answer.
	assert.equal(await askGitHub(answers(403, '{"message":"rate limit"}')), null);
	assert.equal(await askGitHub(answers(404, '{}')), null);
	assert.equal(await askGitHub(answers(200, 'not json')), null);
	assert.equal(await askGitHub(answers(200, 'null')), null);
	assert.equal(await askGitHub(answers(200, '{"tag_name":"nightly"}')), null);
	assert.equal(
		await askGitHub(async () => {
			throw new TypeError('fetch failed');
		}),
		null
	);
});

test('a page takes only one of the four answers', () => {
	assert.deepEqual(updateAnswer({ state: 'off' }), { state: 'off' });
	assert.deepEqual(updateAnswer({ state: 'unknown' }), { state: 'unknown' });
	assert.deepEqual(updateAnswer({ state: 'current', more: 1 }), { state: 'current' });
	assert.deepEqual(updateAnswer({ state: 'newer', latest: 'v0.0.4' }), {
		state: 'newer',
		latest: '0.0.4'
	});
	// A version that is not one is never shown.
	assert.equal(updateAnswer({ state: 'newer', latest: '<b>0.0.4</b>' }), null);
	assert.equal(updateAnswer({ state: 'newer' }), null);
	assert.equal(updateAnswer({ state: 'else' }), null);
	assert.equal(updateAnswer(null), null);
	assert.equal(updateAnswer('newer'), null);
});
