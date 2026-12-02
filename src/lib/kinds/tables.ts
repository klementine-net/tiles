import {
	AGGREGATE_FNS,
	aggregateRows,
	bucketKey,
	momentOf,
	outputKey,
	TIME_GRANULARITIES,
	type Aggregate,
	type AggregateField,
	type AggregateSort,
	type Row,
	type TimeBucket,
	type TimeGranularity
} from './aggregate.ts';
import { ArtifactError } from '../live/error.ts';
import type { Kind } from './records.ts';

/*
 * A table: rows of plain values. It is the one projection a kind hands to others (contract.ts):
 * a dashboard's card or a slide shows a table it keeps itself, or one read out of another tile
 * (a range of a sheet in the same workspace), followed live. The kind that shows it never reads
 * the other's records; it asks this registry for the kind's reader.
 */

/** One value of a table: a number, text, or nothing. */
export type Cell = string | number | null;

/** Rows of values, every row as wide as the widest. Where it is charted, the first row names the columns. */
export type Table = Cell[][];

/**
 * Where a table comes from: `rows` kept with the card or slide itself, or a `sheet` (a tile's
 * id) in the same workspace, whole or one `range` of it ("A1:D20"), read as it is right now.
 */
export type TableSource = { rows: Table } | SheetSource;

/**
 * A sheet (a tile's id) in the same workspace, whole or one `range` of it ("A1:D20"), and
 * optionally summed up (`aggregate`, read over the whole range before it is cut to size).
 */
export type SheetSource = { sheet: string; range?: string; aggregate?: Aggregate };

export type { Aggregate };

export const TABLE_LIMITS = {
	/** Rows a table kept with a card or slide holds. A sheet's range is cut to the same. */
	rows: 500,
	columns: 30,
	/** One value as text, in characters. */
	cell: 500,
	/** The whole table as JSON text, in characters: it is kept in one record, with room to spare. */
	chars: 150_000
} as const;

function fail(where: string, what: string): never {
	throw new ArtifactError('table_invalid', `${where}: ${what}`);
}

/** More than a table holds: `table_too_large`, which is said differently from a table nobody can read. */
function tooLarge(where: string, what: string): never {
	throw new ArtifactError('table_too_large', `${where}: ${what}`);
}

/**
 * A table as someone sent it (an agent, a file), checked and made even: a list of rows, each a
 * list of numbers, text, true or false (kept as text) and null. Rows are padded to the widest,
 * and empty rows and columns at the end are dropped. Throws `table_invalid` for what is no
 * table and `table_too_large` past `TABLE_LIMITS`.
 */
export function checkTable(value: unknown, where: string): Table {
	if (!Array.isArray(value)) fail(where, 'a table is a list of rows.');
	if (value.length > TABLE_LIMITS.rows) {
		tooLarge(
			where,
			`a table holds at most ${TABLE_LIMITS.rows} rows; this one has ${value.length}. Keep more in a sheet and read a range of it.`
		);
	}
	const rows = value.map((row, r): Cell[] => {
		if (!Array.isArray(row)) fail(where, `row ${r + 1} is not a list of values.`);
		if (row.length > TABLE_LIMITS.columns) {
			tooLarge(
				where,
				`a table holds at most ${TABLE_LIMITS.columns} columns; row ${r + 1} has more.`
			);
		}
		return row.map((cell, c): Cell => {
			if (cell === null || cell === undefined || cell === '') return null;
			if (typeof cell === 'number') {
				if (!Number.isFinite(cell)) fail(where, `row ${r + 1}, column ${c + 1} is not a number.`);
				return cell;
			}
			if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
			if (typeof cell !== 'string') {
				fail(where, `row ${r + 1}, column ${c + 1} must be a number, text or null.`);
			}
			if (cell.length > TABLE_LIMITS.cell) {
				tooLarge(
					where,
					`a value holds at most ${TABLE_LIMITS.cell} characters; row ${r + 1}, column ${c + 1} has more.`
				);
			}
			return cell;
		});
	});
	const table = trimTable(rows);
	if (JSON.stringify(table).length > TABLE_LIMITS.chars) {
		tooLarge(
			where,
			`a table holds at most ${TABLE_LIMITS.chars} characters in all. Keep more in a sheet and read a range of it.`
		);
	}
	return table;
}

/** Every row as wide as the widest that holds something; nothing empty at the end. */
export function trimTable(rows: Cell[][]): Table {
	let height = rows.length;
	while (height > 0 && rows[height - 1].every((cell) => cell === null)) height--;
	let width = 0;
	for (const row of rows.slice(0, height)) {
		for (let c = row.length - 1; c >= width; c--) {
			if (row[c] !== null) {
				width = c + 1;
				break;
			}
		}
	}
	return rows.slice(0, height).map((row) => {
		const even = row.slice(0, width);
		while (even.length < width) even.push(null);
		return even;
	});
}

/** A source as someone sent it: `rows`, or a `sheet` id with an optional `range`. */
export function checkSource(value: unknown, where: string): TableSource {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		fail(where, 'pass `rows` (a table) or `sheet` (a sheet’s id, with an optional `range`).');
	}
	const source = value as { rows?: unknown; sheet?: unknown };
	if (source.sheet !== undefined) {
		if (source.rows !== undefined) fail(where, 'pass `rows` or `sheet`, not both.');
		return checkSheetSource(value, where);
	}
	return { rows: checkTable(source.rows, where) };
}

/** A sheet source as someone sent it: a sheet's id with an optional `range`. */
export function checkSheetSource(value: unknown, where: string): SheetSource {
	const source = value as { sheet?: unknown; range?: unknown; aggregate?: unknown };
	if (typeof source.sheet !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(source.sheet)) {
		fail(where, '`sheet` must be a sheet’s id.');
	}
	const aggregate =
		source.aggregate === undefined || source.aggregate === null
			? undefined
			: checkAggregate(source.aggregate, where);
	const sheet = { sheet: source.sheet, ...(aggregate ? { aggregate } : {}) };
	if (source.range === undefined || source.range === null || source.range === '') return sheet;
	if (
		typeof source.range !== 'string' ||
		!/^[A-Za-z]{1,3}[0-9]{1,5}(:[A-Za-z]{1,3}[0-9]{1,5})?$/.test(source.range)
	) {
		fail(where, '`range` looks like "A1:D20".');
	}
	return { ...sheet, range: source.range.toUpperCase() };
}

export const AGGREGATE_LIMITS = {
	aggregations: 6,
	groupBy: 3,
	sorters: 3,
	/** A column's or an output's name, in characters. */
	name: 200
} as const;

function badAggregate(where: string, what: string): never {
	throw new ArtifactError('aggregate_invalid', `${where}: \`aggregate\` ${what}`);
}

const nameOf = (value: unknown, where: string, what: string): string => {
	if (typeof value !== 'string' || !value.trim() || value.length > AGGREGATE_LIMITS.name) {
		badAggregate(where, `${what} is a column's name (its text in the first row).`);
	}
	return value as string;
};

/**
 * How a sheet's rows are summed up, as someone sent it (aggregate.ts): `aggregations`
 * (1 to 6 of count, sum, avg, min, max, each but count with the `field` it works on, and an
 * optional `as`), `groupBy` (up to 3 columns), `timeBucket` (a column of dates and hour, day,
 * week, month, quarter or year), `sorters` (up to 3 output keys, asc or desc) and `limit` (1 to
 * 500). Fields are the range's column names, its first row. Throws `aggregate_invalid`.
 */
export function checkAggregate(value: unknown, where: string): Aggregate {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		badAggregate(where, 'is an object with `aggregations`.');
	}
	const a = value as Record<string, unknown>;
	const list = (v: unknown, max: number, what: string): unknown[] => {
		if (v === undefined || v === null) return [];
		if (!Array.isArray(v) || v.length > max) {
			badAggregate(where, `\`${what}\` is a list of at most ${max}.`);
		}
		return v as unknown[];
	};
	const aggregations = list(a.aggregations, AGGREGATE_LIMITS.aggregations, 'aggregations').map(
		(item): AggregateField => {
			const agg = (item ?? {}) as Record<string, unknown>;
			if (!AGGREGATE_FNS.includes(agg.fn as AggregateField['fn'])) {
				badAggregate(where, `\`fn\` is one of ${AGGREGATE_FNS.join(', ')}.`);
			}
			const fn = agg.fn as AggregateField['fn'];
			const field = agg.field === undefined ? undefined : nameOf(agg.field, where, '`field`');
			if (fn !== 'count' && field === undefined) {
				badAggregate(where, `\`${fn}\` needs a \`field\`.`);
			}
			const as = agg.as === undefined ? undefined : nameOf(agg.as, where, '`as`');
			return { fn, ...(field !== undefined ? { field } : {}), ...(as !== undefined ? { as } : {}) };
		}
	);
	if (aggregations.length === 0) badAggregate(where, 'needs at least one of `aggregations`.');
	const groupBy = list(a.groupBy, AGGREGATE_LIMITS.groupBy, 'groupBy').map((g) =>
		nameOf(g, where, 'each of `groupBy`')
	);
	let timeBucket: TimeBucket | undefined;
	if (a.timeBucket !== undefined && a.timeBucket !== null) {
		const t = a.timeBucket as Record<string, unknown>;
		if (!TIME_GRANULARITIES.includes(t.granularity as TimeGranularity)) {
			badAggregate(where, `\`timeBucket.granularity\` is one of ${TIME_GRANULARITIES.join(', ')}.`);
		}
		timeBucket = {
			field: nameOf(t.field, where, '`timeBucket.field`'),
			granularity: t.granularity as TimeGranularity,
			...(t.as !== undefined ? { as: nameOf(t.as, where, '`timeBucket.as`') } : {})
		};
	}
	const sorters = list(a.sorters, AGGREGATE_LIMITS.sorters, 'sorters').map(
		(item): AggregateSort => {
			const sorter = (item ?? {}) as Record<string, unknown>;
			if (sorter.order !== 'asc' && sorter.order !== 'desc') {
				badAggregate(where, 'each of `sorters` has `order` "asc" or "desc".');
			}
			return { field: nameOf(sorter.field, where, 'a sorter’s `field`'), order: sorter.order };
		}
	);
	let limit: number | undefined;
	if (a.limit !== undefined && a.limit !== null) {
		const n = a.limit as number;
		if (!Number.isInteger(n) || n < 1 || n > TABLE_LIMITS.rows) {
			badAggregate(where, `\`limit\` is a whole number from 1 to ${TABLE_LIMITS.rows}.`);
		}
		limit = n;
	}
	return {
		aggregations,
		...(groupBy.length > 0 ? { groupBy } : {}),
		...(timeBucket ? { timeBucket } : {}),
		...(sorters.length > 0 ? { sorters } : {}),
		...(limit !== undefined ? { limit } : {})
	};
}

const asCell = (value: unknown): Cell =>
	value === null || value === undefined
		? null
		: typeof value === 'number' || typeof value === 'string'
			? value
			: String(value);

/**
 * A table summed up (aggregate.ts). Its first row names the columns the aggregate
 * works on; a column it names that is not there is `aggregate_column_missing`. An output
 * without `as` is named after its column (or after the aggregation, when two work on the same
 * column, or „count“); a time bucket without one after its column. Rows whose date says no day
 * are left out of a time bucket, and the spans come in time order unless `sorters` say
 * otherwise. One group column with a time bucket and one aggregation is laid out for a chart:
 * a row per span of time and a column per group. Otherwise the table has a column per group
 * key, then the time bucket, then one per aggregation.
 */
export function aggregateTable(table: Table, aggregate: Aggregate): Table {
	const [first = [], ...body] = table;
	const columns = first.map((cell) => (cell === null ? '' : String(cell)));
	const named = [
		...aggregate.aggregations.flatMap((agg) => (agg.field ? [agg.field] : [])),
		...(aggregate.groupBy ?? []),
		...(aggregate.timeBucket ? [aggregate.timeBucket.field] : [])
	];
	const missing = named.find((name) => !columns.includes(name));
	if (missing !== undefined) {
		throw new ArtifactError(
			'aggregate_column_missing',
			`No column „${missing}“ in the first row (${columns.filter(Boolean).join(', ') || 'it is empty'}).`
		);
	}
	const fields = aggregate.aggregations.map((agg) => agg.field);
	const aggregations = aggregate.aggregations.map((agg) => ({
		...agg,
		as:
			agg.as ??
			(agg.field && fields.filter((f) => f === agg.field).length === 1 ? agg.field : outputKey(agg))
	}));
	const timeBucket = aggregate.timeBucket && {
		...aggregate.timeBucket,
		as: aggregate.timeBucket.as ?? aggregate.timeBucket.field
	};
	const timeKey = timeBucket ? bucketKey(timeBucket) : undefined;
	let rows: Row[] = body.map((row) =>
		Object.fromEntries(columns.map((column, i) => [column, row[i] ?? null]))
	);
	if (timeBucket) rows = rows.filter((row) => momentOf(row[timeBucket.field]) !== null);
	const sorters =
		aggregate.sorters ?? (timeKey ? [{ field: timeKey, order: 'asc' as const }] : undefined);
	const groupBy = aggregate.groupBy ?? [];
	const out = aggregateRows(rows, { ...aggregate, aggregations, timeBucket, sorters });

	if (timeKey && groupBy.length === 1 && aggregations.length === 1) {
		// A row per span of time, a column per group: what a chart of several lines reads.
		const value = aggregations[0].as;
		const key = (span: unknown, group: unknown) => JSON.stringify([span, group ?? '']);
		const groups = [...new Set(out.map((row) => String(row[groupBy[0]] ?? '')))];
		const spans = [...new Set(out.map((row) => row[timeKey]))];
		const at = new Map(out.map((row) => [key(row[timeKey], row[groupBy[0]]), row[value]]));
		return trimTable([
			[timeKey, ...groups],
			...spans.map((span) => [asCell(span), ...groups.map((g) => asCell(at.get(key(span, g))))])
		]);
	}
	const keys = [...groupBy, ...(timeKey ? [timeKey] : []), ...aggregations.map((agg) => agg.as)];
	return trimTable([keys, ...out.map((row) => keys.map((k) => asCell(row[k])))]);
}

/** True for a source that reads another tile. */
export const isLinked = (source: unknown): source is SheetSource =>
	typeof source === 'object' && source !== null && 'sheet' in source;

/**
 * A table read out of another tile, and how many of its rows were left out (`cut`) to stay
 * within what a table holds.
 */
export type TableRead = { rows: Table; cut: number };

/** A tile's records read out as a table: whole, or one `range` of it. */
export type KindTable = (
	records: { id: string; json: string }[],
	range?: string,
	aggregate?: Aggregate
) => TableRead;

/**
 * Rows read out of a tile, cut to what a table holds (`TABLE_LIMITS`, so whatever a screen
 * shows can also be kept in a file). The first row and the last ones stay: the first names
 * the columns, and the newest row is what a number or a line is about. `cut` counts the rows
 * between them that were left out. A value longer than a table's is cut too, and ends in „…“.
 */
export function cutRows(rows: Cell[][]): TableRead {
	// A value longer than a table's holds ends in „…“, so nobody takes the cut text for all of it.
	const clip = (cell: Cell): Cell =>
		typeof cell === 'string' && cell.length > TABLE_LIMITS.cell
			? `${cell.slice(0, TABLE_LIMITS.cell - 1)}…`
			: cell;
	const even = trimTable(rows.map((row) => row.slice(0, TABLE_LIMITS.columns).map(clip)));
	if (even.length === 0) return { rows: even, cut: 0 };
	const size = (row: Cell[]) => JSON.stringify(row).length + 1;
	let room = TABLE_LIMITS.chars - 2 - size(even[0]);
	let from = even.length;
	while (from > 1 && even.length - from < TABLE_LIMITS.rows - 1 && room >= size(even[from - 1])) {
		from--;
		room -= size(even[from]);
	}
	const cut = from - 1;
	return cut === 0 ? { rows: even, cut } : { rows: [even[0], ...even.slice(from)], cut };
}

/**
 * The kinds others can read a table out of, each with its reader, loaded only when asked. A
 * kind that is not here has no table (a card that points at one says so).
 */
export const KIND_TABLES: Partial<Record<Kind, () => Promise<KindTable>>> = {
	sheet: async () => (await import('./sheet/table.ts')).sheetTable
};
