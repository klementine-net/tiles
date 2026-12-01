import { checkTable, type Cell, type Table } from './tables.ts';

/*
 * A table's own rows (./tables.ts) as a person types them, or pastes them from a spreadsheet,
 * for a dashboard's card or a slide: one row per line, the values separated by tabs (what a
 * spreadsheet copies), semicolons or commas.
 *
 * What reads as a number is one; with tabs or semicolons a decimal comma is read too („1,5“,
 * „1.234,56“), as a German spreadsheet writes it. A value in double quotes is text exactly as
 * it stands, whatever it holds: the separator, a line break, digits (`""` is a quote in it).
 * Only a whole value can be quoted: a quote with more text behind its partner („"Big" Co“) is
 * a character like any other, and so is one nobody closed. Digits with a zero in front („007“,
 * a postcode), numbers longer than a number holds and a code that merely looks like an
 * exponent („1E5“) stay text, so nothing typed is changed by being read.
 *
 * `toTyped` writes a table so that `parseTyped` reads the same table again.
 */

type Delimiter = '\t' | ';' | ',';
type Field = { value: string; quoted: boolean };

/** Where a quoted value that opens at `at` closes; -1 when nothing closes it. */
function closing(text: string, at: number): number {
	for (let i = at + 1; i < text.length; i++) {
		if (text[i] !== '"') continue;
		if (text[i + 1] === '"') i++;
		else return i;
	}
	return -1;
}

/**
 * The text as rows of fields, read with one separator; or with none, to find out which one it
 * is: then each of the three ends a field (so a quote after any of them opens a quoted value,
 * as it will once the separator is known), and `seen` says which stand outside quotes.
 */
function scan(text: string, delimiter?: Delimiter): { rows: Field[][]; seen: Set<string> } {
	const rows: Field[][] = [];
	const seen = new Set<string>();
	let row: Field[] = [];
	let value = '';
	let quoted = false;
	/** No quote further on closes: every one left is a character like any other. */
	let open = false;
	const endField = () => {
		row.push({ value, quoted });
		value = '';
		quoted = false;
	};
	const endRow = () => {
		endField();
		// A line with nothing on it is no row.
		if (row.length > 1 || row[0].quoted || row[0].value.trim() !== '') rows.push(row);
		row = [];
	};
	const separates = (char: string | undefined) =>
		delimiter === undefined ? char === '\t' || char === ';' || char === ',' : char === delimiter;
	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		if (separates(char)) {
			seen.add(char);
			endField();
		} else if (char === '\n' || char === '\r') {
			if (char === '\r' && text[i + 1] === '\n') i++;
			endRow();
		} else if (char === '"' && !quoted && !open && value.trim() === '') {
			const end = closing(text, i);
			if (end < 0) {
				open = true;
				value += char;
				continue;
			}
			// A quoted value is its whole field: only room may stand between its closing quote
			// and the separator or the line's end. With anything else behind it („"Big" Co“, or a
			// quote nobody closed that found the next value's), the quote is a character.
			let after = end + 1;
			while (text[after] === ' ' || (text[after] === '\t' && !separates('\t'))) after++;
			const next = text[after];
			if (next === undefined || next === '\n' || next === '\r' || separates(next)) {
				value = text.slice(i + 1, end).replaceAll('""', '"');
				quoted = true;
				i = after - 1;
			} else value += char;
		} else value += char;
	}
	endRow();
	return { rows, seen };
}

const PLAIN = /^-?(0|[1-9]\d*)(\.\d+)?$/;
/** How a number too large or too small for digits is written („1e+21“, „1.5e-7“). */
const EXPONENT = /^-?\d(\.\d+)?e[+-]\d+$/;
const DECIMAL_COMMA = /^-?(\d{1,3}(\.\d{3})+|0|[1-9]\d*),\d+$/;

/** The number a value stands for, when reading it as one changes nothing a person would miss. */
function numberOf(value: string, delimiter: Delimiter): number | undefined {
	let plain: string;
	if (PLAIN.test(value)) plain = value;
	else if (EXPONENT.test(value)) {
		// Only the form a number is written in here: „1E5“ or „2e3“ may be a code, and stays text.
		const written = Number(value);
		return Number.isFinite(written) && String(written) === value ? written : undefined;
	} else if (delimiter !== ',' && DECIMAL_COMMA.test(value)) {
		plain = value.replaceAll('.', '').replace(',', '.');
	} else return undefined;
	const number = Number(plain);
	if (!Number.isFinite(number)) return undefined;
	// More digits than a number holds (a card number, an id): kept as the text it is.
	const digits = plain.replace(/\D/g, '').length;
	return digits <= 15 || String(number) === plain ? number : undefined;
}

function cell(field: Field, delimiter: Delimiter): Cell {
	if (field.quoted) return field.value === '' ? null : field.value;
	const value = field.value.trim();
	if (value === '') return null;
	return numberOf(value, delimiter) ?? value;
}

/** What was typed as a table. Throws `table_invalid` (../tables.ts) past what a table holds. */
export function parseTyped(text: string): Table {
	const { seen } = scan(text);
	const delimiter: Delimiter = seen.has('\t') ? '\t' : seen.has(';') ? ';' : ',';
	const rows = scan(text, delimiter).rows.map((row) => row.map((field) => cell(field, delimiter)));
	return checkTable(rows, 'The rows');
}

/**
 * A table as typed text, to change it: commas between the values, or semicolons or tabs when a
 * value holds the one before. A text that would not read back as itself (it looks like a
 * number, holds a separator or a line break, starts or ends with room) stands in quotes.
 */
export function toTyped(table: Table): string {
	const columns = Math.max(0, ...table.map((row) => row.length));
	const has = (char: string) =>
		table.some((row) => row.some((value) => typeof value === 'string' && value.includes(char)));
	const delimiter: Delimiter = columns < 2 || !has(',') ? ',' : !has(';') ? ';' : '\t';
	// What a reader would take for the separator: this one, and any it looks for first.
	const trips = delimiter === ',' ? /[,;\t]/ : delimiter === ';' ? /[;\t]/ : /\t/;
	const write = (value: Cell): string => {
		if (value === null) return '';
		if (typeof value === 'number') return String(value);
		const plain =
			value !== '' &&
			value === value.trim() &&
			!/["\n\r]/.test(value) &&
			!trips.test(value) &&
			numberOf(value, delimiter) === undefined;
		return plain ? value : `"${value.replaceAll('"', '""')}"`;
	};
	return table
		.map((row) => {
			const fields = row.map(write);
			if (delimiter === '\t') return fields.join('\t');
			const line = fields.join(`${delimiter} `).trimEnd();
			// A row with nothing in it is still a row.
			return line === '' ? '""' : line;
		})
		.join('\n');
}
