import { ArtifactError } from '../../live/error.ts';
import type { KindShared } from '../shared.ts';
import { boardEditor, toBoardFile } from './format.ts';
import { openBoardFile } from './open.ts';
import { boardSync } from './sync-rules.ts';

/** A board's copy: its own file. */
export const boardShared: KindShared = {
	ending: '.board.json',
	write: ({ title, records, pictures }) => {
		const { read } = boardSync(boardEditor());
		return JSON.stringify(
			toBoardFile(
				title,
				records.flatMap(({ id, json }) => read(json, id) ?? []),
				pictures
			)
		);
	},
	read: (text) => {
		const file = openBoardFile({ name: 'copy.board.json', text });
		if (!file) throw new ArtifactError('file_invalid', 'This is not a board.');
		return file;
	}
};
