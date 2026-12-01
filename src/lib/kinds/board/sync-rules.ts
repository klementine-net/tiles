import type { DrawRecord, Editor, ShapeRecord } from '@klementine/svelte-draw/core';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a board: the server keeps its
 * shapes (not the page the engine makes for itself), a shape that arrives must be of a kind this
 * board can draw, and a pen stroke waits until the pen lifts.
 */
export function boardSync(editor: Editor) {
	return {
		carries: (record: DrawRecord) => record.type === 'shape',
		read: (json: string, id: string): DrawRecord | undefined => {
			let record: ShapeRecord;
			try {
				record = JSON.parse(json) as ShapeRecord;
			} catch {
				return undefined;
			}
			if (record?.type !== 'shape' || record.id !== id || !editor.hasUtil(record.kind)) {
				return undefined;
			}
			return record;
		},
		waits: (record: DrawRecord) =>
			record.type === 'shape' && record.kind === 'draw' && record.props.done === false
	};
}
