import { ArtifactError } from '../../live/error.ts';
import type { KindShared, TileToShare } from '../shared.ts';
import { checkTable, type Table } from '../tables.ts';
import {
	checkCard,
	DASHBOARD_LIMITS,
	inOrder,
	readsTable,
	type CardKind,
	type CardWidth
} from './model.ts';
import { dashboardSync } from './sync-rules.ts';

/*
 * A dashboard's copy: every card with the numbers it showed, and nothing about where they came
 * from. It is not the dashboard's own file (file.ts), which names the sheets and holds the SQL
 * so that it can be opened again: a copy is only looked at.
 */

export const DASHBOARD_COPY = 'tiles-dashboard-copy';
const VERSION = 1;

/** One card of a copy. A card that reads numbers has `rows`, unless they could not be read. */
export type SharedCard = {
	kind: CardKind;
	title: string;
	width: CardWidth;
	text?: string;
	rows?: Table;
	/** Rows between the first and the ones here that were left out (../tables.ts, cutRows). */
	cut?: number;
};

const cardsOf = (records: TileToShare['records']) =>
	inOrder(records.flatMap(({ id, json }) => dashboardSync.read(json, id) ?? []));

/** A copy read back, checked as if a stranger had written it. */
export function readSharedCards(text: string): { title?: string; cards: SharedCard[] } {
	let file: { format?: unknown; version?: unknown; title?: unknown; cards?: unknown } | null;
	try {
		file = JSON.parse(text);
	} catch {
		throw new ArtifactError('file_invalid', 'This is not a dashboard.');
	}
	if (
		file?.format !== DASHBOARD_COPY ||
		file.version !== VERSION ||
		!Array.isArray(file.cards) ||
		file.cards.length > DASHBOARD_LIMITS.cards
	) {
		throw new ArtifactError('file_invalid', 'This is not a dashboard.');
	}
	const cards = file.cards.map((value: unknown, i): SharedCard => {
		const where = `cards[${i}]`;
		const given = (value ?? {}) as Record<string, unknown>;
		// The card's own words as a text card's are checked: where its numbers came from is not here.
		const { title, width, text } = checkCard(
			{ kind: 'text', title: given.title, width: given.width, text: given.text },
			where
		);
		const { kind } = checkCard(
			{ kind: given.kind, ...(given.kind === 'text' ? {} : { data: { sheet: 'copy' } }) },
			where
		);
		if (!readsTable(kind)) return { kind, title, width, text };
		const cut = Number.isSafeInteger(given.cut) && (given.cut as number) > 0 ? given.cut : 0;
		return {
			kind,
			title,
			width,
			...(given.rows === undefined ? {} : { rows: checkTable(given.rows, where) }),
			...(cut ? { cut: cut as number } : {})
		};
	});
	return { title: typeof file.title === 'string' ? file.title : undefined, cards };
}

export const dashboardShared: KindShared = {
	ending: '.dashboard.json',
	sources: (records) =>
		new Map(cardsOf(records).flatMap((card) => (card.data ? [[card.id, card.data] as const] : []))),
	write: ({ title, records, tables }) =>
		JSON.stringify({
			format: DASHBOARD_COPY,
			version: VERSION,
			title,
			cards: cardsOf(records).map(({ id, kind, title, width, text }): SharedCard => {
				if (!readsTable(kind)) return { kind, title, width, text: text ?? '' };
				const table = tables.get(id);
				return {
					kind,
					title,
					width,
					...(table ? { rows: table.rows } : {}),
					...(table?.cut ? { cut: table.cut } : {})
				};
			})
		}),
	read: (text) => {
		const { title, cards } = readSharedCards(text);
		// A card without its sheet is no record of a dashboard: the copy's own cards are read.
		return {
			title,
			schema: VERSION,
			records: cards.map((card, i) => ({ id: `card:${i}`, json: JSON.stringify(card) }))
		};
	}
};
