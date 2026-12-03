import { ArtifactError } from '../live/error.ts';
import type { TableRead } from '../kinds/tables.ts';
import { readAnswer } from './answer.ts';
import { McpSession, type McpTool } from './mcp.ts';
import { QUERY_LIMITS } from './sql.ts';

/*
 * Running a query through a connection: the server's address and token, the tool that runs
 * SQL there and the name of the tool's argument that takes it (database MCP servers name both
 * differently: `query` with `sql`, `execute_sql` with `query`, `run_sql`, `read_query`). When a
 * connection is added, its tools are listed and the ones that can take SQL are offered, the
 * likeliest first.
 */

/** A connection as a query needs it. The token never leaves the server side. */
export type Connection = { url: string; token?: string; tool: string; argument: string };

/** A tool that can run a query: its name, the argument that takes the SQL, and its own words. */
export type QueryTool = { name: string; argument: string; description?: string };

const SQL_ARGUMENTS = ['sql', 'query', 'statement', 'sql_query', 'query_sql', 'command'];

/** Words in the name of a tool that takes SQL and says something about it instead of running it. */
const ABOUT_A_QUERY =
	/^(explain|plan|plans|analyze|analyse|validate|check|optimize|optimise|format|lint|estimate|cost)$/;

/** A tool's name as its words: `get_query_plan`, `explain-query` and `runQuery` alike. */
const wordsOf = (name: string) =>
	name
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/);

/**
 * The tools that run SQL: a text argument named like SQL, or the one text argument a tool needs
 * when that argument is said to be SQL or a query; and nothing else it needs. A tool that takes
 * SQL and answers with something about it (its plan) is none. A tool whose server says it
 * changes things (`readOnlyHint: false`) still counts: many servers run every statement through
 * one tool, and what Tiles sends is checked (sql.ts). The likeliest come first: a name about
 * reading or querying, then one about SQL.
 */
export function queryTools(tools: McpTool[]): QueryTool[] {
	const found: (QueryTool & { score: number })[] = [];
	for (const tool of tools) {
		if (wordsOf(tool.name).some((word) => ABOUT_A_QUERY.test(word))) continue;
		const properties = tool.inputSchema?.properties ?? {};
		const required = Array.isArray(tool.inputSchema?.required)
			? (tool.inputSchema!.required as unknown[]).filter((r) => typeof r === 'string')
			: [];
		const texts = Object.entries(properties)
			.filter(([, schema]) => schema?.type === 'string' || schema?.type === undefined)
			.map(([name]) => name);
		const named = SQL_ARGUMENTS.find((name) => texts.includes(name));
		// One text argument it needs, said to be SQL or a query (by the tool's name, when the server
		// says nothing about the argument). Not by the tool's own description: on a database's
		// server nearly every tool speaks of SQL there, also one that takes a table's name.
		const needed = required.length === 1 ? (required[0] as string) : undefined;
		const said = needed === undefined ? undefined : properties[needed]?.description;
		const about = typeof said === 'string' && said.trim() ? said : tool.name;
		const only =
			needed !== undefined && texts.includes(needed) && /sql|query/i.test(`${needed} ${about}`)
				? needed
				: undefined;
		const argument = named ?? only;
		// Another argument it needs could not be given: a query passes only its SQL.
		if (!argument || required.some((name) => name !== argument)) continue;
		const name = tool.name.toLowerCase();
		const score =
			(/read|select|query/.test(name) ? 4 : 0) +
			(/sql/.test(name) ? 2 : 0) +
			(tool.annotations?.readOnlyHint === true ? 1 : 0) -
			(/write|insert|update|delete|create|drop|alter/.test(name) ? 3 : 0);
		found.push({
			name: tool.name,
			argument,
			description:
				typeof tool.description === 'string' ? tool.description.slice(0, 300) : undefined,
			score
		});
	}
	return found
		.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
		.map(({ name, argument, description }) => ({ name, argument, description }));
}

/** How a run reaches the server: the fetch and the time it may take (a test hands in its own). */
export type RunOptions = { fetch?: typeof fetch; timeoutMs?: number };

/** The session options for a connection. */
const sessionOf = (c: { url: string; token?: string }, o: RunOptions) =>
	new McpSession({
		url: c.url,
		token: c.token,
		timeoutMs: o.timeoutMs ?? QUERY_LIMITS.timeoutMs,
		maxBytes: QUERY_LIMITS.answerBytes,
		...(o.fetch ? { fetch: o.fetch } : {})
	});

/**
 * A server as a new connection meets it: its tools that can run a query, the likeliest first.
 * Throws `connection_no_query_tool` when none can, and the connection's codes when it is not
 * reached (mcp.ts).
 */
export async function probe(
	c: { url: string; token?: string },
	o: RunOptions = {}
): Promise<QueryTool[]> {
	const session = sessionOf(c, o);
	try {
		await session.open();
		const tools = queryTools(await session.tools());
		if (tools.length === 0) {
			throw new ArtifactError(
				'connection_no_query_tool',
				'The server has no tool that takes SQL as its one argument.'
			);
		}
		return tools;
	} finally {
		await session.close();
	}
}

/**
 * Runs `sql` (already checked: sql.ts) through the connection's tool and reads the answer as a
 * table. The tool must be among the server's tools now (`query_tool_missing` if it is gone).
 */
export async function runQuery(c: Connection, sql: string, o: RunOptions = {}): Promise<TableRead> {
	const session = sessionOf(c, o);
	try {
		await session.open();
		const tools = await session.tools();
		if (!tools.some((tool) => tool.name === c.tool)) {
			throw new ArtifactError(
				'query_tool_missing',
				`The server no longer has the tool „${c.tool}“ this connection runs queries with.`
			);
		}
		return readAnswer(await session.call(c.tool, { [c.argument]: sql }));
	} finally {
		await session.close();
	}
}
