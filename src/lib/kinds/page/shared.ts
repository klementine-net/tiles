import type { KindShared } from '../shared.ts';
import { parsePageFile, toPageFile } from './file.ts';
import { PAGE_VERSION } from './model.ts';
import { pageSync } from './sync-rules.ts';

/** A page's copy: its file, the screen and what people put into it. */
export const pageShared: KindShared = {
	ending: '.page.json',
	write: ({ title, records }) =>
		JSON.stringify(
			toPageFile(
				title,
				records.flatMap(({ id, json }) => pageSync.read(json, id) ?? [])
			)
		),
	read: (text) => {
		const { title, records } = parsePageFile(text);
		return {
			title,
			schema: PAGE_VERSION,
			records: records.map((record) => ({ id: record.id, json: JSON.stringify(record) }))
		};
	}
};
