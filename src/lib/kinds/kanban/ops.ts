import {
	Board,
	checkRecord,
	Editor,
	TaskCardUtil,
	type BoardRecord,
	type CardRecord,
	type ColumnRecord,
	type Diff
} from '@klementine/svelte-board/core';
import { ArtifactError } from '../../live/error.ts';
import { asArtifactErrors } from './errors.ts';
import { MAX_ID, standing } from './sync-rules.ts';

/*
 * What an agent can do to a kanban, in its own words: put columns and cards on it, rename and
 * move them, take them off, tick a task. An edit is worked out on an editor with no screen (the
 * engine's, `@klementine/svelte-board/core`), so every record an agent leaves is one the engine
 * made and checked, and a refused edit leaves nothing half done.
 */

/** The kind of a card with a tick, as the engine names it. */
const TASK = TaskCardUtil.kind;

/** An id an agent may give a new column or card: the prefix, then a name of its own. */
const OWN_ID = /^(column|card):[A-Za-z0-9_.-]{1,80}$/;

const COLUMN_KEYS = ['id', 'name', 'folded', 'before'] as const;
const CARD_KEYS = ['id', 'title', 'column', 'before', 'task', 'done'] as const;

export type KanbanOps = {
	remove?: unknown;
	addColumns?: unknown;
	addCards?: unknown;
	update?: unknown;
};

type Input = Record<string, unknown>;

const bad = (message: string) => new ArtifactError('argument_invalid', message);

function list(value: unknown, name: string): unknown[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) throw bad(`\`${name}\` is a list.`);
	return value;
}

/** An object with none but these keys; an unknown key is a mistake worth saying. */
function input(value: unknown, keys: readonly string[], where: string): Input {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw bad(`${where} must be an object.`);
	}
	const unknown = Object.keys(value).find((key) => !keys.includes(key));
	if (unknown) throw bad(`${where}: "${unknown}" is not a key here (${keys.join(', ')}).`);
	return value as Input;
}

/** The id for a new column or card: the agent's own, checked, or undefined for a made-up one. */
function ownId(value: unknown, type: 'column' | 'card', where: string): string | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'string' || !OWN_ID.test(value) || !value.startsWith(`${type}:`)) {
		throw bad(
			`${where}: \`id\` must be "${type}:" and a name of letters, digits, _ . or - (like "${type}:review").`
		);
	}
	return value;
}

/** The kind and settings a card gets from `task` and `done`; undefined: neither was passed. */
function tick(card: Input, where: string): { task: boolean; done?: unknown } | undefined {
	const { task, done } = card;
	if (task !== undefined && typeof task !== 'boolean') {
		throw bad(`${where}: \`task\` is true or false.`);
	}
	if (task === false && done !== undefined) {
		throw bad(`${where}: a plain card has no tick; pass \`done\` or \`"task": false\`, not both.`);
	}
	if (task === undefined && done === undefined) return undefined;
	return task === false ? { task: false } : { task: true, done };
}

/** The records an edit left changed and removed, gathered while it runs. */
function gather(editor: Editor) {
	const changes: Diff<BoardRecord> = { added: {}, updated: {}, removed: {} };
	const stop = editor.store.listen((diff) => {
		for (const [id, record] of Object.entries(diff.removed)) {
			if (changes.added[id]) delete changes.added[id];
			else {
				delete changes.updated[id];
				changes.removed[id] = record;
			}
		}
		for (const [id, record] of Object.entries(diff.added)) {
			// Taken off and put on again in one edit: a change to what was there.
			const was = changes.removed[id];
			delete changes.removed[id];
			if (was) changes.updated[id] = [was, record];
			else changes.added[id] = record;
		}
		for (const [id, [from, to]] of Object.entries(diff.updated)) {
			if (changes.added[id]) changes.added[id] = to;
			else changes.updated[id] = [changes.updated[id]?.[0] ?? from, to];
		}
	});
	return { changes, stop };
}

/**
 * An edit worked out on the board as it is: `remove` (ids of columns and cards; a column goes
 * with its cards), then `addColumns` (each with its `cards`, if any), then `addCards`, then
 * `update` (an id and the keys to change: a column's `name`, `folded` and place, a card's
 * `title`, its column and place, whether it is a task and whether that is done). Returns what
 * to write and what to remove; what does not change is not written.
 */
export function applyKanbanOps(
	current: readonly BoardRecord[],
	ops: KanbanOps
): { put: BoardRecord[]; remove: string[]; added: { columns: string[]; cards: string[] } } {
	const editor = new Editor({ records: standing(current) });
	const board = editor.board;
	const added = { columns: [] as string[], cards: [] as string[] };
	const { changes, stop } = gather(editor);

	const column = (id: unknown, where: string): ColumnRecord => {
		const found = typeof id === 'string' ? board.column(id) : undefined;
		if (!found) {
			throw new ArtifactError(
				'kanban_column_not_found',
				`${where}: no column ${JSON.stringify(id)} here.`
			);
		}
		return found;
	};
	const card = (id: unknown, where: string): CardRecord => {
		const found = typeof id === 'string' ? board.card(id) : undefined;
		if (!found) {
			throw new ArtifactError(
				'kanban_card_not_found',
				`${where}: no card ${JSON.stringify(id)} here.`
			);
		}
		return found;
	};
	/** The card a new or moved one comes to stand before, in `columnId`; undefined: the end. */
	const beforeCard = (before: unknown, columnId: string, where: string): string | undefined => {
		if (before === undefined || before === null) return undefined;
		const next = card(before, where);
		if (next.column !== columnId) {
			throw new ArtifactError(
				'kanban_card_not_found',
				`${where}: the card ${next.id} is not in the column ${columnId}.`
			);
		}
		return next.id;
	};
	const beforeColumn = (before: unknown, where: string): string | undefined =>
		before === undefined || before === null ? undefined : column(before, where).id;

	const addCard = (value: unknown, columnId: string, where: string, keys: readonly string[]) => {
		const given = input(typeof value === 'string' ? { title: value } : value, keys, where);
		const kind = tick(given, where);
		const made = asArtifactErrors(
			() =>
				editor.addCard(
					{
						id: ownId(given.id, 'card', where),
						column: columnId,
						title: given.title as string,
						...(kind?.task ? { kind: TASK, props: { done: kind.done } } : {})
					},
					beforeCard(given.before, columnId, where)
				),
			where
		);
		added.cards.push(made.id);
	};

	try {
		const gone = new Set<string>();
		for (const [i, id] of list(ops.remove, 'remove').entries()) {
			const where = `remove[${i}]`;
			if (typeof id !== 'string') throw bad(`${where} must be the id of a column or a card.`);
			// A card that went with its column a step earlier is gone already.
			if (gone.has(id)) continue;
			if (board.column(id)) {
				for (const one of board.cards(id)) gone.add(one.id);
				editor.removeColumn(id);
			} else if (id.startsWith('column:')) column(id, where);
			else editor.removeCard(card(id, where).id);
			gone.add(id);
		}

		for (const [i, value] of list(ops.addColumns, 'addColumns').entries()) {
			const where = `addColumns[${i}]`;
			const given = input(value, [...COLUMN_KEYS, 'cards'], where);
			if (given.folded !== undefined && typeof given.folded !== 'boolean') {
				throw bad(`${where}: \`folded\` is true or false.`);
			}
			const made = asArtifactErrors(
				() =>
					editor.addColumn(
						{
							id: ownId(given.id, 'column', where),
							name: given.name as string,
							folded: given.folded === true
						},
						beforeColumn(given.before, where)
					),
				where
			);
			added.columns.push(made.id);
			for (const [n, one] of list(given.cards, `${where}.cards`).entries()) {
				// A card of a new column stands where it is named: no column and no place of its own.
				addCard(one, made.id, `${where}.cards[${n}]`, ['id', 'title', 'task', 'done']);
			}
		}

		for (const [i, value] of list(ops.addCards, 'addCards').entries()) {
			const where = `addCards[${i}]`;
			const given = input(value, CARD_KEYS, where);
			addCard(given, column(given.column, where).id, where, CARD_KEYS);
		}

		for (const [i, value] of list(ops.update, 'update').entries()) {
			const where = `update[${i}]`;
			// Which of the two it is says its id; the keys it may carry follow from that.
			const { id } = input(value, [...COLUMN_KEYS, ...CARD_KEYS], where);
			if (typeof id === 'string' && (board.column(id) || id.startsWith('column:'))) {
				const now = column(id, where);
				updateColumn(editor, input(value, COLUMN_KEYS, where), now.id, where, beforeColumn);
			} else {
				const now = card(id, where);
				updateCard(editor, input(value, CARD_KEYS, where), now, where, {
					column: (to) => column(to, where).id,
					before: beforeCard
				});
			}
		}
	} finally {
		stop();
	}

	const put = [
		...Object.values(changes.added),
		...Object.values(changes.updated).flatMap(([from, to]) =>
			JSON.stringify(from) === JSON.stringify(to) ? [] : [to]
		)
	].map((record) => {
		if (record.id.length > MAX_ID) throw bad(`An id holds at most ${MAX_ID} characters.`);
		// The engine built these; the check is the one every stored record passes.
		return asArtifactErrors(() => checkRecord(record));
	});
	return { put, remove: Object.keys(changes.removed), added };
}

function updateColumn(
	editor: Editor,
	given: Input,
	id: string,
	where: string,
	beforeColumn: (before: unknown, where: string) => string | undefined
) {
	if (given.name !== undefined) {
		asArtifactErrors(() => editor.renameColumn(id, given.name as string), where);
	}
	if (given.folded !== undefined) {
		if (typeof given.folded !== 'boolean') throw bad(`${where}: \`folded\` is true or false.`);
		if (given.folded) editor.fold(id);
		else editor.open(id);
	}
	if (given.before !== undefined) editor.moveColumn(id, beforeColumn(given.before, where));
}

function updateCard(
	editor: Editor,
	given: Input,
	now: CardRecord,
	where: string,
	find: {
		column: (id: unknown) => string;
		before: (before: unknown, columnId: string, where: string) => string | undefined;
	}
) {
	if (given.title !== undefined) {
		asArtifactErrors(() => editor.setTitle(now.id, given.title as string), where);
	}
	const kind = tick(given, where);
	if (kind && !kind.task) {
		if (now.kind !== undefined) editor.setKind(now.id, undefined);
	} else if (kind) {
		// A tick is a task's: a plain card becomes one with it; a card of another kind is asked
		// to become one in so many words.
		if (now.kind !== undefined && now.kind !== TASK && given.task !== true) {
			throw new ArtifactError(
				'kanban_card_kind_invalid',
				`${where}: the card is of the kind "${now.kind}", which has no tick. Pass "task": true to make it a task.`
			);
		}
		const was = now.kind === TASK ? now.props?.done === true : false;
		const done = kind.done === undefined ? was : kind.done;
		asArtifactErrors(() => editor.setKind(now.id, TASK, { done }), where);
	}
	if (given.column !== undefined || given.before !== undefined) {
		const columnId = given.column === undefined ? now.column : find.column(given.column);
		const before = find.before(given.before, columnId, where);
		if (before !== now.id) editor.board.moveCard(now.id, { column: columnId, before });
	}
}

/** The records a new kanban starts with: these columns, first to last, each with its cards. */
export function startRecords(columns: unknown): BoardRecord[] {
	return applyKanbanOps([], { addColumns: list(columns, 'columns') }).put;
}

/**
 * The board as an agent reads it: its columns first to last, each with its cards top to
 * bottom. A task says so and whether it is done; a card of a kind this app does not know says
 * its kind. With `revs`, each thing carries the revision it last changed at.
 */
export function describeBoard(records: readonly BoardRecord[], revs?: ReadonlyMap<string, number>) {
	const board = new Board(standing(records));
	const rev = (id: string) => (revs?.has(id) ? { rev: revs.get(id) } : {});
	return board.columns().map((column) => ({
		id: column.id,
		name: column.name,
		...(column.folded ? { folded: true } : {}),
		...rev(column.id),
		cards: board.cards(column.id).map((card) => ({
			id: card.id,
			title: card.title,
			...(card.kind === TASK
				? { task: true, done: card.props?.done === true }
				: card.kind !== undefined
					? { kind: card.kind }
					: {}),
			...rev(card.id)
		}))
	}));
}

/** How a record reads to an agent in a refusal: what it is called, else its id. */
export function recordName(id: string, records: readonly BoardRecord[] = []): string {
	const record = records.find((r) => r.id === id);
	if (!record) return id;
	return record.type === 'column'
		? `column „${record.name}“ (${id})`
		: `card „${record.title}“ (${id})`;
}
