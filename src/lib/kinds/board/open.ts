import { ArtifactError } from '../../live/error.ts';
import type { FileText, KindFile } from '../contract.ts';
import { BOARD_FORMAT, parseBoardFile, SCHEMA_VERSION } from './format.ts';

/**
 * A file as a new board: a board's own file (it says so in `format`) or the engine's document
 * file (`version` and `records`, no `format`). Any other JSON is not a board's (null).
 */
export function openBoardFile({ text }: FileText): KindFile | null {
	let file: unknown;
	try {
		file = JSON.parse(text);
	} catch {
		throw new ArtifactError('file_invalid', 'The file is not valid JSON.');
	}
	const f = file as { format?: unknown; version?: unknown; records?: unknown } | null;
	if (!f || typeof f !== 'object') return null;
	const engines =
		f.format === undefined && Array.isArray(f.records) && typeof f.version === 'number';
	if (f.format !== BOARD_FORMAT && !engines) return null;
	const { title, shapes, assets, pictures } = parseBoardFile(file);
	return {
		title,
		schema: SCHEMA_VERSION,
		records: [...assets, ...shapes].map((r) => ({ id: r.id, json: JSON.stringify(r) })),
		pictures
	};
}
