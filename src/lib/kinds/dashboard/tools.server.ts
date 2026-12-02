import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { isQuery, QUERY_LIMITS } from '#lib/queries/sql.js';
import { AgentError, convex, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';
import { readTable, type SourceRead } from '#lib/server/tables.js';
import { isLinked, type Table } from '../tables.js';
import { parseDashboardFile, toDashboardFile } from './file.js';
import { CARD_KINDS, DASHBOARD_VERSION, type CardRecord } from './model.js';
import { applyDashboardOps, readDashboard, recordName, startRecords } from './ops.js';
import { dashboardSync } from './sync-rules.js';

/*
 * The agent's tools for a dashboard: make one, read it, change it in place, list the
 * workspace's connections and run a query. An agent works in cards (ops.ts); here they become
 * the dashboard's records, checked on the way. A card that reads a sheet is read out for the
 * agent as it stands right now; a card that runs a query comes with its latest answer. The
 * agent writes a card's SQL; Tiles runs it through the connection, whose token the agent never
 * sees.
 */

const TABLE =
	'A table is a list of rows, each a list of values (a number, text, or null). The first row names the columns; the first column names the rows (months, categories); every other column that holds only numbers is a series.';

const CARD = {
	type: 'object',
	description: `One card. \`kind\`: "stat" (one big number: the latest value of the first series, with the change from the row before), "line" (change over time), "bar" (amounts by category), "table" (the rows as they are) or "text" (a note or a heading, plain text in \`text\`). Every kind but text needs \`data\`, where its numbers come from; a card keeps no numbers of its own. Either { "sheet": "<artifactId of a sheet in this workspace>", "range": "A1:D20" } to follow that sheet live (leave \`range\` out for the whole sheet; to show numbers you have, put them in a sheet with sheet_create first), optionally summed up over the whole range with "aggregate": { "aggregations": [{ "fn": "count"|"sum"|"avg"|"min"|"max", "field": "<column name from the range's first row>", "as": "<output name>" }], "groupBy": ["<column>"], "timeBucket": { "field": "<column of dates like 2026-01-15 or 15.01.2026>", "granularity": "hour"|"day"|"week"|"month"|"quarter"|"year", "as": "<name>" }, "sorters": [{ "field": "<output name>", "order": "asc"|"desc" }], "limit": 10 } (one group column with a time bucket and one aggregation comes out as a row per span and a column per group, ready for a line chart), or { "connection": "<connectionId from dashboard_connections>", "sql": "select …" } to run a query on a database: one statement that reads (SELECT or WITH), run on the server through the connection and again every ${QUERY_LIMITS.refreshMinutes} minutes while the dashboard is open. ${TABLE} A chart shows at most four series; more are added up as „Other“; a query is read cut to 500 rows (the first row and the last ones), so let it sum up and LIMIT.`,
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
			'Read a dashboard as it is right now, people’s changes included. Returns its `rev` and its cards in order, each with its id, kind, title, width and `data`; a card that follows a sheet also comes with the `rows` it shows right now (or an `error` saying why it cannot be read), and with `rowsLeftOut` when the sheet is longer than a card reads: then `rows` are its first row and its newest rows, and a `range` chooses others. A card that runs a query comes with its latest answer: `rows` and `ranAt`, or `error`, and `running` while a run is on its way (`notRunYet` before the first); dashboard_run runs it now. Read before you edit, and pass the `rev` you read as `baseRev`. With format "file" you get the dashboard file.',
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
		name: 'dashboard_connections',
		description:
			'List the workspace’s connections: the databases a card can run a query on, each an MCP server a person added in Settings. Returns each one’s `connectionId`, `name` and the `tool` its queries run with. A card names one as { "connection": "<connectionId>", "sql": "select …" }. Only a person adds or removes a connection.',
		inputSchema: { type: 'object', properties: {} }
	},
	{
		name: 'dashboard_run',
		description:
			'Run a query now and wait for its answer (up to about 30 seconds). Either a card’s: `artifactId` and `cardId`; its answer is kept and everyone with the dashboard open sees it. Or one to try before you put it on a card: `connectionId` and `sql`; nothing is kept. Use the second to learn the database’s tables and columns (for example from information_schema). Returns `rows` (the first row names the columns; at most 500, with `rowsLeftOut` when there were more), `ranAt`, and the `sql` that ran. Refusals say what failed: `query_not_read_only`, `query_failed` (the database’s own words), `query_timeout`, `query_result_too_large`, `query_result_unreadable`, `connection_unreachable`, `connection_token_refused`, `connection_not_mcp`, `query_tool_missing`, `connection_not_found`.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string', description: 'The dashboard, with `cardId`.' },
				cardId: { type: 'string', description: 'The card whose query to run.' },
				connectionId: { type: 'string', description: 'A connection, with `sql`.' },
				sql: { type: 'string', description: 'One statement that reads.' }
			}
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

/** The connections cards (as an agent sent them) name. */
const namedConnections = (cards: unknown[]): string[] => [
	...new Set(
		cards.flatMap((card) => {
			const data = (card as { data?: unknown } | null)?.data;
			return isQuery(data) && typeof data.connection === 'string' ? [data.connection] : [];
		})
	)
];

/** Refuses a connection the cards name that is not the workspace's, before anything is written. */
async function checkConnections(token: string, cards: unknown[]) {
	const named = namedConnections(cards);
	if (named.length === 0) return;
	const missing = await convex().query(api.connections.agentHas, { token, connectionIds: named });
	if (missing.length > 0) {
		throw new AgentError(
			'connection_not_found',
			`No connection ${missing.map((id) => JSON.stringify(id)).join(', ')} in this workspace. dashboard_connections lists them.`,
			404
		);
	}
}

/** Asks for the runs of the queries on these cards; a dashboard open somewhere shows them as they come. */
async function askRuns(token: string, artifactId: Id<'artifacts'>, records: CardRecord[]) {
	const cards = records.filter((card) => isQuery(card.data)).map((card) => card.id);
	if (cards.length === 0) return false;
	await convex().mutation(api.queries.agentRequest, { token, artifactId, cards });
	return true;
}

/** A table as JSON text from the data layer, read back. */
const parsedRows = (json: string | undefined): Table => {
	try {
		return json ? (JSON.parse(json) as Table) : [];
	} catch {
		return [];
	}
};

async function dashboardCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	if (args.cards !== undefined && args.file !== undefined) {
		throw new AgentError('argument_invalid', 'Pass `cards` or `file`, not both.');
	}
	const file = args.file === undefined ? undefined : parseDashboardFile(args.file);
	const records = startRecords(file ? file.cards : (args.cards ?? []));
	await checkConnections(token, records);
	const title = args.title === undefined && file?.title ? file.title : str(args.title, 'title');
	const created = await createLive({
		token,
		kind: 'dashboard',
		title,
		context,
		records: records.map(toRecord),
		schema: DASHBOARD_VERSION
	});
	const running = await askRuns(token, created.artifactId, records);
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		cards: listed(records),
		url: `${origin}/a/${created.artifactId}`,
		note: `Give this URL to the user. Keep artifactId and rev for dashboard_read and dashboard_edit.${running ? ' The cards’ queries are running; dashboard_read shows their answers, dashboard_run waits for one.' : ''}`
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
	// What each card that follows a sheet shows right now, and each query's latest answer.
	const answers = records.some((card) => isQuery(card.data))
		? new Map(
				(await convex().query(api.queries.agentResults, { token, artifactId })).map((r) => [
					r.card,
					r.answer
				])
			)
		: new Map();
	const shown = new Map<string, SourceRead | Record<string, unknown>>(
		await Promise.all(
			records.flatMap((card) => {
				const data = card.data;
				if (isLinked(data)) {
					return [(async () => [card.id, await readTable(token, data)] as const)()];
				}
				if (!isQuery(data)) return [];
				const answer = answers.get(card.id);
				// An answer for other SQL than the card's is not this card's answer.
				const own = answer && answer.sql === data.sql && answer.connectionId === data.connection;
				const read: Record<string, unknown> = !own
					? { notRunYet: true }
					: {
							...(answer.error ? { error: answer.error } : {}),
							...(answer.rows !== undefined ? { rows: parsedRows(answer.rows) } : {}),
							...(answer.cut ? { rowsLeftOut: answer.cut } : {}),
							...(answer.ranAt ? { ranAt: new Date(answer.ranAt).toISOString() } : {}),
							...(answer.running ? { running: true } : {}),
							...(answer.ranAt === undefined && !answer.running ? { notRunYet: true } : {})
						};
				return [Promise.resolve([card.id, read] as const)];
			})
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
		for (const [id, read] of shown) if ('rows' in read) tables.set(id, read.rows as Table);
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
	const sent = [args.add, args.update].flatMap((list) => (Array.isArray(list) ? list : []));
	await checkConnections(token, sent);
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
			return { put: changes.put.map(toRecord), remove: changes.remove, result: changes };
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, note: 'Nothing to change.' };
	// The cards whose query is new or changed run it now.
	const before = new Map(names.map((card) => [card.id, card]));
	const asked = edit.result.put.filter((card) => {
		const was = before.get(card.id)?.data;
		return isQuery(card.data) && JSON.stringify(was) !== JSON.stringify(card.data);
	});
	const running = await askRuns(token, artifactId, asked);
	return {
		artifactId,
		rev: edit.rev,
		changed: edit.put + edit.removed,
		...(edit.result.added.length > 0 ? { added: edit.result.added } : {}),
		url: `${origin}/a/${artifactId}`,
		note: `Done. People with the dashboard open see it now.${running ? ' The new queries are running; dashboard_read shows their answers, dashboard_run waits for one.' : ''}`
	};
}

async function dashboardConnections(token: string) {
	const connections = await convex().query(api.connections.agentList, { token });
	return {
		connections,
		note:
			connections.length === 0
				? 'This workspace has no connection yet. A person adds one in Settings, Connections: a database’s MCP server and its token.'
				: 'Name one on a card as { "connection": "<connectionId>", "sql": "select …" }.'
	};
}

async function dashboardRun(args: Record<string, unknown>, token: string) {
	const card = args.artifactId !== undefined || args.cardId !== undefined;
	const tried = args.connectionId !== undefined || args.sql !== undefined;
	if (card === tried) {
		throw new AgentError(
			'argument_invalid',
			'Pass `artifactId` and `cardId` to run a card’s query, or `connectionId` and `sql` to try one.'
		);
	}
	const ran = card
		? await convex().action(api.queries.agentRun, {
				token,
				artifactId: str(args.artifactId, 'artifactId') as Id<'artifacts'>,
				card: str(args.cardId, 'cardId')
			})
		: await convex().action(api.queries.agentRun, {
				token,
				connection: str(args.connectionId, 'connectionId'),
				sql: str(args.sql, 'sql')
			});
	return {
		rows: parsedRows(ran.rows),
		...(ran.cut > 0 ? { rowsLeftOut: ran.cut } : {}),
		ranAt: new Date(ran.ranAt).toISOString(),
		sql: ran.sql,
		note: card
			? 'Kept for the card: people with the dashboard open see it now.'
			: 'Nothing was kept.'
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
	if (name === 'dashboard_connections') return dashboardConnections(token);
	if (name === 'dashboard_run') return dashboardRun(args, token);
	return undefined;
}

export const dashboardTools: KindTools = { tools: DASHBOARD_TOOLS, call: callDashboardTool };
