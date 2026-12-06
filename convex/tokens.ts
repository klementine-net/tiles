import { v } from 'convex/values';
import { LIMITS } from '../src/lib/errors';
import { mutation, query } from './_generated/server';
import { requireMember } from './lib/auth';
import { fail } from './lib/errors';
import { sha256hex } from './lib/hash';

/**
 * A workspace's live agent tokens (revoked ones are left out), oldest first. `mine`: the caller
 * made it, so it is their own agent's.
 */
export const list = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.array(
		v.object({
			id: v.id('tokens'),
			name: v.string(),
			createdAt: v.number(),
			lastUsedAt: v.optional(v.number()),
			mine: v.boolean()
		})
	),
	handler: async (ctx, { workspaceId }) => {
		const { user } = await requireMember(ctx, workspaceId);
		const rows = await ctx.db
			.query('tokens')
			.withIndex('by_workspace', (q) => q.eq('workspaceId', workspaceId))
			.take(200);
		return rows
			.filter((t) => !t.revokedAt)
			.map((t) => ({
				id: t._id,
				name: t.name,
				createdAt: t.createdAt,
				lastUsedAt: t.lastUsedAt,
				mine: t.createdBy === user._id
			}));
	}
});

/** The browser generates the token and shows it once; only its hash is kept here. */
export const create = mutation({
	args: { workspaceId: v.id('workspaces'), name: v.string(), token: v.string() },
	returns: v.id('tokens'),
	handler: async (ctx, { workspaceId, name, token }) => {
		const { user } = await requireMember(ctx, workspaceId);
		const label = name.trim();
		if (!label || label.length > LIMITS.tokenName) {
			throw fail('name_invalid', `A name of 1 to ${LIMITS.tokenName} characters.`);
		}
		if (token.length < 32) throw fail('token_too_short', 'Tokens need at least 192 bits.');
		return ctx.db.insert('tokens', {
			workspaceId,
			createdBy: user._id,
			name: label,
			tokenHash: sha256hex(token),
			createdAt: Date.now()
		});
	}
});

/** Any member can revoke any of the workspace's tokens; agents using it stop working at once. */
export const revoke = mutation({
	args: { tokenId: v.id('tokens') },
	returns: v.null(),
	handler: async (ctx, { tokenId }) => {
		const token = await ctx.db.get('tokens', tokenId);
		if (!token || token.revokedAt) throw fail('token_not_found', 'No such token.');
		await requireMember(ctx, token.workspaceId);
		await ctx.db.patch('tokens', tokenId, { revokedAt: Date.now() });
		return null;
	}
});
