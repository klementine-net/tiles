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
export type TableSource = { rows: Table } | { sheet: string; range?: string };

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
	const source = value as { rows?: unknown; sheet?: unknown; range?: unknown };
	if (source.sheet !== undefined) {
		if (source.rows !== undefined) fail(where, 'pass `rows` or `sheet`, not both.');
		if (typeof source.sheet !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(source.sheet)) {
			fail(where, '`sheet` must be a sheet’s id.');
		}
		if (source.range === undefined || source.range === null || source.range === '') {
			return { sheet: source.sheet };
		}
		if (
			typeof source.range !== 'string' ||
			!/^[A-Za-z]{1,3}[0-9]{1,5}(:[A-Za-z]{1,3}[0-9]{1,5})?$/.test(source.range)
		) {
			fail(where, '`range` looks like "A1:D20".');
		}
		return { sheet: source.sheet, range: source.range.toUpperCase() };
	}
	return { rows: checkTable(source.rows, where) };
}

/** True for a source that reads another tile. */
export const isLinked = (source: TableSource): source is { sheet: string; range?: string } =>
	'sheet' in source;

/**
 * A table read out of another tile, and how many of its rows were left out (`cut`) to stay
 * within what a table holds.
 */
export type TableRead = { rows: Table; cut: number };

/** A tile's records read out as a table: whole, or one `range` of it. */
export type KindTable = (records: { id: string; json: string }[], range?: string) => TableRead;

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
