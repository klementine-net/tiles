import { ArtifactError } from '../../live/error.ts';
import type { Table } from '../tables.ts';
import {
	checkCard,
	DASHBOARD_VERSION,
	inOrder,
	type CardRecord,
	type CardSource
} from './model.ts';
import type { CardInput } from './ops.ts';

/*
 * A dashboard as a file: one JSON document that can be read without us. Every card is in it
 * with the numbers it showed when the file was written and where they came from (`from`: a
 * sheet, or a connection and its SQL). Opened again, a card reads from where it came from: in
 * the same workspace it carries on as it was; elsewhere its sheet or connection is not there,
 * and the card says so. A card never keeps the numbers of a file: a card with rows and no
 * `from` is refused with `card_rows_not_allowed`.
 */

export const DASHBOARD_FORMAT = 'tiles-dashboard';
export const DASHBOARD_ENDING = '.dashboard.json';

export type DashboardFileCard = {
	kind: CardRecord['kind'];
	title: string;
	width: CardRecord['width'];
	/** The numbers the card showed when the file was written. Not read back. */
	rows?: Table;
	text?: string;
	/** Where the rows came from: what the card reads when the file is opened. */
	from?: CardSource;
};

export type DashboardFile = {
	format: typeof DASHBOARD_FORMAT;
	title: string;
	version: number;
	cards: DashboardFileCard[];
};

/**
 * The file for these cards. `tables` holds what each card shows right now, by card id; one
 * that could not be read is written with no rows.
 */
export function toDashboardFile(
	title: string,
	records: CardRecord[],
	tables: ReadonlyMap<string, Table> = new Map()
): DashboardFile {
	return {
		format: DASHBOARD_FORMAT,
		title,
		version: DASHBOARD_VERSION,
		cards: inOrder(records).map((card): DashboardFileCard => {
			const base = { kind: card.kind, title: card.title, width: card.width };
			if (card.data === undefined) return { ...base, text: card.text ?? '' };
			return { ...base, rows: tables.get(card.id) ?? [], from: { ...card.data } };
		})
	};
}

/** A file read back: its title and its cards, each reading from where its numbers came from. */
export function parseDashboardFile(value: unknown): { title?: string; cards: CardInput[] } {
	const file = value as Partial<DashboardFile> | null;
	if (typeof file !== 'object' || file === null || file.format !== DASHBOARD_FORMAT) {
		throw new ArtifactError(
			'file_invalid',
			`This is not a dashboard file ("${DASHBOARD_FORMAT}").`
		);
	}
	if (typeof file.version !== 'number' || file.version > DASHBOARD_VERSION) {
		throw new ArtifactError(
			'file_invalid',
			'This dashboard file was written by a newer version and cannot be read here.'
		);
	}
	if (!Array.isArray(file.cards)) {
		throw new ArtifactError('file_invalid', 'The dashboard file has no `cards`.');
	}
	const cards = file.cards.map((card, i) => {
		// The card reads from where its rows came from; the rows themselves are not read back.
		const { kind, title, width, text, rows, from } = (card ?? {}) as DashboardFileCard;
		const shown = { kind, title, width, text };
		const data = from ?? (rows === undefined ? undefined : { rows });
		try {
			return checkCard(data === undefined ? shown : { ...shown, data }, `cards[${i}]`);
		} catch (e) {
			const own = ['artifact_too_large', 'card_rows_not_allowed'];
			if (e instanceof ArtifactError && !own.includes(e.code)) {
				throw new ArtifactError('file_invalid', e.message);
			}
			throw e;
		}
	});
	return { title: typeof file.title === 'string' ? file.title : undefined, cards };
}
