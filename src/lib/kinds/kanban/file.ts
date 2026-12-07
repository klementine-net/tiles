import {
	Board,
	BOARD_VERSION,
	parseBoardFile,
	type BoardRecord,
	type DocumentFile
} from '@klementine/svelte-board/core';
import { ArtifactError } from '../../live/error.ts';
import { asArtifactErrors } from './errors.ts';
import { MAX_ID, standing } from './sync-rules.ts';

/*
 * A kanban as a file of this app: the engine's own file (`version` and `records`,
 * `@klementine/svelte-board`) with this app's name for it and the tile's title in front. The
 * name is what says whose a .json file is: the engine's bare file has none, and a file without
 * one is not read as a kanban here.
 */

/** What a kanban file of this app says it is. */
export const KANBAN_FORMAT = 'tiles-kanban';
/** How a kanban file's name ends. */
export const KANBAN_ENDING = '.kanban.json';

export type KanbanFile = DocumentFile & { format: typeof KANBAN_FORMAT; title: string };

/**
 * The kanban as a file: its columns first to last, then each column's cards top to bottom, so
 * the same board always gives the same file. Only what stands is in it (`standing`).
 */
export function toKanbanFile(title: string, records: readonly BoardRecord[]): KanbanFile {
	const board = new Board(standing(records));
	const columns = board.columns();
	return {
		format: KANBAN_FORMAT,
		title,
		version: BOARD_VERSION,
		records: [...columns, ...columns.flatMap((column) => board.cards(column.id))]
	};
}

/** Reads a kanban file (the object, or its JSON text). Throws `file_invalid`. */
export function parseKanbanFile(input: unknown): { title?: string; records: BoardRecord[] } {
	let file = input;
	if (typeof input === 'string') {
		try {
			file = JSON.parse(input);
		} catch {
			throw new ArtifactError('file_invalid', 'The kanban file is not valid JSON.');
		}
	}
	const named = file as { format?: unknown; title?: unknown } | null;
	if (typeof named !== 'object' || named === null || named.format !== KANBAN_FORMAT) {
		throw new ArtifactError(
			'file_invalid',
			`A kanban file is { "format": "${KANBAN_FORMAT}", "title", "version", "records" }.`
		);
	}
	const records = asArtifactErrors(() => parseBoardFile(file));
	const long = records.find((record) => record.id.length > MAX_ID);
	if (long) {
		throw new ArtifactError(
			'file_invalid',
			`An id holds at most ${MAX_ID} characters; ${long.id.slice(0, 40)}… is longer.`
		);
	}
	return { title: typeof named.title === 'string' ? named.title : undefined, records };
}
