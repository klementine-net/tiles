import { LIMITS } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';
import type { FileText, KindFile } from '../contract.ts';
import {
	decimalCommas,
	delimiterOf,
	MAX_COLS,
	MAX_ROWS,
	parseDelimited,
	recordsFromRows,
	SHEET_VERSION,
	type SheetRecord
} from '@klementine/svelte-sheet/core';
import { asArtifactErrors } from './errors.ts';
import { parseSheetFile, SHEET_FORMAT } from './file.ts';

/**
 * A file as a new sheet. A .json file is a sheet's own file when it says so (`format`); any
 * other JSON is not a sheet's (null). Delimited text is written from A1 as if typed: numbers,
 * TRUE and FALSE and formulas are read as such. The separator is the file's own (a comma, a
 * semicolon or a tab), and a semicolon file's decimal commas are read as numbers.
 */
export const openSheetFile = (file: FileText): KindFile | null =>
	asArtifactErrors(() => read(file));

function read({ name, text }: FileText): KindFile | null {
	let title: string | undefined;
	let records: SheetRecord[];
	if (name.toLowerCase().endsWith('.json')) {
		let file: unknown;
		try {
			file = JSON.parse(text);
		} catch {
			throw new ArtifactError('file_invalid', 'The file is not valid JSON.');
		}
		if ((file as { format?: unknown } | null)?.format !== SHEET_FORMAT) return null;
		({ title, records } = parseSheetFile(file));
	} else {
		const delimiter = name.toLowerCase().endsWith('.tsv') ? '\t' : delimiterOf(text);
		// A byte order mark is not part of the first field.
		const rows = parseDelimited(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, delimiter);
		if (rows.length > MAX_ROWS || rows.some((row) => row.length > MAX_COLS)) {
			throw new ArtifactError(
				'artifact_too_large',
				`A sheet holds ${MAX_ROWS} rows and ${MAX_COLS} columns; this file has more.`
			);
		}
		if (rows.some((row) => row.some((field) => field.length > LIMITS.cellText))) {
			throw new ArtifactError(
				'artifact_too_large',
				`A cell holds at most ${LIMITS.cellText} characters; one field has more.`
			);
		}
		records = recordsFromRows(delimiter === ';' ? decimalCommas(rows) : rows);
	}
	return {
		title,
		schema: SHEET_VERSION,
		records: records.map((record) => ({ id: record.id, json: JSON.stringify(record) }))
	};
}
