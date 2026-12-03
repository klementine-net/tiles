import { ArtifactError } from '../live/error.ts';
import { cutRows, type Cell, type TableRead } from '../kinds/tables.ts';
import { textOf, type McpAnswer } from './mcp.ts';

/*
 * A tool's answer read as a table. Database MCP servers answer in their own shapes, so the
 * reader looks for rows where they tend to be: the data the tool gave (`structuredContent`),
 * else JSON in its text. Rows are a list of objects (one key per column), a list of lists (the
 * first names the columns), or an object holding one of those (under `rows`, `data`,
 * `results`, `result`, `records` or `items`, with the columns' names under `columns` or
 * `fields` when the rows are lists). Some servers give a part of their answer per row, each an
 * object: one part is one row, and no part at all is a query that found nothing. One value is
 * one cell. What holds no rows anywhere is `query_result_unreadable`.
 *
 * Values: numbers stay numbers, and so does text that is a plain decimal number (databases
 * send large and exact numbers as text), unless it starts with a zero (a code like „007“) or
 * has more whole digits than a number holds exactly; a whole number in JSON text that a number
 * does not hold exactly (a long id) stays as it is written, as text. A column that holds only
 * midnights holds days: databases send a date as one („2026-01-15T00:00:00Z“), and it is read as
 * the day („2026-01-15“). True and false become TRUE and FALSE, nested values their JSON. The
 * table is cut as every table is (`cutRows`).
 */

const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d{1,3})?$/;

/** One value from a server as a cell. */
export function cellOf(value: unknown): Cell {
	if (value === null || value === undefined) return null;
	if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
	if (typeof value === 'bigint') return toNumber(String(value));
	if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
	if (typeof value === 'string') return toNumber(value);
	return JSON.stringify(value);
}

function toNumber(text: string): Cell {
	if (text === '') return null;
	if (!NUMBER.test(text)) return text;
	// The whole digits only: an average comes with sixteen places behind the point, and what is
	// rounded there is nothing anyone reads.
	const whole = text.replace(/^-/, '').replace(/[.eE].*$/, '');
	if (whole.length > 15) return text;
	const value = Number(text);
	return Number.isFinite(value) ? value : text;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const scalar = (value: unknown) => value === null || typeof value !== 'object';

/** Column names from `columns` or `fields`: names, or objects with a `name`. */
function namesOf(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const names = value.map((column) =>
		typeof column === 'string' ? column : isRecord(column) ? column.name : undefined
	);
	return names.every((name) => typeof name === 'string') ? (names as string[]) : undefined;
}

/** A list of objects as rows under their keys, in the order the keys first appear. */
function fromObjects(rows: Record<string, unknown>[], names?: string[]): Cell[][] {
	const header = [...(names ?? [])];
	for (const row of rows)
		for (const key of Object.keys(row)) if (!header.includes(key)) header.push(key);
	return [header, ...rows.map((row) => header.map((key) => cellOf(row[key])))];
}

const KEYS = ['rows', 'data', 'results', 'result', 'records', 'items'];

/** The rows in a value, or undefined when it holds none. */
function rowsOf(value: unknown, depth = 0): Cell[][] | undefined {
	if (depth > 4) return undefined;
	if (Array.isArray(value)) {
		if (value.length === 0) return [];
		if (value.every(isRecord)) return fromObjects(value);
		if (value.every(Array.isArray)) return value.map((row) => (row as unknown[]).map(cellOf));
		if (value.every(scalar)) return [['value'], ...value.map((v) => [cellOf(v)])];
		return undefined;
	}
	if (isRecord(value)) {
		const names = namesOf(value.columns) ?? namesOf(value.fields);
		for (const key of KEYS) {
			if (!(key in value)) continue;
			const inner = value[key];
			if (names && Array.isArray(inner) && inner.every(Array.isArray)) {
				return [names, ...inner.map((row) => (row as unknown[]).map(cellOf))];
			}
			if (names && Array.isArray(inner) && inner.every(isRecord)) return fromObjects(inner, names);
			const rows = rowsOf(inner, depth + 1);
			if (rows) return rows;
		}
		if (names) return [names];
		// One row: an object of values (a count, a sum).
		if (Object.keys(value).length > 0 && Object.values(value).every(scalar)) {
			return fromObjects([value]);
		}
		return undefined;
	}
	if (depth === 0 && scalar(value)) return [['value'], [cellOf(value)]];
	return undefined;
}

/**
 * JSON read with its whole numbers as they are written: one too large for a number to hold
 * exactly (a long id) is given as its text, not as another number close to it. Where the
 * runtime does not say how a number was written, it is read as JSON always was.
 */
const parse = (text: string): unknown =>
	JSON.parse(text, ((_key: string, value: unknown, context?: { source?: string }) =>
		typeof value === 'number' &&
		!Number.isSafeInteger(value) &&
		context?.source !== undefined &&
		/^-?\d+$/.test(context.source)
			? context.source
			: value) as (key: string, value: unknown) => unknown);

/** JSON in a text: the whole text, else the widest part that is a list or an object. */
function jsonIn(text: string): unknown {
	try {
		return parse(text);
	} catch {
		// Servers wrap rows in words of their own (a note that the data is not instructions).
	}
	for (const [open, close] of [
		['[', ']'],
		['{', '}']
	]) {
		const from = text.indexOf(open);
		const to = text.lastIndexOf(close);
		if (from === -1 || to <= from) continue;
		try {
			return parse(text.slice(from, to + 1));
		} catch {
			// Not JSON after all; the next shape is tried.
		}
	}
	return undefined;
}

const MIDNIGHT = /^(\d{4}-\d{2}-\d{2})[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?$/;

/** The rows with every column that holds nothing but midnights as days; the first names them. */
function withDays(rows: Cell[][]): Cell[][] {
	const [header, ...body] = rows;
	if (!header || body.length === 0) return rows;
	const days = header.map((_, c) => {
		const cells = body.map((row) => row[c] ?? null).filter((cell) => cell !== null);
		return cells.length > 0 && cells.every((v) => typeof v === 'string' && MIDNIGHT.test(v));
	});
	if (!days.includes(true)) return rows;
	return [
		header,
		...body.map((row) =>
			row.map((cell, c) =>
				days[c] && typeof cell === 'string' ? cell.replace(MIDNIGHT, '$1') : cell
			)
		)
	];
}

/** A tool's answer as a table, cut to what a table holds. Throws `query_result_unreadable`. */
export function readAnswer(answer: McpAnswer): TableRead {
	const given = answer.structuredContent;
	let rows = given === undefined ? undefined : rowsOf(given);
	// A server that gives a part per row gives none for a query that found nothing.
	if (given === undefined && answer.content?.length === 0) rows = [];
	if (!rows) {
		const texts = (answer.content ?? [])
			.filter((part) => part?.type === 'text' && typeof part.text === 'string')
			.map((part) => part.text as string);
		// A row per part, as some servers answer.
		const parts = texts.map((text) => jsonIn(text));
		if (parts.length > 1 && parts.every(isRecord)) rows = fromObjects(parts);
		else {
			const json = jsonIn(textOf(answer));
			if (json !== undefined) rows = rowsOf(json);
			// One row with a nested value (a JSON column, a list) is a row as any other.
			if (!rows && isRecord(json) && Object.keys(json).length > 0) rows = fromObjects([json]);
		}
	}
	if (!rows) {
		throw new ArtifactError(
			'query_result_unreadable',
			'The answer holds no rows Tiles can read: neither a list of rows nor JSON that holds one.'
		);
	}
	return cutRows(withDays(rows));
}
