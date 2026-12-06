import type { KindShared } from '../shared.ts';
import { isLinked } from '../tables.ts';
import { DECK_ENDING, toDeckFile } from './deck.ts';
import { inOrder } from './model.ts';
import { openSlidesFile } from './open.ts';
import { slidesSync } from './sync-rules.ts';
import type { TileToShare } from '../shared.ts';

const slidesOf = (records: TileToShare['records']) =>
	inOrder(records.flatMap(({ id, json }) => slidesSync.read(json, id) ?? []));

/**
 * A deck's copy: its Markdown file without the speaker notes (they are for who speaks), every
 * chart and table with the rows it shows.
 */
export const slidesShared: KindShared = {
	ending: DECK_ENDING,
	sources: (records) =>
		new Map(
			slidesOf(records).flatMap((slide) =>
				isLinked(slide.data) ? [[slide.id, slide.data] as const] : []
			)
		),
	write: ({ title, records, tables, pictures }) =>
		toDeckFile(
			title,
			slidesOf(records).map(({ id, text, data }) => ({
				text,
				...(data
					? {
							data: {
								as: data.as,
								rows: isLinked(data) ? (tables.get(id)?.rows ?? []) : data.rows
							}
						}
					: {})
			})),
			pictures
		),
	read: (text) => openSlidesFile({ name: `copy${DECK_ENDING}`, text })!
};
