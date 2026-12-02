import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateRows, bucketOf, momentOf, outputKey } from '../src/lib/kinds/aggregate.ts';

/*
 * Rows summed up without a database (src/lib/kinds/aggregate.ts): groups, spans of time, the
 * five aggregations, sorting and cutting, worked out from rows alone.
 */

const SALES = [
	{ Date: '2026-01-15', Region: 'EU', Amount: 1200 },
	{ Date: '2026-01-20', Region: 'US', Amount: '300' },
	{ Date: '2026-02-03', Region: 'EU', Amount: 1750 },
	{ Date: '15.02.2026', Region: 'US', Amount: 500 },
	{ Date: '2026-03-01T23:30', Region: 'EU', Amount: null },
	{ Date: 'soon', Region: 'EU', Amount: 'n/a' }
];

test('all rows are one group without a key; each aggregation per group', () => {
	assert.deepEqual(
		aggregateRows(SALES, {
			aggregations: [
				{ fn: 'count' },
				{ fn: 'sum', field: 'Amount' },
				{ fn: 'avg', field: 'Amount' },
				{ fn: 'min', field: 'Amount' },
				{ fn: 'max', field: 'Amount', as: 'Most' }
			]
		}),
		[{ count: 6, sum_Amount: 3750, avg_Amount: 937.5, min_Amount: 300, Most: 1750 }]
	);
	assert.equal(outputKey({ fn: 'count' }), 'count');
	assert.equal(outputKey({ fn: 'avg', field: 'x' }), 'avg_x');
	assert.throws(() => aggregateRows(SALES, { aggregations: [{ fn: 'sum' }] }), /requires a field/);
});

test('groups keep the order they first appear in, unless sorted; a limit cuts after sorting', () => {
	const byRegion = aggregateRows(SALES, {
		aggregations: [{ fn: 'sum', field: 'Amount', as: 'Amount' }],
		groupBy: ['Region']
	});
	assert.deepEqual(byRegion, [
		{ Region: 'EU', Amount: 2950 },
		{ Region: 'US', Amount: 800 }
	]);
	assert.deepEqual(
		aggregateRows(SALES, {
			aggregations: [{ fn: 'sum', field: 'Amount', as: 'Amount' }],
			groupBy: ['Region'],
			sorters: [{ field: 'Amount', order: 'asc' }],
			limit: 1
		}),
		[{ Region: 'US', Amount: 800 }]
	);
	// A group with no number has none to show.
	assert.deepEqual(
		aggregateRows([{ k: 'a', v: 'x' }], {
			aggregations: [{ fn: 'max', field: 'v' }],
			groupBy: ['k']
		}),
		[{ k: 'a', max_v: null }]
	);
	assert.deepEqual(aggregateRows([], { aggregations: [{ fn: 'count' }] }), []);
});

test('a span of time is a group key that sorts in time order', () => {
	assert.deepEqual(
		aggregateRows(SALES, {
			aggregations: [{ fn: 'sum', field: 'Amount', as: 'Amount' }],
			timeBucket: { field: 'Date', granularity: 'month', as: 'Month' },
			sorters: [{ field: 'Month', order: 'asc' }]
		}),
		[
			// Text that is no date has no month; it sorts first, where it is seen.
			{ Month: null, Amount: null },
			{ Month: '2026-01', Amount: 1500 },
			{ Month: '2026-02', Amount: 2250 },
			{ Month: '2026-03', Amount: null }
		]
	);
	const at = '2026-01-15T09:45';
	assert.equal(bucketOf(at, 'hour'), '2026-01-15T09:00');
	assert.equal(bucketOf(at, 'day'), '2026-01-15');
	assert.equal(bucketOf(at, 'week'), '2026-01-12');
	assert.equal(bucketOf('2026-01-04', 'week'), '2025-12-29');
	assert.equal(bucketOf(at, 'month'), '2026-01');
	assert.equal(bucketOf('2026-11-30', 'quarter'), '2026-Q4');
	assert.equal(bucketOf(at, 'year'), '2026');
	assert.equal(bucketOf(new Date(Date.UTC(2026, 4, 2)), 'day'), '2026-05-02');
});

test('a moment is a date as a file writes it or day.month.year, never a guess', () => {
	assert.equal(momentOf('2026-01-15')?.toISOString(), '2026-01-15T00:00:00.000Z');
	assert.equal(momentOf('2026-01-15 08:30')?.toISOString(), '2026-01-15T08:30:00.000Z');
	assert.equal(momentOf('2026-01-15T08:30:00+02:00')?.toISOString(), '2026-01-15T06:30:00.000Z');
	assert.equal(momentOf('5.3.2026')?.toISOString(), '2026-03-05T00:00:00.000Z');
	for (const no of [
		'1/2/2026',
		'2026-02-30',
		'31.02.2026',
		'2026-13-01',
		'soon',
		'',
		45000,
		null
	]) {
		assert.equal(momentOf(no), null, String(no));
	}
});
