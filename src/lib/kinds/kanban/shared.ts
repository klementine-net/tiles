import { ArtifactError } from '../../live/error.ts';
import type { KindShared } from '../shared.ts';
import { KANBAN_ENDING, toKanbanFile } from './file.ts';
import { openKanbanFile } from './open.ts';
import { readBoard } from './sync-rules.ts';

/** A kanban's copy: its own file, with its columns and cards as they stand. */
export const kanbanShared: KindShared = {
	ending: KANBAN_ENDING,
	write: ({ title, records }) => JSON.stringify(toKanbanFile(title, readBoard(records))),
	read: (text) => {
		const file = openKanbanFile({ name: `copy${KANBAN_ENDING}`, text });
		if (!file) throw new ArtifactError('file_invalid', 'This is not a kanban.');
		return file;
	}
};
