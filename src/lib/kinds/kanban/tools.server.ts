import type { Id } from '#convex/_generated/dataModel.js';
import { BOARD_VERSION, type BoardRecord } from '@klementine/svelte-board/core';
import { LIMITS } from '#lib/errors.js';
import { asArtifactErrors } from './errors.js';
import { parseKanbanFile, toKanbanFile } from './file.js';
import { applyKanbanOps, describeBoard, recordName, startRecords } from './ops.js';
import { readBoard } from './sync-rules.js';
import { AgentError, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive } from '#lib/server/live.js';

/*
 * The agent's tools for a kanban (columns side by side, cards in them): make one, read it,
 * change it in place. An agent names columns and cards and says where they go (ops.ts); the
 * engine turns that into records here, so what an agent leaves is always a board the screen
 * can draw.
 */

const OWN_ID = (type: 'column' | 'card') =>
	`Your own id for it, "${type}:" and a name of letters, digits, _ . or - (like "${type}:review"); made up for you when left out.`;

const TICK = {
	task: { type: 'boolean', description: 'True for a card with a tick; false for a plain card.' },
	done: {
		type: 'boolean',
		description: 'Whether the tick is set. Passing it makes a plain card a task.'
	}
} as const;

const TITLE = {
	type: 'string',
	description: `What the card says, 1 to ${LIMITS.kanbanCardTitle} characters.`
} as const;

const NAME = {
	type: 'string',
	description: `The column’s name, 1 to ${LIMITS.kanbanColumnName} characters.`
} as const;

/** A card as it stands in a new column: where it is named is where it goes. */
const CARD_IN_COLUMN = {
	type: 'object',
	description: 'A card: its `title`, and `task` or `done` for one with a tick.',
	properties: { id: { type: 'string', description: OWN_ID('card') }, title: TITLE, ...TICK },
	required: ['title']
} as const;

const NEW_COLUMN = {
	type: 'object',
	properties: {
		id: { type: 'string', description: OWN_ID('column') },
		name: NAME,
		folded: {
			type: 'boolean',
			description: 'True for a column shown as a pill with its count instead of its cards.'
		},
		cards: {
			type: 'array',
			description: 'Its cards, top to bottom. A card may be written as its title alone.',
			items: { anyOf: [{ type: 'string' }, CARD_IN_COLUMN] }
		}
	},
	required: ['name']
} as const;

const KANBAN_TOOLS: Tool[] = [
	{
		name: 'kanban_create',
		description:
			'Make a kanban your team can open and change live: columns side by side, cards in them. A kanban is for work in progress: use one to show the plan you are working on, with a column for each stage (such as To do, Doing, Done) and a card for each step, and move a card with kanban_edit when its step moves on, so the people see where the work stands. Pass `columns` (first to last, each with its `cards`, top to bottom), or a kanban `file` (what Export gives, to bring a kanban back as it was). Returns the artifact id, the kanban `rev`, the columns and cards with their ids, and the URL to give the user.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown with the kanban.' },
				context: { type: 'string', description: 'What the kanban is for, in a sentence.' },
				columns: { type: 'array', description: 'The columns, first to last.', items: NEW_COLUMN },
				file: {
					type: 'object',
					description: 'A kanban file: { "format": "tiles-kanban", "title", "version", "records" }.'
				}
			},
			required: ['title']
		}
	},
	{
		name: 'kanban_read',
		description:
			'Read a kanban as it is right now, people’s changes included: its `rev` and its columns first to last, each with its cards top to bottom. Every column and card has its id and the `rev` it last changed at; a card with `task` has a tick, and `done` says whether it is set. Read before you edit, and pass the `rev` you read as `baseRev`. With format "file" you get the kanban file instead.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				format: { type: 'string', enum: ['columns', 'file'], description: 'Default: columns.' }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'kanban_edit',
		description:
			'Change a kanban in place. `remove` takes columns and cards off (a column goes with its cards), `addColumns` puts columns on, `addCards` puts cards into columns, `update` changes a column or a card by its id (only the keys you pass change); they run in that order as one change, so a card can go into a column added in the same call (give the column an `id`). To move a card, update it with the `column` it goes to and the card it comes to stand `before` (the column’s end without it). To set a task done, update the card with `"done": true`. Pass `baseRev` from your last kanban_read: if someone changed a column or a card you write since then, nothing is written and you get `changed_since_read` with their names; read again and decide. What you do not name is never touched (cards that share one place in the order are given places of their own when a card goes between them). Returns the new `rev` and the ids of the columns and cards you added.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from your last kanban_read.' },
				title: { type: 'string', description: 'A new title for the kanban.' },
				remove: {
					type: 'array',
					items: { type: 'string' },
					description: 'Ids of columns and cards to take off. A column goes with its cards.'
				},
				addColumns: {
					type: 'array',
					description:
						'Columns to add. `before`: the id of the column to stand before; left out for the end.',
					items: {
						...NEW_COLUMN,
						properties: { ...NEW_COLUMN.properties, before: { type: 'string' } }
					}
				},
				addCards: {
					type: 'array',
					description:
						'Cards to add. `column`: the id of the column it goes into. `before`: the id of the card in that column to stand before; left out for the column’s end.',
					items: {
						type: 'object',
						properties: {
							id: { type: 'string', description: OWN_ID('card') },
							column: { type: 'string' },
							title: TITLE,
							before: { type: 'string' },
							...TICK
						},
						required: ['column', 'title']
					}
				},
				update: {
					type: 'array',
					description:
						'Columns and cards to change: `id` and the keys that change. A column: `name`, `folded`, `before` (the id of the column to stand before; null for the end). A card: `title`, `column` (the id of the column to move to), `before` (the id of the card in that column to stand before; null for its end), `task`, `done`.',
					items: {
						type: 'object',
						properties: {
							id: { type: 'string' },
							name: NAME,
							folded: { type: 'boolean' },
							title: TITLE,
							column: { type: 'string' },
							before: { type: ['string', 'null'] },
							...TICK
						},
						required: ['id']
					}
				}
			},
			required: ['artifactId']
		}
	}
];

const toRecord = (record: BoardRecord) => ({ id: record.id, json: JSON.stringify(record) });

async function kanbanCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	if (args.columns !== undefined && args.file !== undefined) {
		throw new AgentError('argument_invalid', 'Pass `columns` or `file`, not both.');
	}
	const file = args.file === undefined ? undefined : parseKanbanFile(args.file);
	const records = file ? file.records : startRecords(args.columns);
	const title = args.title === undefined && file?.title ? file.title : str(args.title, 'title');
	const created = await createLive({
		token,
		kind: 'kanban',
		title,
		context,
		records: records.map(toRecord),
		schema: BOARD_VERSION
	});
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		columns: describeBoard(records),
		url: `${origin}/a/${created.artifactId}`,
		note: 'Give this URL to the user. Keep artifactId and rev for kanban_read and kanban_edit.'
	};
}

async function kanbanRead(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const format = args.format ?? 'columns';
	if (format !== 'columns' && format !== 'file') {
		throw new AgentError('argument_invalid', '`format` must be "columns" or "file".');
	}
	const stored = await readLive(token, artifactId, 'kanban');
	const records = readBoard(stored.records);
	const head = {
		artifactId,
		title: stored.title,
		rev: stored.rev,
		url: `${origin}/a/${artifactId}`
	};
	if (format === 'file') return { ...head, file: toKanbanFile(stored.title, records) };
	const revs = new Map(stored.records.map((record) => [record.id, record.rev]));
	return { ...head, context: stored.context, columns: describeBoard(records, revs) };
}

async function kanbanEdit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	let names: BoardRecord[] = [];
	const edit = await editLive({
		token,
		artifactId,
		kind: 'kanban',
		baseRev: baseRevOf(args.baseRev, 'kanban'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		name: (id) => recordName(id, names),
		work: (current) => {
			names = readBoard(current.records);
			const changes = applyKanbanOps(names, {
				remove: args.remove,
				addColumns: args.addColumns,
				addCards: args.addCards,
				update: args.update
			});
			return { put: changes.put.map(toRecord), remove: changes.remove, result: changes.added };
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, note: 'Nothing to change.' };
	return {
		artifactId,
		rev: edit.rev,
		added: edit.result,
		changed: edit.put,
		removed: edit.removed,
		url: `${origin}/a/${artifactId}`,
		note: 'Done. People with the kanban open see it now.'
	};
}

/**
 * Runs a kanban tool; undefined when `name` is not one. What the engine refuses (a column or a
 * card that is not there, a name too long, a file) reaches the agent under its own code, not
 * as `internal` (errors.ts).
 */
function callKanbanTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	const run =
		name === 'kanban_create'
			? kanbanCreate
			: name === 'kanban_read'
				? kanbanRead
				: name === 'kanban_edit'
					? kanbanEdit
					: undefined;
	return run && asArtifactErrors((): Promise<unknown> => run(args, token, origin));
}

export const kanbanTools: KindTools = { tools: KANBAN_TOOLS, call: callKanbanTool };
