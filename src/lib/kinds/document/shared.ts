import type { KindShared } from '../shared.ts';
import { openDocumentFile } from './open.ts';
import { placedBlocks } from './records.ts';
import { documentFile } from './serialize.ts';
import { documentSync } from './sync-rules.ts';

/** A document's copy: its Markdown file. Notes in the margin are no part of it. */
export const documentShared: KindShared = {
	ending: '.md',
	write: ({ title, records, pictures }) =>
		documentFile(
			title,
			placedBlocks(records.flatMap(({ id, json }) => documentSync.read(json, id) ?? [])),
			pictures
		),
	read: (text) => openDocumentFile({ name: 'copy.md', text })
};
