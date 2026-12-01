import { ArtifactError } from '../../live/error.ts';
import { cutRows, type Cell, type TableRead } from '../tables.ts';
import { parseRange, readSheet, Sheet, type SheetRecord } from '@klementine/svelte-sheet/core';
import { asArtifactErrors } from './errors.ts';
import { sheetSync } from './sync-rules.ts';

/**
 * A sheet read out as a table (../tables.ts): what its cells show, formulas worked out and
 * errors as their text, for the used part or one `range`. More than a table holds is left out
 * between the first row and the last ones (`cutRows`), and the answer says how many rows.
 */
export const sheetTable = (records: { id: string; json: string }[], range?: string): TableRead =>
	asArtifactErrors(() => read(records, range));

function read(records: { id: string; json: string }[], range?: string): TableRead {
	const area = range === undefined ? undefined : parseRange(range);
	if (range !== undefined && !area) {
		throw new ArtifactError('range_invalid', `"${range}" is not a range on the sheet.`);
	}
	const sheet = new Sheet(
		records.flatMap((stored): SheetRecord[] => {
			const record = sheetSync.read(stored.json, stored.id);
			return record ? [record] : [];
		})
	);
	const { values } = readSheet(sheet, area);
	return cutRows(
		values.map((row) =>
			row.map((value): Cell => (typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : value))
		)
	);
}
