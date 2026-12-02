import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { action, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { checkAddress, shownAddress } from '../src/lib/queries/address';
import { probe, type QueryTool } from '../src/lib/queries/run';
import { connectionIn, connectionManager, connectionUser, managedConnection } from './lib/access';
import { requireToken } from './lib/auth';
import { convexError, fail } from './lib/errors';

/**
 * A workspace's connections to a database's MCP server, which a dashboard card runs its query
 * through (queries.ts). A person adds one in Settings with the server's address and a token;
 * Tiles lists the server's tools then and runs queries with the likeliest one, which can be
 * changed. The token is kept here for the runs and never handed out again: no function a
 * browser or an agent calls returns it. Who may see and use them (`connectionUser`) and who may
 * add, change or remove one (`connectionManager`) are decided in lib/access.ts. Agents list
 * them (`agentList`) and cannot add one.
 */

const tool = v.object({
	name: v.string(),
	argument: v.string(),
	description: v.optional(v.string())
});

/** A connection as the workspace sees it: never its token, and its address without a query string. */
const shown = v.object({
	id: v.id('connections'),
	name: v.string(),
	address: v.string(),
	tool: v.string(),
	tools: v.array(v.object({ name: v.string(), description: v.optional(v.string()) })),
	createdAt: v.number()
});

/** The workspace's connections, oldest first (a workspace has at most `LIMITS.connections`). */
export const list = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.array(shown),
	handler: async (ctx, { workspaceId }) => {
		await connectionUser(ctx, workspaceId);
		const rows = await ctx.db
			.query('connections')
			.withIndex('by_workspace', (q) => q.eq('workspaceId', workspaceId))
			.take(LIMITS.connections);
		return rows.map((c) => ({
			id: c._id,
			name: c.name,
			address: shownAddress(c.url),
			tool: c.tool,
			tools: c.tools.map(({ name, description }) => ({ name, description })),
			createdAt: c.createdAt
		}));
	}
});

/** Fails unless the caller may manage the workspace's connections (an action's check). */
export const mayManage = internalQuery({
	args: { workspaceId: v.id('workspaces') },
	returns: v.null(),
	handler: async (ctx, { workspaceId }) => {
		await connectionManager(ctx, workspaceId);
		return null;
	}
});

/**
 * Adds a connection: the server is reached with the token and its tools are listed first, so
 * a connection that cannot run a query is never kept. Refusals: `name_invalid`,
 * `connection_url_invalid`, `connections_full`, the codes of a server that is not reached
 * (`connection_unreachable`, `connection_token_refused`, `connection_not_mcp`) and
 * `connection_no_query_tool`.
 */
export const add = action({
	args: {
		workspaceId: v.id('workspaces'),
		name: v.string(),
		url: v.string(),
		token: v.string()
	},
	returns: v.id('connections'),
	handler: async (ctx, args): Promise<Id<'connections'>> => {
		await ctx.runQuery(internal.connections.mayManage, { workspaceId: args.workspaceId });
		const name = args.name.trim();
		if (!name || name.length > LIMITS.connectionName) {
			throw fail('name_invalid', `A name of 1 to ${LIMITS.connectionName} characters.`);
		}
		const token = args.token.trim();
		if (token.length > LIMITS.connectionToken) {
			throw fail('argument_invalid', `A token is at most ${LIMITS.connectionToken} characters.`);
		}
		let url: string;
		let tools: QueryTool[];
		try {
			url = checkAddress(args.url);
			tools = await probe({ url, token: token || undefined });
		} catch (e) {
			throw convexError(e);
		}
		return await ctx.runMutation(internal.connections.insert, {
			workspaceId: args.workspaceId,
			name,
			url,
			token: token || undefined,
			tools
		});
	}
});

export const insert = internalMutation({
	args: {
		workspaceId: v.id('workspaces'),
		name: v.string(),
		url: v.string(),
		token: v.optional(v.string()),
		tools: v.array(tool)
	},
	returns: v.id('connections'),
	handler: async (ctx, { workspaceId, name, url, token, tools }) => {
		const { user } = await connectionManager(ctx, workspaceId);
		const existing = await ctx.db
			.query('connections')
			.withIndex('by_workspace', (q) => q.eq('workspaceId', workspaceId))
			.take(LIMITS.connections);
		if (existing.length >= LIMITS.connections) {
			throw fail(
				'connections_full',
				`A workspace keeps at most ${LIMITS.connections} connections. Remove one first.`
			);
		}
		const [first] = tools;
		return ctx.db.insert('connections', {
			workspaceId,
			name,
			url,
			token,
			tool: first.name,
			argument: first.argument,
			tools,
			createdBy: user._id,
			createdAt: Date.now()
		});
	}
});

/** Runs the connection's queries with another of the tools the server listed. */
export const setTool = mutation({
	args: { connectionId: v.string(), tool: v.string() },
	returns: v.null(),
	handler: async (ctx, args) => {
		const { connection } = await managedConnection(ctx, args.connectionId);
		const chosen = connection.tools.find((t) => t.name === args.tool);
		if (!chosen) {
			throw fail('query_tool_missing', `The server listed no tool „${args.tool}“ that takes SQL.`);
		}
		await ctx.db.patch('connections', connection._id, {
			tool: chosen.name,
			argument: chosen.argument
		});
		return null;
	}
});

/**
 * Removes a connection. The answers its cards keep go with it, so every card that runs through
 * it says so at once (`connection_not_found`), and the others carry on.
 */
export const remove = mutation({
	args: { connectionId: v.string() },
	returns: v.null(),
	handler: async (ctx, { connectionId }) => {
		const { connection } = await managedConnection(ctx, connectionId);
		await ctx.db.delete('connections', connection._id);
		const answers = await ctx.db
			.query('queryResults')
			.withIndex('by_connection', (q) => q.eq('connectionId', connection._id))
			.take(500);
		for (const answer of answers) {
			await ctx.db.patch('queryResults', answer._id, {
				runningSince: undefined,
				ranAt: Date.now(),
				rows: undefined,
				cut: undefined,
				error: {
					code: 'connection_not_found',
					detail: 'The connection this card runs through was removed.'
				}
			});
		}
		return null;
	}
});

/** The token's workspace's connections, for an agent: what a card's query can name. */
export const agentList = query({
	args: { token: v.string() },
	returns: v.array(
		v.object({ connectionId: v.id('connections'), name: v.string(), tool: v.string() })
	),
	handler: async (ctx, { token }) => {
		const tok = await requireToken(ctx, token);
		const rows = await ctx.db
			.query('connections')
			.withIndex('by_workspace', (q) => q.eq('workspaceId', tok.workspaceId))
			.take(LIMITS.connections);
		return rows.map((c) => ({ connectionId: c._id, name: c.name, tool: c.tool }));
	}
});

/** Whether a connection is the token's workspace's (an agent's edit names only those). */
export const agentHas = query({
	args: { token: v.string(), connectionIds: v.array(v.string()) },
	returns: v.array(v.string()),
	handler: async (ctx, { token, connectionIds }) => {
		const tok = await requireToken(ctx, token);
		const missing: string[] = [];
		for (const id of connectionIds.slice(0, 100)) {
			await connectionIn(ctx, tok.workspaceId, id).catch(() => missing.push(id));
		}
		return missing;
	}
});
