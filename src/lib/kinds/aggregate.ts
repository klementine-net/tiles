/*
 * Summing rows up without a database: group them by fields and by a span of time, and work out
 * count, sum, average, minimum and maximum per group, then sort and cut. The same description
 * a backend would take (`Aggregate`), worked out in process over rows already at hand, for a
 * source with no query language of its own (a sheet). Plain TypeScript with no import.
 *
 * - Groups keep the order they first appear in, unless `sorters` say otherwise. Without
 *   `groupBy` or a time bucket, all rows are one group.
 * - A time bucket is text that sorts in time order: `2026-01-15T09:00`, `2026-01-15`, the
 *   Monday of an ISO week, `2026-01`, `2026-Q1`, `2026`. A value is a moment when it is a `Date`
 *   or text written as a file writes a date (`2026-01-15`, with a time and a zone if it has
 *   them) or as day.month.year (`15.01.2026`); a date without a zone is UTC. Other text, such as
 *   `1/2/2026`, says nothing certain about the day, so its bucket is null.
 * - Sum, average, minimum and maximum take numbers, or text that is one; anything else is left
 *   out. A group with no number gets null; count counts rows.
 * - Not here: filters (a backend's `where`), field paths into nested values, percentiles.
 */

export type AggregateFn = 'count' | 'sum' | 'avg' | 'min' | 'max';

export const AGGREGATE_FNS: readonly AggregateFn[] = ['count', 'sum', 'avg', 'min', 'max'];

export interface AggregateField {
	fn: AggregateFn;
	/** Source field; not required for `count`. */
	field?: string;
	/** Output key. Default: `count` for count, `${fn}_${field}` otherwise. */
	as?: string;
}

export type TimeGranularity = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

export const TIME_GRANULARITIES: readonly TimeGranularity[] = [
	'hour',
	'day',
	'week',
	'month',
	'quarter',
	'year'
];

export interface TimeBucket {
	field: string;
	granularity: TimeGranularity;
	/** Output key for the bucket. Default: `${field}_${granularity}`. */
	as?: string;
}

export type AggregateSort = { field: string; order: 'asc' | 'desc' };

/** What to work out over the rows. */
export interface Aggregate {
	aggregations: AggregateField[];
	/** Field names to group by; each becomes an output key. */
	groupBy?: string[];
	/** Optional time bucketing; an additional group key. */
	timeBucket?: TimeBucket;
	/** Sorting over output keys (group keys or aggregation keys). */
	sorters?: AggregateSort[];
	/** At most this many result rows, after sorting. */
	limit?: number;
}

/** One row: values by field name. */
export type Row = Record<string, unknown>;

const pad = (n: number) => String(n).padStart(2, '0');

/** An aggregation's output key. */
export function outputKey(agg: AggregateField): string {
	if (agg.as) return agg.as;
	return agg.fn === 'count' ? 'count' : `${agg.fn}_${agg.field}`;
}

/** A time bucket's output key. */
export const bucketKey = (bucket: TimeBucket) =>
	bucket.as ?? `${bucket.field}_${bucket.granularity}`;

const ISO =
	/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const DOTTED = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;

/**
 * A moment from a value: a Date, or text written as a date is written in a file (2026-01-15,
 * with a time and a zone if it has them) or as day.month.year (15.01.2026). Other text says
 * nothing about which day it is (1/2/2026 is the first of February in one country and the
 * second of January in another), so it is no moment: null. A date without a zone is UTC.
 */
export function momentOf(raw: unknown): Date | null {
	if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
	if (typeof raw !== 'string') return null;
	const text = raw.trim();
	const iso = ISO.exec(text);
	if (iso) {
		const [, y, mo, d, h = '0', mi = '0', sec = '0', zone] = iso;
		if (zone) {
			const date = new Date(text.replace(' ', 'T'));
			return Number.isNaN(date.getTime()) ? null : date;
		}
		const date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec));
		return date.getUTCMonth() === +mo - 1 && date.getUTCDate() === +d ? date : null;
	}
	const dotted = DOTTED.exec(text);
	if (dotted) {
		const [, d, m, y] = dotted.map(Number);
		const date = new Date(Date.UTC(y, m - 1, d));
		return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
	}
	return null;
}

/** The span of time a value falls in, as text that sorts in time order; null for no moment. */
export function bucketOf(raw: unknown, granularity: TimeGranularity): string | null {
	const date = momentOf(raw);
	if (!date) return null;
	const y = date.getUTCFullYear();
	const m = date.getUTCMonth();
	switch (granularity) {
		case 'hour':
			return `${y}-${pad(m + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:00`;
		case 'day':
			return `${y}-${pad(m + 1)}-${pad(date.getUTCDate())}`;
		case 'week': {
			// truncated to the ISO week's Monday
			const monday = new Date(Date.UTC(y, m, date.getUTCDate()));
			const day = monday.getUTCDay() || 7;
			monday.setUTCDate(monday.getUTCDate() - day + 1);
			return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
		}
		case 'month':
			return `${y}-${pad(m + 1)}`;
		case 'quarter':
			return `${y}-Q${Math.floor(m / 3) + 1}`;
		case 'year':
			return String(y);
	}
}

function compareValues(a: unknown, b: unknown): number {
	if (a == null && b == null) return 0;
	if (a == null) return -1;
	if (b == null) return 1;
	if (typeof a === 'number' && typeof b === 'number') return a - b;
	return String(a).localeCompare(String(b));
}

/** A value as a number for sum, average, minimum and maximum; anything else counts as none. */
const numberOf = (value: unknown): number | undefined => {
	if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
	if (typeof value === 'string' && value.trim() !== '') {
		const n = Number(value);
		return Number.isFinite(n) ? n : undefined;
	}
	return undefined;
};

/**
 * The rows summed up: grouped by `groupBy` and the time bucket (groups in the order they first
 * appear), each aggregation worked out per group, then sorted by `sorters` and cut to `limit`.
 * Without any group key the whole set is one group. An aggregation over a group with no number
 * is null. Throws for an aggregation other than count without a field.
 */
export function aggregateRows(rows: readonly Row[], params: Aggregate): Row[] {
	const { aggregations, groupBy = [], timeBucket, sorters, limit } = params;
	for (const agg of aggregations) {
		if (agg.fn !== 'count' && !agg.field) {
			throw new Error(`aggregate: "${agg.fn}" requires a field`);
		}
	}
	const timeKey = timeBucket ? bucketKey(timeBucket) : undefined;

	const groups = new Map<string, { keys: Row; rows: Row[] }>();
	for (const row of rows) {
		const keyValues: Row = {};
		for (const field of groupBy) keyValues[field] = row[field] ?? null;
		if (timeBucket && timeKey) {
			keyValues[timeKey] = bucketOf(row[timeBucket.field], timeBucket.granularity);
		}
		const mapKey = JSON.stringify(Object.values(keyValues));
		let group = groups.get(mapKey);
		if (!group) {
			group = { keys: keyValues, rows: [] };
			groups.set(mapKey, group);
		}
		group.rows.push(row);
	}

	const result = [...groups.values()].map(({ keys, rows: groupRows }) => {
		const out: Row = { ...keys };
		for (const agg of aggregations) {
			const key = outputKey(agg);
			if (agg.fn === 'count') {
				out[key] = groupRows.length;
				continue;
			}
			const values = groupRows
				.map((r) => numberOf(r[agg.field!]))
				.filter((v): v is number => v !== undefined);
			if (values.length === 0) out[key] = null;
			else if (agg.fn === 'sum') out[key] = values.reduce((a, b) => a + b, 0);
			else if (agg.fn === 'avg') out[key] = values.reduce((a, b) => a + b, 0) / values.length;
			else if (agg.fn === 'min') out[key] = values.reduce((a, b) => Math.min(a, b));
			else out[key] = values.reduce((a, b) => Math.max(a, b));
		}
		return out;
	});

	if (sorters?.length) {
		result.sort((a, b) => {
			for (const sorter of sorters) {
				const cmp = compareValues(a[sorter.field], b[sorter.field]);
				if (cmp !== 0) return sorter.order === 'asc' ? cmp : -cmp;
			}
			return 0;
		});
	}

	return limit != null ? result.slice(0, limit) : result;
}
