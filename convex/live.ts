import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
	internalMutation,
	mutation,
	query,
	type MutationCtx,
	type QueryCtx
} from './_generated/server';
import { memberArtifact } from './lib/access';
import {
	actorName,
	changesSince,
	copyRecords,
	liveOf,
	readRecords,
	writeRecords,
	type Live
} from './lib/live';
import { actor, liveKind } from './schema';

/**
 * A live artifact (a board, a sheet), for a member of its workspace: the browser reads it live
 * and writes every change a person makes. The agent's side is in agent.ts; both go through
 * lib/live.ts.
 */

/** The live artifact behind an id from the URL, for the calling person. */
async function memberLive(
	ctx: QueryCtx | MutationCtx,
	id: string
): Promise<Live & { user: Doc<'users'> }> {
	const { artifact, user } = await memberArtifact(ctx, id);
	return { ...(await liveOf(ctx, artifact)), user };
}

/** The artifact's head: its kind, its title and who changed it last. */
export const get = query({
	args: { artifactId: v.string() },
	returns: v.object({
		id: v.id('artifacts'),
		workspaceId: v.id('workspaces'),
		kind: liveKind,
		title: v.string(),
		context: v.optional(v.string()),
		rev: v.number(),
		updatedAt: v.number(),
		changedBy: v.optional(
			v.object({ kind: v.union(v.literal('agent'), v.literal('person')), name: v.string() })
		)
	}),
	handler: async (ctx, { artifactId }) => {
		const { artifact, head } = await memberLive(ctx, artifactId);
		return {
			id: artifact._id,
			workspaceId: artifact.workspaceId,
			kind: artifact.kind,
			title: artifact.title,
			context: artifact.context,
			rev: head.rev,
			updatedAt: head.changedAt,
			changedBy: await actorName(ctx, head.changedBy)
		};
	}
});

/** Every record of the artifact, with the artifact's `rev` they were read at. */
export const records = query({
	args: { artifactId: v.string() },
	returns: v.object({
		rev: v.number(),
		records: v.array(v.object({ id: v.string(), json: v.string(), rev: v.number() }))
	}),
	handler: async (ctx, { artifactId }) => {
		const { artifact, head } = await memberLive(ctx, artifactId);
		return { rev: head.rev, records: await readRecords(ctx, artifact._id) };
	}
});

const storedRecord = v.object({ id: v.string(), json: v.string(), rev: v.number() });

/**
 * What changed after `since` (a `rev` the screen has): the records written since and the ids of
 * those removed since, so a screen that read the artifact once follows it without reading it
 * whole on every change. `reset`: read it whole (`records`) and follow from there.
 */
export const changes = query({
	args: { artifactId: v.string(), since: v.number() },
	returns: v.union(
		v.object({ reset: v.literal(true), rev: v.number() }),
		v.object({
			reset: v.literal(false),
			rev: v.number(),
			changed: v.array(storedRecord),
			removed: v.array(v.string())
		})
	),
	handler: async (ctx, { artifactId, since }) => {
		const { artifact, head } = await memberLive(ctx, artifactId);
		return changesSince(ctx, { artifact, head }, since);
	}
});

/** A person's change: records to write and records to remove. Returns the artifact's new `rev`. */
export const apply = mutation({
	args: {
		artifactId: v.string(),
		put: v.array(v.object({ id: v.string(), json: v.string() })),
		remove: v.array(v.string())
	},
	returns: v.number(),
	handler: async (ctx, { artifactId, put, remove }) => {
		const { user, ...live } = await memberLive(ctx, artifactId);
		return writeRecords(ctx, live, { kind: 'person', userId: user._id }, put, remove);
	}
});

/**
 * The rest of a copy that did not fit one change (artifacts.copy starts it): step after step
 * until every record is across. Stops quietly when either side has gone in the meantime.
 */
export const continueCopy = internalMutation({
	args: { from: v.id('artifacts'), to: v.id('artifacts'), by: actor, after: v.string() },
	returns: v.null(),
	handler: async (ctx, { from, to, by, after }) => {
		const target = await ctx.db.get('artifacts', to);
		if (!target || !(await ctx.db.get('artifacts', from))) return null;
		const next = await copyRecords(ctx, from, await liveOf(ctx, target), by, after);
		if (next !== undefined) {
			await ctx.scheduler.runAfter(0, internal.live.continueCopy, { from, to, by, after: next });
		}
		return null;
	}
});
