import {
	parseSheetFile as parseFile,
	toCsv,
	toSheetFile as toFile,
	type SheetFile,
	type SheetRecord
} from '@klementine/svelte-sheet/core';

/*
 * A sheet as a file of this app. The file's shape and everything that reads and writes it is
 * the engine's (`@klementine/svelte-sheet`); this app's part is the name the file gives as its
 * `format`. It is the name every sheet downloaded so far carries, so it stays.
 */

/** What a sheet file of this app says it is. */
export const SHEET_FORMAT = 'tiles-sheet';

/** The sheet as a file: its cells row by row, so the same sheet always gives the same file. */
export function toSheetFile(title: string, records: readonly SheetRecord[]): SheetFile {
	return toFile(title, records, SHEET_FORMAT);
}

/** Reads a sheet file (the object, or its JSON text). Throws `file_invalid` or `cell_invalid`. */
export function parseSheetFile(input: unknown): { title?: string; records: SheetRecord[] } {
	return parseFile(input, [SHEET_FORMAT]);
}

/** The byte order mark: at the start of a CSV file it tells Excel the file is UTF-8. */
const BOM = String.fromCharCode(0xfeff);

/** A sheet's values as a CSV file, for any other program. */
export const csvFile = (sheet: Parameters<typeof toCsv>[0]): string => BOM + toCsv(sheet);
