import { ArtifactError } from '../../live/error.ts';
import type { KindShared } from '../shared.ts';
import { toSheetFile } from './file.ts';
import { openSheetFile } from './open.ts';
import { sheetSync } from './sync-rules.ts';

/** A sheet's copy: its own file, with its formulas, styles and kinds of cells. */
export const sheetShared: KindShared = {
	ending: '.sheet.json',
	write: ({ title, records }) =>
		JSON.stringify(
			toSheetFile(
				title,
				records.flatMap(({ id, json }) => sheetSync.read(json, id) ?? [])
			)
		),
	read: (text) => {
		const file = openSheetFile({ name: 'copy.sheet.json', text });
		if (!file) throw new ArtifactError('file_invalid', 'This is not a sheet.');
		return file;
	}
};
