import type { Series } from '../../charts/scale.ts';
import type { Cell, Table } from '../tables.ts';

/*
 * How a card reads its table. One rule for every card, so a table that works as a chart works
 * as a number and as a table too: the first row names the columns, the first column names the
 * rows (dates, categories), and every other column that holds only numbers is a series.
 */

export type { Series };

/** A table read for a chart: the rows' names and the number columns. */
export type Reading = { labels: string[]; series: Series[] };

const text = (cell: Cell): string => (cell === null ? '' : String(cell));

const isNumbers = (cells: Cell[]) =>
	cells.some((cell) => typeof cell === 'number') &&
	cells.every((cell) => cell === null || typeof cell === 'number');

/** The first row (the columns' names) and the rest. */
export function splitTable(table: Table): { header: string[]; body: Cell[][] } {
	const [first = [], ...body] = table;
	return { header: first.map(text), body };
}

/**
 * The table as labels and series. With one column of numbers and nothing else, the rows are
 * numbered. A table whose first column holds numbers too (two series, no labels) keeps the
 * first column as the labels, as it stands in the table.
 */
export function readTable(table: Table): Reading {
	const { header, body } = splitTable(table);
	if (body.length === 0) return { labels: [], series: [] };
	const width = Math.max(header.length, ...body.map((row) => row.length));
	const column = (c: number) => body.map((row) => row[c] ?? null);
	const name = (c: number) => header[c] || `${c + 1}`;
	if (width === 1) {
		const only = column(0);
		return isNumbers(only)
			? {
					labels: body.map((_, r) => String(r + 1)),
					series: [{ name: name(0), values: only as (number | null)[] }]
				}
			: { labels: only.map(text), series: [] };
	}
	const series: Series[] = [];
	for (let c = 1; c < width; c++) {
		const cells = column(c);
		if (isNumbers(cells)) series.push({ name: name(c), values: cells as (number | null)[] });
	}
	return { labels: column(0).map(text), series };
}

/** The number a stat card shows: the latest value of the first series, and the one before. */
export type Stat = {
	/** What the number counts (its column's name). */
	name: string;
	value: number;
	/** The row the value stands in (a month, a day). */
	label: string;
	/** The value before it, with its row, when there is one. */
	previous?: { value: number; label: string };
	/** The whole series, for the small line beside the number. */
	trend: (number | null)[];
};

/**
 * Undefined when the table holds no number. A table of one column has no names for its rows
 * (they are only counted), so its value and the one before carry no label.
 */
export function readStat(table: Table): Stat | undefined {
	const read = readTable(table);
	const { series } = read;
	const labels = Math.max(0, ...table.map((row) => row.length)) > 1 ? read.labels : [];
	const first = series[0];
	if (!first) return undefined;
	const filled = first.values.flatMap((value, row) => (value === null ? [] : [{ value, row }]));
	const last = filled.at(-1);
	if (!last) return undefined;
	const before = filled.at(-2);
	return {
		name: first.name,
		value: last.value,
		label: labels[last.row] ?? '',
		previous: before ? { value: before.value, label: labels[before.row] ?? '' } : undefined,
		trend: first.values
	};
}

/**
 * At most `max` series: the first `max - 1` as they are and the rest added up as one, named
 * `other` (the theme's chart palette has four colours and is never cycled). Row by row, null
 * only where every folded series has none.
 */
export function foldSeries(series: Series[], max: number, other: string): Series[] {
	if (series.length <= max) return series;
	const kept = series.slice(0, max - 1);
	const rest = series.slice(max - 1);
	const rows = Math.max(...rest.map((s) => s.values.length));
	const values = Array.from({ length: rows }, (_, row) => {
		const cells = rest.map((s) => s.values[row] ?? null).filter((v): v is number => v !== null);
		return cells.length === 0 ? null : cells.reduce((sum, v) => sum + v, 0);
	});
	return [...kept, { name: other, values }];
}

/** The change from one value to the next as a share of the first; undefined from zero. */
export function changeOf(from: number, to: number): number | undefined {
	return from === 0 ? undefined : (to - from) / Math.abs(from);
}
