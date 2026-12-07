import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointDetail, pointOf } from '../src/lib/comments/place.ts';

test('a point is kept as a detail and read back', () => {
	assert.equal(pointDetail({ x: 120.4, y: -33.6 }), 'at:120,-34');
	assert.deepEqual(pointOf('at:120,-34'), { x: 120, y: -34 });
	// A slide's point: parts of its width and height.
	assert.equal(pointDetail({ x: 0.42137, y: 0.5 }, 4), 'at:0.4214,0.5');
	assert.deepEqual(pointOf('at:0.4214,0.5'), { x: 0.4214, y: 0.5 });
	// Never minus zero, which would not read as the same point.
	assert.equal(pointDetail({ x: -0.2, y: 0 }), 'at:0,0');
});

test('a detail that is no point is none: a range, nothing, something like one', () => {
	for (const detail of [
		undefined,
		'',
		'B2:C5',
		'B2',
		'at:',
		'at:1',
		'at:1,2,3',
		'at:a,b',
		' at:1,2'
	])
		assert.equal(pointOf(detail), null, String(detail));
});
