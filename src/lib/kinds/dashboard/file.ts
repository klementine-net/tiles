import { ArtifactError } from '../../live/error.ts';
import { isLinked, type Table } from '../tables.ts';
import { checkCard, DASHBOARD_VERSION, inOrder, type CardRecord } from './model.ts';
import type { CardInput } from './ops.ts';

/*
 * A dashboard as a file: one JSON document that opens without us. Every card is in it with the
 * numbers it showed when the file was written, so the file stands on its own; a card that read
 * a sheet says which (`from`), but a dashboard opened from a file keeps those numbers itself
 * and no longer follows the sheet (the sheet may not exist where the file is opened).
 */

export const DASHBOARD_FORMAT = 'tiles-dashboard';
export const DASHBOARD_ENDING = '.dashboard.json';

export type DashboardFileCard = {
	kind: CardRecord['kind'];
	title: string;
	width: CardRecord['width'];
	rows?: Table;
	text?: string;
	/** Where the rows came from when the card read a sheet. Not read back. */
	from?: { sheet: string; range?: string };
};

export type DashboardFile = {
	format: typeof DASHBOARD_FORMAT;
	title: string;
	version: number;
	cards: DashboardFileCard[];
};

/**
 * The file for these cards. `tables` holds what each card that reads a sheet shows right now,
 * by card id; one that could not be read is written with no rows.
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
			if (isLinked(card.data)) {
				return { ...base, rows: tables.get(card.id) ?? [], from: { ...card.data } };
			}
			return { ...base, rows: card.data.rows };
		})
	};
}

/** A file read back: its title and its cards, each keeping its own rows. */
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
		// `from` says where the rows came from and is not read back: the card keeps the rows.
		const { kind, title, width, text, rows } = (card ?? {}) as DashboardFileCard;
		const shown = { kind, title, width, text };
		try {
			return checkCard(rows === undefined ? shown : { ...shown, data: { rows } }, `cards[${i}]`);
		} catch (e) {
			if (e instanceof ArtifactError && e.code !== 'artifact_too_large') {
				throw new ArtifactError('file_invalid', e.message);
			}
			throw e;
		}
	});
	return { title: typeof file.title === 'string' ? file.title : undefined, cards };
}
