import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, type MutationCtx } from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { dropUse } from './lib/pictures';

/**
 * Deleting for good: what leaves the trash for ever, by hand (artifacts.deleteForGood,
 * artifacts.emptyTrash) or after `LIMITS.trashDays` (the cron in crons.ts). The artifact's
 * row goes at once, so it is gone from every list; what hangs off it (records, notes,
 * versions, its history, pins, its words for search, its cards' query answers, …) follows step by step. Every step is safe to run
 * again: it deletes what is still there.
 */

/** Rows deleted per step, per table; a version's parts are big rows, so fewer of them. */
const STEP = 200;
const PART_STEP = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Deletes the artifact's row now and schedules the rest. */
export async function deleteArtifact(ctx: MutationCtx, artifact: Doc<'artifacts'>) {
	await ctx.db.delete('artifacts', artifact._id);
	await ctx.scheduler.runAfter(0, internal.purge.children, { artifactId: artifact._id });
}

/** Everything that hangs off an artifact, table by table, with the index that finds it. */
async function nextChildren(ctx: MutationCtx, artifactId: Id<'artifacts'>) {
	return {
		records: await ctx.db
			.query('records')
			.withIndex('by_artifact_and_record', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		removals: await ctx.db
			.query('removals')
			.withIndex('by_artifact_and_rev', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		notes: await ctx.db
			.query('notes')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		versions: await ctx.db
			.query('versions')
			.withIndex('by_artifact_and_n', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		heads: await ctx.db
			.query('heads')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		presenceRooms: await ctx.db
			.query('presenceRooms')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		presenceHues: await ctx.db
			.query('presenceHues')
			.withIndex('by_artifact_and_user', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		pins: await ctx.db
			.query('pins')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		queryResults: await ctx.db
			.query('queryResults')
			.withIndex('by_artifact_and_card', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		searchTexts: await ctx.db
			.query('searchTexts')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		snapshots: await ctx.db
			.query('snapshots')
			.withIndex('by_artifact_and_state_and_taken_at', (q) => q.eq('artifactId', artifactId))
			.take(STEP),
		snapshotParts: await ctx.db
			.query('snapshotParts')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(PART_STEP)
	};
}

/** Deletes the next rows that hang off a deleted artifact; schedules itself until none are left. */
export const children = internalMutation({
	args: { artifactId: v.id('artifacts') },
	returns: v.null(),
	handler: async (ctx, { artifactId }) => {
		const found = await nextChildren(ctx, artifactId);
		let more = false;
		// A picture no tile names any more goes with the next clean-up (pictures.ts).
		const uses = await ctx.db
			.query('pictureUses')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.take(STEP);
		for (const use of uses) await dropUse(ctx, use);
		if (uses.length === STEP) more = true;
		for (const [table, rows] of Object.entries(found) as [
			keyof typeof found,
			{ _id: Id<keyof typeof found> }[]
		][]) {
			for (const row of rows) await ctx.db.delete(table, row._id as never);
			if (rows.length === (table === 'snapshotParts' ? PART_STEP : STEP)) more = true;
		}
		if (more) await ctx.scheduler.runAfter(0, internal.purge.children, { artifactId });
		return null;
	}
});

/** Empties a workspace's trash, step by step (artifacts.emptyTrash starts it). */
export const emptyStep = internalMutation({
	args: { workspaceId: v.id('workspaces') },
	returns: v.null(),
	handler: async (ctx, { workspaceId }) => {
		const rows = await ctx.db
			.query('artifacts')
			.withIndex('by_workspace_and_status_and_updated_at', (q) =>
				q.eq('workspaceId', workspaceId).eq('status', 'trash')
			)
			.take(STEP);
		for (const artifact of rows) await deleteArtifact(ctx, artifact);
		if (rows.length === STEP) {
			await ctx.scheduler.runAfter(0, internal.purge.emptyStep, { workspaceId });
		}
		return null;
	}
});

/** Deletes what has been in the trash longer than `LIMITS.trashDays`, in every workspace. */
export const expired = internalMutation({
	args: {},
	returns: v.null(),
	handler: async (ctx) => {
		const before = Date.now() - LIMITS.trashDays * DAY_MS;
		const rows = await ctx.db
			.query('artifacts')
			// A row without a date (none should exist) sorts first: it is never taken for expired.
			.withIndex('by_status_and_trashed_at', (q) =>
				q.eq('status', 'trash').gt('trashedAt', 0).lt('trashedAt', before)
			)
			.take(STEP);
		for (const artifact of rows) await deleteArtifact(ctx, artifact);
		if (rows.length === STEP) await ctx.scheduler.runAfter(0, internal.purge.expired, {});
		return null;
	}
});
