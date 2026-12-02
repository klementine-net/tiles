import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import {
	action,
	internalAction,
	internalMutation,
	internalQuery,
	mutation,
	query,
	type MutationCtx,
	type QueryCtx
} from './_generated/server';
import { DASHBOARD_LIMITS, checkRecord } from '../src/lib/kinds/dashboard/model';
import { ArtifactError } from '../src/lib/live/error';
import { runQuery } from '../src/lib/queries/run';
import { checkSql, isQuery, QUERY_LIMITS, type QuerySource } from '../src/lib/queries/sql';
import { connectionIn, memberArtifact, tokenArtifact } from './lib/access';
import { requireToken } from './lib/auth';
import { convexError, fail } from './lib/errors';
import { requireLive } from './lib/live';

/**
 * The queries a dashboard's cards run through a connection (connections.ts), and their latest
 * answers. A run is asked for by the card's screen (when the card shows a query it has no
 * answer to, when its answer is older than `QUERY_LIMITS.refreshMinutes`, and when a person
 * asks for it), by an agent, or by an agent's edit; the SQL that runs is always the one in the
 * card's record as it is kept, never one the asker hands in. It runs in an action, here on the
 * data layer's side, because the connection's token is kept here and goes nowhere else; the
 * answer is kept apart from the card (`queryResults`), so a run never changes the dashboard.
 */

/** A run that has not finished after this long is taken for lost, and may be asked for again. */
const LOST_MS = QUERY_LIMITS.timeoutMs * 3;

const answer = v.object({
	connectionId: v.string(),
	sql: v.string(),
	running: v.boolean(),
	ranAt: v.optional(v.number()),
	/** The table as JSON text (src/lib/kinds/tables.ts). */
	rows: v.optional(v.string()),
	cut: v.optional(v.number()),
	error: v.optional(v.object({ code: v.string(), detail: v.string() }))
});

const answerOf = (row: Doc<'queryResults'>) => ({
	connectionId: row.connectionId,
	sql: row.sql,
	running: row.runningSince !== undefined,
	ranAt: row.ranAt,
	rows: row.rows,
	cut: row.cut,
	error: row.error
});

async function resultOf(ctx: QueryCtx, artifactId: Id<'artifacts'>, cardId: string) {
	return ctx.db
		.query('queryResults')
		.withIndex('by_artifact_and_card', (q) => q.eq('artifactId', artifactId).eq('cardId', cardId))
		.unique();
}

/** A dashboard card's query as its record keeps it; refusals for a card that is gone or reads no query. */
async function queryOfCard(
	ctx: QueryCtx,
	artifact: Doc<'artifacts'>,
	cardId: string
): Promise<QuerySource> {
	requireLive(artifact, 'dashboard');
	const row = await ctx.db
		.query('records')
		.withIndex('by_artifact_and_record', (q) =>
			q.eq('artifactId', artifact._id).eq('recordId', cardId)
		)
		.unique();
	if (!row) throw fail('card_not_found', `No card ${cardId} on this dashboard.`);
	let data: unknown;
	try {
		data = checkRecord(JSON.parse(row.json)).data;
	} catch {
		throw fail('card_not_found', `Card ${cardId} cannot be read.`);
	}
	if (!isQuery(data)) throw fail('argument_invalid', `Card ${cardId} does not run a query.`);
	return data;
}

/**
 * Asks for a run of the card's query, unless one is on its way or (`force` aside) the answer
 * is still fresh: however many screens ask, one run at a time. A query that changed starts with no answer: the old one was for other SQL.
 * Answers what happens: `running`, or `fresh` (nothing to do).
 */
async function ask(
	ctx: MutationCtx,
	artifact: Doc<'artifacts'>,
	cardId: string,
	source: QuerySource,
	force: boolean
): Promise<'running' | 'fresh'> {
	const now = Date.now();
	const row = await resultOf(ctx, artifact._id, cardId);
	const same = row && row.connectionId === source.connection && row.sql === source.sql;
	if (same && row.runningSince !== undefined && now - row.runningSince < LOST_MS) return 'running';
	// Asked for now (a person's Run again or Try again, an agent's run), it runs; else only when due.
	if (same && row.ranAt !== undefined && !force) {
		if (now - row.ranAt < QUERY_LIMITS.refreshMinutes * 60_000) return 'fresh';
	}
	let resultId: Id<'queryResults'>;
	if (!row) {
		resultId = await ctx.db.insert('queryResults', {
			workspaceId: artifact.workspaceId,
			artifactId: artifact._id,
			cardId,
			connectionId: source.connection,
			sql: source.sql,
			runningSince: now
		});
	} else {
		resultId = row._id;
		await ctx.db.patch(
			'queryResults',
			row._id,
			same
				? { runningSince: now }
				: {
						connectionId: source.connection,
						sql: source.sql,
						runningSince: now,
						ranAt: undefined,
						rows: undefined,
						cut: undefined,
						error: undefined
					}
		);
	}
	await ctx.scheduler.runAfter(0, internal.queries.run, {
		resultId,
		connectionId: source.connection,
		sql: source.sql
	});
	return 'running';
}

/** The latest answer to a card's query, for a member; null before its first run. */
export const result = query({
	args: { artifactId: v.string(), card: v.string() },
	returns: v.union(answer, v.null()),
	handler: async (ctx, { artifactId, card }) => {
		const { artifact } = await memberArtifact(ctx, artifactId);
		const row = await resultOf(ctx, artifact._id, card);
		return row ? answerOf(row) : null;
	}
});

/**
 * A member's screen asks for a run of a card's query. `connection` and `sql` are the query as
 * the screen shows it: when the kept card does not say that yet (the card or the screen's
 * change of it is still on its way), nothing runs and the answer is `behind`, so the screen
 * asks again a moment later.
 */
export const request = mutation({
	args: {
		artifactId: v.string(),
		card: v.string(),
		connection: v.string(),
		sql: v.string(),
		force: v.optional(v.boolean())
	},
	returns: v.union(v.literal('running'), v.literal('fresh'), v.literal('behind')),
	handler: async (ctx, args) => {
		const { artifact } = await memberArtifact(ctx, args.artifactId);
		// A card the server does not have yet, or not with this query, is on its way from the screen.
		const source = await queryOfCard(ctx, artifact, args.card).catch(() => undefined);
		if (!source || source.connection !== args.connection || source.sql !== args.sql) {
			return 'behind';
		}
		return ask(ctx, artifact, args.card, source, args.force ?? false);
	}
});

/** What a run needs: the connection with its token, if the row still asks for this query. */
export const job = internalQuery({
	args: { resultId: v.id('queryResults'), connectionId: v.string(), sql: v.string() },
	returns: v.union(
		v.object({
			connection: v.object({
				url: v.string(),
				token: v.optional(v.string()),
				tool: v.string(),
				argument: v.string()
			})
		}),
		v.object({ error: v.object({ code: v.string(), detail: v.string() }) }),
		v.null()
	),
	handler: async (ctx, { resultId, connectionId, sql }) => {
		const row = await ctx.db.get('queryResults', resultId);
		// Asked for other SQL since (that run is on its way), or the card is gone.
		if (!row || row.connectionId !== connectionId || row.sql !== sql) return null;
		try {
			const c = await connectionIn(ctx, row.workspaceId, connectionId);
			return { connection: { url: c.url, token: c.token, tool: c.tool, argument: c.argument } };
		} catch {
			return {
				error: {
					code: 'connection_not_found',
					detail: 'The connection this card runs through is not in the workspace any more.'
				}
			};
		}
	}
});

/** A run's outcome: a table (as JSON text, with how many rows were cut), or a refusal. */
const outcome = v.union(
	v.object({ rows: v.string(), cut: v.number() }),
	v.object({ error: v.object({ code: v.string(), detail: v.string() }) })
);

/** Keeps what a run found, if the row still asks for the query that ran. */
export const finish = internalMutation({
	args: {
		resultId: v.id('queryResults'),
		connectionId: v.string(),
		sql: v.string(),
		outcome
	},
	returns: v.null(),
	handler: async (ctx, { resultId, connectionId, sql, outcome }) => {
		const row = await ctx.db.get('queryResults', resultId);
		if (!row || row.connectionId !== connectionId || row.sql !== sql) return null;
		await ctx.db.patch('queryResults', resultId, {
			runningSince: undefined,
			ranAt: Date.now(),
			...('rows' in outcome
				? { rows: outcome.rows, cut: outcome.cut, error: undefined }
				: { rows: undefined, cut: undefined, error: outcome.error })
		});
		return null;
	}
});

type Outcome = { rows: string; cut: number } | { error: { code: string; detail: string } };

/** The query run through the connection: a table, or the refusal with its code. */
async function execute(
	connection: { url: string; token?: string; tool: string; argument: string },
	sql: string
): Promise<Outcome> {
	try {
		const read = await runQuery(connection, checkSql(sql, 'The query'));
		return { rows: JSON.stringify(read.rows), cut: read.cut };
	} catch (e) {
		if (e instanceof ArtifactError) return { error: { code: e.code, detail: e.message } };
		console.error('[queries]', e);
		return { error: { code: 'internal', detail: 'Something went wrong on our side.' } };
	}
}

/** One run: reads the connection, asks the server, keeps the answer. */
export const run = internalAction({
	args: { resultId: v.id('queryResults'), connectionId: v.string(), sql: v.string() },
	returns: v.null(),
	handler: async (ctx, args) => {
		const work = await ctx.runQuery(internal.queries.job, args);
		if (!work) return null;
		const found: Outcome = work.connection
			? await execute(work.connection, args.sql)
			: { error: work.error! };
		await ctx.runMutation(internal.queries.finish, { ...args, outcome: found });
		return null;
	}
});

/** The answers to every query of a dashboard, for an agent's read. */
export const agentResults = query({
	args: { token: v.string(), artifactId: v.id('artifacts') },
	returns: v.array(v.object({ card: v.string(), answer })),
	handler: async (ctx, { token, artifactId }) => {
		const tok = await requireToken(ctx, token);
		const artifact = await tokenArtifact(ctx, tok, artifactId);
		const rows = await ctx.db
			.query('queryResults')
			.withIndex('by_artifact_and_card', (q) => q.eq('artifactId', artifact._id))
			.take(DASHBOARD_LIMITS.cards * 2);
		return rows.map((row) => ({ card: row.cardId, answer: answerOf(row) }));
	}
});

/** An agent's edit put cards with a query: their runs are asked for (not forced). */
export const agentRequest = mutation({
	args: { token: v.string(), artifactId: v.id('artifacts'), cards: v.array(v.string()) },
	returns: v.null(),
	handler: async (ctx, { token, artifactId, cards }) => {
		const tok = await requireToken(ctx, token);
		const artifact = await tokenArtifact(ctx, tok, artifactId);
		for (const card of cards.slice(0, DASHBOARD_LIMITS.cards)) {
			const source = await queryOfCard(ctx, artifact, card).catch(() => undefined);
			if (source) await ask(ctx, artifact, card, source, false);
		}
		return null;
	}
});

/** Starts an agent's run of a card's query now: the row and what the run needs. */
export const agentStart = internalMutation({
	args: { token: v.string(), artifactId: v.id('artifacts'), card: v.string() },
	returns: v.object({ resultId: v.id('queryResults'), connectionId: v.string(), sql: v.string() }),
	handler: async (ctx, { token, artifactId, card }) => {
		const tok = await requireToken(ctx, token);
		const artifact = await tokenArtifact(ctx, tok, artifactId);
		const source = await queryOfCard(ctx, artifact, card);
		const now = Date.now();
		const row = await resultOf(ctx, artifact._id, card);
		const same = row && row.connectionId === source.connection && row.sql === source.sql;
		const fields = same
			? { runningSince: now }
			: {
					connectionId: source.connection,
					sql: source.sql,
					runningSince: now,
					ranAt: undefined,
					rows: undefined,
					cut: undefined,
					error: undefined
				};
		const resultId = row
			? (await ctx.db.patch('queryResults', row._id, fields), row._id)
			: await ctx.db.insert('queryResults', {
					workspaceId: artifact.workspaceId,
					artifactId: artifact._id,
					cardId: card,
					connectionId: source.connection,
					sql: source.sql,
					runningSince: now
				});
		return { resultId, connectionId: source.connection, sql: source.sql };
	}
});

/** The connection of the token's workspace a query to try runs through, with its token. */
export const agentConnection = internalQuery({
	args: { token: v.string(), connectionId: v.string() },
	returns: v.object({
		url: v.string(),
		token: v.optional(v.string()),
		tool: v.string(),
		argument: v.string()
	}),
	handler: async (ctx, { token, connectionId }) => {
		const tok = await requireToken(ctx, token);
		const c = await connectionIn(ctx, tok.workspaceId, connectionId);
		return { url: c.url, token: c.token, tool: c.tool, argument: c.argument };
	}
});

/**
 * An agent runs a query and waits for the answer: a card's (`artifactId` and `card`; the
 * answer is kept for the card, and everyone looking at the dashboard sees it), or a query to
 * try (`connection` and `sql`; nothing is kept). A refusal is thrown with its code.
 */
export const agentRun = action({
	args: {
		token: v.string(),
		artifactId: v.optional(v.id('artifacts')),
		card: v.optional(v.string()),
		connection: v.optional(v.string()),
		sql: v.optional(v.string())
	},
	returns: v.object({
		rows: v.string(),
		cut: v.number(),
		ranAt: v.number(),
		sql: v.string()
	}),
	handler: async (
		ctx,
		args
	): Promise<{ rows: string; cut: number; ranAt: number; sql: string }> => {
		if (args.artifactId !== undefined && args.card !== undefined) {
			const start = await ctx.runMutation(internal.queries.agentStart, {
				token: args.token,
				artifactId: args.artifactId,
				card: args.card
			});
			const work = await ctx.runQuery(internal.queries.job, start);
			const found: Outcome =
				work === null
					? { error: { code: 'card_not_found', detail: 'The card’s query changed while it ran.' } }
					: work.connection
						? await execute(work.connection, start.sql)
						: { error: work.error! };
			await ctx.runMutation(internal.queries.finish, { ...start, outcome: found });
			if ('error' in found) throw fail(found.error.code as never, found.error.detail);
			return { ...found, ranAt: Date.now(), sql: start.sql };
		}
		if (args.connection !== undefined && args.sql !== undefined) {
			const connection = await ctx.runQuery(internal.queries.agentConnection, {
				token: args.token,
				connectionId: args.connection
			});
			let sql: string;
			try {
				sql = checkSql(args.sql, '`sql`');
			} catch (e) {
				throw convexError(e);
			}
			const found = await execute(connection, sql);
			if ('error' in found) throw fail(found.error.code as never, found.error.detail);
			return { ...found, ranAt: Date.now(), sql };
		}
		throw fail(
			'argument_invalid',
			'Pass `artifactId` and `cardId` to run a card’s query, or `connectionId` and `sql` to try one.'
		);
	}
});
