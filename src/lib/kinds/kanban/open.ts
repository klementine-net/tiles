import { BOARD_VERSION } from '@klementine/svelte-board/core';
import { ArtifactError } from '../../live/error.ts';
import type { FileText, KindFile } from '../contract.ts';
import { KANBAN_FORMAT, parseKanbanFile } from './file.ts';

/**
 * A file as a new kanban: a .json file that says it is one (`format`). Any other JSON is not a
 * kanban's (null), so the next kind that keeps .json files is asked.
 */
export function openKanbanFile({ text }: FileText): KindFile | null {
	let file: unknown;
	try {
		file = JSON.parse(text);
	} catch {
		throw new ArtifactError('file_invalid', 'The file is not valid JSON.');
	}
	if ((file as { format?: unknown } | null)?.format !== KANBAN_FORMAT) return null;
	const { title, records } = parseKanbanFile(file);
	return {
		title,
		schema: BOARD_VERSION,
		records: records.map((record) => ({ id: record.id, json: JSON.stringify(record) }))
	};
}
