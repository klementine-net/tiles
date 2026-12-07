import { checkRecord, type BoardRecord } from '@klementine/svelte-board/core';

/** How long a record's id may be: what the data layer keeps a record under. */
export const MAX_ID = 120;

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a kanban: the server keeps
 * every record (columns and cards), and a record that arrives must be a valid one, or it is
 * left out instead of breaking the board. The engine's check holds the text limits too: a
 * column's name and a card's title are there and no longer than the board holds.
 *
 * Whether a card's column exists is not asked here: the sync reads records one by one, and a
 * card may arrive before its column does. That rule is `standing`, asked of a whole board.
 */
export const kanbanSync = {
	carries: () => true,
	read: (json: string, id: string): BoardRecord | undefined => {
		try {
			const record = checkRecord(JSON.parse(json));
			// The data layer files a record under an id of at most 120 characters.
			return record.id === id && id.length <= MAX_ID ? record : undefined;
		} catch {
			return undefined;
		}
	}
};

/**
 * The records of a board that stand: its columns, and the cards whose column is among them. A
 * card's column must exist. Two people can still leave a card without one (one removes a column
 * in the moment the other puts a card into it; last write wins per record): such a card is
 * shown nowhere, and whoever reads a board as a whole (an agent, a file, a copy) reads it
 * through this, so the card is in none of them.
 */
export function standing(records: readonly BoardRecord[]): BoardRecord[] {
	const columns = new Set(records.flatMap((record) => (record.type === 'column' ? record.id : [])));
	return records.filter((record) => record.type === 'column' || columns.has(record.column));
}

/** A kanban's stored records, read and checked: what stands of them. */
export function readBoard(stored: readonly { id: string; json: string }[]): BoardRecord[] {
	return standing(stored.flatMap(({ id, json }) => kanbanSync.read(json, id) ?? []));
}
