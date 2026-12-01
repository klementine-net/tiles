import type { Id } from '#convex/_generated/dataModel.js';
import { AgentError, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';
import { readTable } from '#lib/server/tables.js';
import type { Table } from '../tables.js';
import { parseDashboardFile, toDashboardFile } from './file.js';
import { CARD_KINDS, DASHBOARD_VERSION, type CardRecord } from './model.js';
import { applyDashboardOps, readDashboard, recordName, startRecords } from './ops.js';
import { dashboardSync } from './sync-rules.js';

/*
 * The agent's tools for a dashboard: make one, read it, change it in place. An agent works in
 * cards (ops.ts); here they become the dashboard's records, checked on the way. A card that
 * reads a sheet is read out for the agent as it stands right now.
 */

const TABLE =
	'A table is a list of rows, each a list of values (a number, text, or null). The first row names the columns; the first column names the rows (months, categories); every other column that holds only numbers is a series.';

const CARD = {
	type: 'object',
	description: `One card. \`kind\`: "stat" (one big number: the latest value of the first series, with the change from the row before), "line" (change over time), "bar" (amounts by category), "table" (the rows as they are) or "text" (a note or a heading, plain text in \`text\`). Every kind but text needs \`data\`: { "rows": [[…]] } for numbers the card keeps itself, or { "sheet": "<artifactId of a sheet in this workspace>", "range": "A1:D20" } to follow that sheet live (leave \`range\` out for the whole sheet). ${TABLE} A chart shows at most four series; more are added up as „Other“.`,
	properties: {
		kind: { type: 'string', enum: [...CARD_KINDS] },
		title: { type: 'string', description: 'What the card shows, in a few words. Sentence case.' },
		width: {
			type: 'number',
			enum: [1, 2, 3],
			description:
				'Columns it takes, of three. Default: 1 for stat and text, 2 for charts, 3 for a table.'
		},
		data: { type: 'object' },
		text: { type: 'string' }
	},
	required: ['kind']
} as const;

const DASHBOARD_TOOLS: Tool[] = [
	{
		name: 'dashboard_create',
		description:
			'Make a dashboard your team can open and rearrange live: cards with numbers, charts, tables and text. Pass `cards` in the order they should stand, or a dashboard `file` (what Download gives). Lead with the one or two numbers that matter (stat cards), then the charts that explain them. Returns the artifact id, the dashboard `rev`, each card’s id, and the URL to give the user.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown above the dashboard.' },
				context: { type: 'string', description: 'What the dashboard is for, in a sentence.' },
				cards: { type: 'array', items: CARD },
				file: {
					type: 'object',
					description:
						'A dashboard file: { "format": "tiles-dashboard", "title", "version", "cards" }.'
				}
			},
			required: ['title']
		}
	},
	{
		name: 'dashboard_read',
		description:
			'Read a dashboard as it is right now, people’s changes included. Returns its `rev` and its cards in order, each with its id, kind, title, width and `data`; a card that follows a sheet also comes with the `rows` it shows right now (or an `error` saying why it cannot be read), and with `rowsLeftOut` when the sheet is longer than a card reads: then `rows` are its first row and its newest rows, and a `range` chooses others. Read before you edit, and pass the `rev` you read as `baseRev`. With format "file" you get the dashboard file.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				format: { type: 'string', enum: ['cards', 'file'], description: 'Default: cards.' }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'dashboard_edit',
		description:
			'Change a dashboard in place. `remove` takes cards off, `update` changes cards (only the keys you pass), `add` puts new cards on, `order` puts all cards in a new order; they run in that order as one change. Pass `baseRev` from your last dashboard_read: if someone changed a card you write since then, nothing is written and you get `changed_since_read`; read again and decide. What the cards you do not name show is never touched (two that share one place in the order are given places of their own when a card goes between them). Returns the new `rev` and the ids of the cards added.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from your last dashboard_read.' },
				title: { type: 'string', description: 'A new title for the dashboard.' },
				remove: {
					type: 'array',
					items: { type: 'string' },
					description: 'Ids of cards to take off.'
				},
				update: {
					type: 'array',
					description:
						'Cards to change: `id` and the keys that change (kind, title, width, data, text).',
					items: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
				},
				add: {
					type: 'array',
					description:
						'Cards to add. `after`: the id of the card to stand behind; null for the very start; left out for the end.',
					items: CARD
				},
				order: {
					type: 'array',
					items: { type: 'string' },
					description: 'Every card’s id, in the new order.'
				}
			},
			required: ['artifactId']
		}
	}
];

const toRecord = (record: CardRecord) => ({ id: record.id, json: JSON.stringify(record) });

/** The cards on the stored records. One that cannot be read is left out. */
function cardsOn(records: StoredRecord[]): CardRecord[] {
	return records.flatMap((r) => {
		const record = dashboardSync.read(r.json, r.id);
		return record ? [record] : [];
	});
}

const listed = (records: CardRecord[]) =>
	readDashboard(records).map(({ id, kind, title }) => ({ id, kind, title }));

async function dashboardCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	if (args.cards !== undefined && args.file !== undefined) {
		throw new AgentError('argument_invalid', 'Pass `cards` or `file`, not both.');
	}
	const file = args.file === undefined ? undefined : parseDashboardFile(args.file);
	const records = startRecords(file ? file.cards : (args.cards ?? []));
	const title = args.title === undefined && file?.title ? file.title : str(args.title, 'title');
	const created = await createLive({
		token,
		kind: 'dashboard',
		title,
		context,
		records: records.map(toRecord),
		schema: DASHBOARD_VERSION
	});
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		cards: listed(records),
		url: `${origin}/a/${created.artifactId}`,
		note: 'Give this URL to the user. Keep artifactId and rev for dashboard_read and dashboard_edit.'
	};
}

async function dashboardRead(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const format = args.format ?? 'cards';
	if (format !== 'cards' && format !== 'file') {
		throw new AgentError('argument_invalid', '`format` must be "cards" or "file".');
	}
	const stored = await readLive(token, artifactId, 'dashboard');
	const records = cardsOn(stored.records);
	// What each card that follows a sheet shows right now.
	const shown = new Map(
		await Promise.all(
			records
				.filter((card) => card.data && 'sheet' in card.data)
				.map(async (card) => [card.id, await readTable(token, card.data!)] as const)
		)
	);
	const head = {
		artifactId,
		title: stored.title,
		rev: stored.rev,
		url: `${origin}/a/${artifactId}`
	};
	if (format === 'file') {
		const tables = new Map<string, Table>();
		for (const [id, read] of shown) if ('rows' in read) tables.set(id, read.rows);
		return { ...head, file: toDashboardFile(stored.title, records, tables) };
	}
	return {
		...head,
		context: stored.context,
		cards: readDashboard(records).map((card) => ({ ...card, ...(shown.get(card.id) ?? {}) }))
	};
}

async function dashboardEdit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	let names: CardRecord[] = [];
	const edit = await editLive({
		token,
		artifactId,
		kind: 'dashboard',
		baseRev: baseRevOf(args.baseRev, 'dashboard'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		name: (id) => recordName(id, names),
		work: (current) => {
			names = cardsOn(current.records);
			const changes = applyDashboardOps(names, {
				remove: args.remove,
				update: args.update,
				add: args.add,
				order: args.order
			});
			return { put: changes.put.map(toRecord), remove: changes.remove, result: changes.added };
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, note: 'Nothing to change.' };
	return {
		artifactId,
		rev: edit.rev,
		changed: edit.put + edit.removed,
		...(edit.result.length > 0 ? { added: edit.result } : {}),
		url: `${origin}/a/${artifactId}`,
		note: 'Done. People with the dashboard open see it now.'
	};
}

/** Runs a dashboard tool; undefined when `name` is not one. */
function callDashboardTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	if (name === 'dashboard_create') return dashboardCreate(args, token, origin);
	if (name === 'dashboard_read') return dashboardRead(args, token, origin);
	if (name === 'dashboard_edit') return dashboardEdit(args, token, origin);
	return undefined;
}

export const dashboardTools: KindTools = { tools: DASHBOARD_TOOLS, call: callDashboardTool };
