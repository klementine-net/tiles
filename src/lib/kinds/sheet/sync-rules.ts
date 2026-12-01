import { checkRecord, type SheetRecord } from '@klementine/svelte-sheet/core';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a sheet: the server keeps every
 * record (cells and column widths), and a record that arrives must be a valid one, or it is
 * left out instead of breaking the grid.
 */
export const sheetSync = {
	carries: () => true,
	read: (json: string, id: string): SheetRecord | undefined => {
		try {
			const record = checkRecord(JSON.parse(json));
			return record.id === id ? record : undefined;
		} catch {
			return undefined;
		}
	}
};
