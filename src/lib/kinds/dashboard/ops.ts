import { ArtifactError } from '../../live/error.ts';
import { makeRoom, moveBy, ordersBetween } from '../keys.ts';
import type { TableSource } from '../tables.ts';
import {
	cardId,
	checkCard,
	DASHBOARD_LIMITS,
	inOrder,
	type CardKind,
	type CardRecord,
	type CardWidth
} from './model.ts';

/*
 * What can be done to a dashboard, in its own words: put cards on it, change one, take one off,
 * put them in another order. An agent's edit and a person's menu both go through here, so both
 * leave the same records.
 */

/** A card as an agent or a file names it: what it shows, no id and no place yet. */
export type CardInput = {
	kind: CardKind;
	title?: string;
	width?: CardWidth;
	data?: TableSource;
	text?: string;
};

const list = (value: unknown, name: string): unknown[] => {
	if (value === undefined) return [];
	if (!Array.isArray(value)) throw new ArtifactError('argument_invalid', `\`${name}\` is a list.`);
	return value;
};

const same = (a: CardRecord, b: CardRecord) => JSON.stringify(a) === JSON.stringify(b);

/** The records a new dashboard starts with: these cards, in this order. */
export function startRecords(cards: unknown): CardRecord[] {
	const inputs = list(cards, 'cards');
	if (inputs.length > DASHBOARD_LIMITS.cards) {
		throw new ArtifactError(
			'artifact_too_large',
			`A dashboard holds at most ${DASHBOARD_LIMITS.cards} cards; this one has ${inputs.length}.`
		);
	}
	const orders = ordersBetween(undefined, undefined, inputs.length);
	return inputs.map((input, i) => ({
		id: cardId(),
		type: 'card',
		order: orders[i],
		...checkCard(input, `cards[${i}]`)
	}));
}

export type DashboardOps = { remove?: unknown; update?: unknown; add?: unknown; order?: unknown };

/**
 * An edit worked out on the cards as they are: `remove` (ids), then `update` (an id and the
 * keys to change), then `add` (cards, each after the card `after` names, at the start with
 * `after: null`, at the end without it), then `order` (every card's id, in the new order).
 * Returns what to write and what to remove; a card that does not change is not written.
 */
export function applyDashboardOps(
	current: CardRecord[],
	ops: DashboardOps
): { put: CardRecord[]; remove: string[]; added: string[] } {
	const cards = new Map(inOrder(current).map((card) => [card.id, card]));
	const put = new Map<string, CardRecord>();
	const removed: string[] = [];
	const added: string[] = [];
	const find = (id: unknown, where: string): CardRecord => {
		const card = typeof id === 'string' ? cards.get(id) : undefined;
		if (!card) {
			throw new ArtifactError('card_not_found', `${where}: no card ${JSON.stringify(id)} here.`);
		}
		return card;
	};

	for (const [i, id] of list(ops.remove, 'remove').entries()) {
		const card = find(id, `remove[${i}]`);
		cards.delete(card.id);
		put.delete(card.id);
		removed.push(card.id);
	}

	for (const [i, value] of list(ops.update, 'update').entries()) {
		const where = `update[${i}]`;
		if (typeof value !== 'object' || value === null) {
			throw new ArtifactError('argument_invalid', `${where} must be an object with an \`id\`.`);
		}
		const { id, ...patch } = value as Record<string, unknown>;
		const card = find(id, where);
		const shown = {
			kind: card.kind,
			title: card.title,
			width: card.width,
			data: card.data,
			text: card.text
		};
		// A new kind takes the keys that go with it: a text card has no table, a chart no text.
		const next: CardRecord = {
			id: card.id,
			type: 'card',
			order: card.order,
			...checkCard({ ...shown, ...patch, ...kindKeys(shown, patch) }, where)
		};
		if (!same(card, next)) {
			cards.set(card.id, next);
			put.set(card.id, next);
		}
	}

	// Cards added behind the same card keep the order they were named in.
	const tail = new Map<string | null, string>();
	for (const [i, value] of list(ops.add, 'add').entries()) {
		const where = `add[${i}]`;
		if (typeof value !== 'object' || value === null) {
			throw new ArtifactError('argument_invalid', `${where} must be a card.`);
		}
		const { after, ...input } = value as Record<string, unknown>;
		const shown = checkCard(input, where);
		const ordered = inOrder(cards.values());
		let below: CardRecord | undefined;
		if (after === undefined) below = ordered.at(-1);
		else if (after !== null) below = find(after, where);
		const anchor = after === undefined ? '' : after === null ? null : (after as string);
		const last = anchor === '' ? undefined : tail.get(anchor);
		if (last) below = cards.get(last);
		const index = below ? ordered.findIndex((card) => card.id === below.id) : -1;
		const { orders, rekeyed } = makeRoom(ordered, index + 1);
		for (const moved of rekeyed) {
			cards.set(moved.id, moved);
			put.set(moved.id, moved);
		}
		const card: CardRecord = { id: cardId(), type: 'card', order: orders[0], ...shown };
		cards.set(card.id, card);
		put.set(card.id, card);
		added.push(card.id);
		if (anchor !== '') tail.set(anchor, card.id);
	}

	if (ops.order !== undefined) {
		const ids = list(ops.order, 'order');
		const now = inOrder(cards.values());
		const named = new Set(ids);
		if (
			ids.length !== now.length ||
			named.size !== ids.length ||
			ids.some((id) => typeof id !== 'string' || !cards.has(id))
		) {
			throw new ArtifactError(
				'argument_invalid',
				'`order` names every card on the dashboard exactly once (after `remove` and `add`).'
			);
		}
		if (ids.some((id, i) => id !== now[i].id)) {
			const orders = ordersBetween(undefined, undefined, ids.length);
			for (const [i, id] of (ids as string[]).entries()) {
				const card = cards.get(id)!;
				if (card.order === orders[i]) continue;
				const next = { ...card, order: orders[i] };
				cards.set(id, next);
				put.set(id, next);
			}
		}
	}

	if (cards.size > DASHBOARD_LIMITS.cards) {
		throw new ArtifactError(
			'artifact_too_large',
			`A dashboard holds at most ${DASHBOARD_LIMITS.cards} cards.`
		);
	}
	return { put: [...put.values()], remove: removed, added };
}

/** A card that changes kind drops what only the old kind used: a text card has no table, a chart no text. */
function kindKeys(shown: Record<string, unknown>, patch: Record<string, unknown>) {
	if (patch.kind === undefined || patch.kind === shown.kind) return {};
	const toText = patch.kind === 'text';
	return toText
		? { data: undefined, text: patch.text ?? '' }
		: { text: undefined, data: patch.data ?? shown.data };
}

/** The card one place earlier (-1) or later (+1): the records to write, none when it stays. */
export function moveCard(current: CardRecord[], id: string, by: -1 | 1): CardRecord[] {
	return moveBy(inOrder(current), id, by);
}

/** The dashboard as an agent reads it: its cards in order. */
export function readDashboard(records: CardRecord[]) {
	return inOrder(records).map(({ id, kind, title, width, data, text }) => ({
		id,
		kind,
		title,
		width,
		...(data ? { data } : {}),
		...(text !== undefined ? { text } : {})
	}));
}

/** How a card reads to an agent in a refusal: its title, else its id. */
export function recordName(id: string, records: CardRecord[] = []): string {
	const card = records.find((r) => r.id === id);
	return card?.title ? `card „${card.title}“ (${id})` : id;
}
