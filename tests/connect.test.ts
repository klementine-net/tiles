import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	AGENT_WAYS,
	connectStep,
	connectText,
	newToken,
	type AgentToken
} from '../src/routes/_lib/connect.ts';

/*
 * Connecting an agent: what Home shows for every state of the person's tokens, and the texts a
 * person copies.
 */

const token = (id: string, more: Partial<AgentToken> = {}): AgentToken => ({
	id,
	mine: true,
	...more
});

test('Home says nothing until the tokens are read', () => {
	assert.equal(connectStep(undefined, undefined), 'none');
	assert.equal(connectStep(undefined, 'a'), 'none');
});

test('with no agent of their own, the ways in are offered, whatever the others have', () => {
	assert.equal(connectStep([], undefined), 'offer');
	const theirs = token('a', { mine: false, lastUsedAt: 1 });
	assert.equal(connectStep([theirs], undefined), 'offer');
	// The token made here was revoked: its command no longer works, so it is not shown.
	assert.equal(connectStep([], 'a'), 'offer');
});

test('a token made in this window shows its command, one from before waits', () => {
	const two = [token('a'), token('b')];
	assert.equal(connectStep(two, 'a'), 'run');
	assert.equal(connectStep(two, undefined), 'waiting');
	assert.equal(connectStep(two, 'gone'), 'waiting');
});

test('once an agent of theirs has written, nothing is said any more', () => {
	const used = token('a', { lastUsedAt: 1 });
	assert.equal(connectStep([used], undefined), 'none');
	assert.equal(connectStep([used], 'a'), 'none');
	assert.equal(connectStep([used, token('b')], 'b'), 'none');
});

test('every way carries the address and the token', () => {
	for (const way of AGENT_WAYS) {
		const text = connectText(way, 'http://localhost:47610', 'tiles_abc');
		assert.match(text, /http:\/\/localhost:47610\/mcp/);
		assert.match(text, /tiles_abc/);
	}
	// Claude Code's default is the folder the command was run in; Tiles belongs in all of them.
	assert.match(connectText('claude', 'http://x', 't'), /^claude mcp add --scope user /);
});

test('a token is 32 random bytes that fit a header and a shell', () => {
	const made = new Set(Array.from({ length: 50 }, newToken));
	assert.equal(made.size, 50);
	for (const t of made) assert.match(t, /^tiles_[A-Za-z0-9_-]{43}$/);
});
