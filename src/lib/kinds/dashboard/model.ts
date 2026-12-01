import { LIMITS } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';
import { byOrder, newKey, ORDER_KEY } from '../keys.ts';
import { checkSource, type TableSource } from '../tables.ts';

/*
 * A dashboard: cards in an order, each showing one thing. A card is a number, a line chart, a
 * bar chart, a table (all four read a table: rows the card keeps itself, or a range of a sheet
 * in the same workspace, followed live) or a piece of text. One record per card, so two people
 * arranging different cards never write over each other.
 */

/** The version of the record format; a file from a newer one is refused. */
export const DASHBOARD_VERSION = 1;

export const DASHBOARD_LIMITS = {
	cards: 100,
	/** A card's title, in characters. */
	title: 120,
	/** A text card's words, in characters. */
	text: LIMITS.blockText
} as const;

/** What a card shows. */
export const CARD_KINDS = ['stat', 'line', 'bar', 'table', 'text'] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** How many of the dashboard's three columns a card takes. */
export const CARD_WIDTHS = [1, 2, 3] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

/** The width a new card of each kind starts with. */
export const DEFAULT_WIDTH: Record<CardKind, CardWidth> = {
	stat: 1,
	line: 2,
	bar: 2,
	table: 3,
	text: 1
};

export type CardRecord = {
	id: string;
	type: 'card';
	kind: CardKind;
	title: string;
	/** Its place among the cards (a fractional index, ../keys.ts). */
	order: string;
	width: CardWidth;
	/** The table a number, chart or table card reads. */
	data?: TableSource;
	/** A text card's words. */
	text?: string;
};

/** True for the kinds that read a table (every kind but text). */
export const readsTable = (kind: CardKind) => kind !== 'text';

export const cardId = (key = newKey()) => `card:${key}`;

const ID = /^card:[\w-]{1,64}$/;

function fail(what: string): never {
	throw new ArtifactError('card_invalid', what);
}

/** A card's kind, title, width and what it shows, as someone sent them; `where` names the card in the refusal. */
export function checkCard(
	value: unknown,
	where: string
): Pick<CardRecord, 'kind' | 'title' | 'width' | 'data' | 'text'> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		fail(`${where} must be an object with a \`kind\`.`);
	}
	const card = value as Record<string, unknown>;
	if (!CARD_KINDS.includes(card.kind as CardKind)) {
		fail(`${where}: \`kind\` must be one of ${CARD_KINDS.join(', ')}.`);
	}
	const kind = card.kind as CardKind;
	const title = card.title === undefined ? '' : card.title;
	if (typeof title !== 'string' || title.length > DASHBOARD_LIMITS.title) {
		fail(`${where}: \`title\` is text of at most ${DASHBOARD_LIMITS.title} characters.`);
	}
	const width = card.width === undefined ? DEFAULT_WIDTH[kind] : card.width;
	if (!CARD_WIDTHS.includes(width as CardWidth)) {
		fail(`${where}: \`width\` is 1, 2 or 3 (of three columns).`);
	}
	const base = { kind, title: title.trim(), width: width as CardWidth };
	if (!readsTable(kind)) {
		const text = card.text === undefined ? '' : card.text;
		if (typeof text !== 'string' || text.length > DASHBOARD_LIMITS.text) {
			fail(`${where}: \`text\` is text of at most ${DASHBOARD_LIMITS.text} characters.`);
		}
		return { ...base, text };
	}
	if (card.data === undefined) {
		fail(
			`${where}: a ${kind} card needs \`data\`: { "rows": [[…]] } or { "sheet": "<id>", "range": "A1:D20" }.`
		);
	}
	return { ...base, data: checkSource(card.data, where) };
}

/** A record as it arrives from the server or a file: a card with its id and its place. */
export function checkRecord(value: unknown): CardRecord {
	const record = value as { id?: unknown; type?: unknown; order?: unknown } | null;
	if (typeof record !== 'object' || record === null || record.type !== 'card') {
		fail('A dashboard keeps records of type `card`.');
	}
	if (typeof record.id !== 'string' || !ID.test(record.id)) fail('A card’s id is `card:<key>`.');
	if (typeof record.order !== 'string' || !ORDER_KEY.test(record.order)) {
		fail(`Card ${record.id} has no valid place (\`order\`).`);
	}
	return { id: record.id, type: 'card', order: record.order, ...checkCard(record, record.id) };
}

/** The cards in their order. */
export function inOrder(records: Iterable<CardRecord>): CardRecord[] {
	return [...records].sort(byOrder);
}
