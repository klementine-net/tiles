import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { memberArtifact } from './lib/access';
import { requireMember } from './lib/auth';
import { fail } from './lib/errors';
import { artifactKind } from './schema';

/**
 * Pinned tiles: the ones a person keeps in the rail, in the order they pinned them. Each
 * person their own; a tile in the trash leaves the rail and comes back when it is restored.
 */

/** The caller's pinned tiles in a workspace, oldest pin first. */
export const list = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.array(v.object({ id: v.id('artifacts'), kind: artifactKind, title: v.string() })),
	handler: async (ctx, { workspaceId }) => {
		const { user } = await requireMember(ctx, workspaceId);
		const pins = await ctx.db
			.query('pins')
			.withIndex('by_user_and_workspace', (q) =>
				q.eq('userId', user._id).eq('workspaceId', workspaceId)
			)
			.take(LIMITS.pins);
		const tiles = [];
		for (const pin of pins.sort((a, b) => a.createdAt - b.createdAt)) {
			const artifact = await ctx.db.get('artifacts', pin.artifactId);
			if (artifact?.status === 'active') {
				tiles.push({ id: artifact._id, kind: artifact.kind, title: artifact.title });
			}
		}
		return tiles;
	}
});

/** Pins a tile to the caller's rail, or takes it off. Doing it twice changes nothing. */
export const set = mutation({
	args: { artifactId: v.string(), pinned: v.boolean() },
	returns: v.null(),
	handler: async (ctx, { artifactId, pinned }) => {
		const { artifact, user } = await memberArtifact(ctx, artifactId);
		const existing = await ctx.db
			.query('pins')
			.withIndex('by_user_and_artifact', (q) =>
				q.eq('userId', user._id).eq('artifactId', artifact._id)
			)
			.first();
		if (!pinned) {
			if (existing) await ctx.db.delete('pins', existing._id);
			return null;
		}
		if (existing) return null;
		if (artifact.status !== 'active') {
			throw fail('pin_not_allowed', 'Only a working tile can be pinned, not a template.');
		}
		const count = await ctx.db
			.query('pins')
			.withIndex('by_user_and_workspace', (q) =>
				q.eq('userId', user._id).eq('workspaceId', artifact.workspaceId)
			)
			.take(LIMITS.pins);
		if (count.length >= LIMITS.pins) {
			throw fail('pins_full', `At most ${LIMITS.pins} pinned tiles.`);
		}
		await ctx.db.insert('pins', {
			workspaceId: artifact.workspaceId,
			userId: user._id,
			artifactId: artifact._id,
			createdAt: Date.now()
		});
		return null;
	}
});
