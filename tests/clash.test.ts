import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedSinceDetail } from '../src/lib/live/conflict.ts';

/*
 * What an agent reads when its edit is refused because someone changed the same thing after it
 * read (`changed_since_read`). Agents act on these words, so they are held letter for letter.
 */

test('without a note the agent reads again and decides for itself', () => {
	const detail = changedSinceDetail({ baseRev: 5, names: ['B2', 'C3'], kind: 'sheet' });
	assert.equal(detail, 'Changed since rev 5: B2, C3. Read the sheet again, then decide.');
	assert.equal(
		changedSinceDetail({ baseRev: 5, names: ['B2'], kind: 'sheet', note: null }),
		'Changed since rev 5: B2. Read the sheet again, then decide.'
	);
	assert.equal(
		changedSinceDetail({ baseRev: 5, names: ['B2'], kind: 'sheet', note: '' }),
		'Changed since rev 5: B2. Read the sheet again, then decide.'
	);
});

test('with a note the agent reads again and is given the person’s words', () => {
	assert.equal(
		changedSinceDetail({
			baseRev: 12,
			names: ['block-a'],
			kind: 'document',
			note: 'Ask me first.'
		}),
		'Changed since rev 12: block-a. Read the document again. The person you work for asks: Ask me first.'
	);
});
