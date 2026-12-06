import type { AssetRecord, DrawRecord, Editor, ShapeRecord } from '@klementine/svelte-draw/core';
import { readRef } from '../../pictures/ref.ts';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a board: the server keeps its
 * shapes and what its images show (not the page the engine makes for itself), a shape that
 * arrives must be of a kind this board can draw, and what is not ready waits: a pen stroke until
 * the pen lifts, an image's file until it is kept (view.svelte).
 */
export function boardSync(editor: Editor) {
	return {
		carries: (record: DrawRecord) => record.type === 'shape' || record.type === 'asset',
		read: (json: string, id: string): DrawRecord | undefined => {
			let record: ShapeRecord | AssetRecord;
			try {
				record = JSON.parse(json) as ShapeRecord | AssetRecord;
			} catch {
				return undefined;
			}
			if (record?.id !== id) return undefined;
			if (record.type === 'asset') return readRef(record.src) ? record : undefined;
			return record.type === 'shape' && editor.hasUtil(record.kind) ? record : undefined;
		},
		waits: (record: DrawRecord) =>
			(record.type === 'shape' && record.kind === 'draw' && record.props.done === false) ||
			(record.type === 'asset' && !readRef(record.src))
	};
}
