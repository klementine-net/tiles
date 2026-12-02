import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computerName, nameInPasswd } from '../server/person.ts';

/*
 * The local person's first name in the app: the computer's full name for the account, else its
 * login name (server/person.ts).
 */

const PASSWD = [
	'root:x:0:0:root:/root:/bin/bash',
	'ada:x:1000:1000:Ada Lovelace,Room 1,555-0100,:/home/ada:/bin/zsh',
	'bob:x:1001:1001::/home/bob:/bin/sh',
	'broken line',
	''
].join('\n');

test('the full name is the comment field of the account’s line, up to its first comma', () => {
	assert.equal(nameInPasswd(PASSWD, 1000), 'Ada Lovelace');
	assert.equal(nameInPasswd(PASSWD, 0), 'root');
	// An account without one, or one that is not there: nothing, and the login name is used.
	assert.equal(nameInPasswd(PASSWD, 1001), '');
	assert.equal(nameInPasswd(PASSWD, 4242), '');
	assert.equal(nameInPasswd('', 1000), '');
});

test('this computer gives a name, never longer than asked for', () => {
	const name = computerName(60);
	assert.ok(name.length > 0 && name.length <= 60);
	assert.ok(computerName(3).length <= 3);
});
