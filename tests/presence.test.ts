import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PERSON_HUE_COUNT, ownHue, pickHue } from '../src/lib/live/presence.ts';
import { PERSON_HUES } from '../src/lib/registry/ui/avatar/tint.ts';

test('the server hands out as many hues as the theme has', () => {
	assert.equal(PERSON_HUE_COUNT, PERSON_HUES.length);
	for (const id of ['a', 'jn7a', 'jn7bm48rnb1ytncpwezv5313bh8j9qy3']) {
		assert.ok(ownHue(id) >= 0 && ownHue(id) < PERSON_HUE_COUNT);
	}
});

test('someone arriving gets their own hue when it is free, else the next free one', () => {
	const id = 'jn7a';
	const own = ownHue(id);
	assert.equal(pickHue(id, []), own);
	assert.equal(pickHue(id, [own]), (own + 1) % PERSON_HUE_COUNT);
	assert.equal(pickHue(id, [own, (own + 1) % PERSON_HUE_COUNT]), (own + 2) % PERSON_HUE_COUNT);
});

test('when every hue is taken, hues repeat: the arriving person gets their own', () => {
	const all = Array.from({ length: PERSON_HUE_COUNT }, (_, i) => i);
	assert.equal(pickHue('jn7a', all), ownHue('jn7a'));
});
