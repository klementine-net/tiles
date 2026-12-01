import { v } from 'convex/values';
import { query } from './_generated/server';
import { requireMember } from './lib/auth';
import { fail } from './lib/errors';

/**
 * Who is in a workspace, as its members see it: by name, the caller marked. These are the
 * people who have opened the app: a member's row is made when they first arrive
 * (account.ensure), so someone the identity provider has added but who has not signed in yet
 * is not here. No roles: the provider's are not read yet. Bounded: a workspace has tens of
 * members, not thousands.
 */
export const list = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.array(
		v.object({
			userId: v.id('users'),
			name: v.string(),
			email: v.optional(v.string()),
			picture: v.optional(v.string()),
			me: v.boolean(),
			joinedAt: v.number()
		})
	),
	handler: async (ctx, { workspaceId }) => {
		const { user } = await requireMember(ctx, workspaceId);
		const rows = await ctx.db
			.query('members')
			.withIndex('by_workspace_and_user', (q) => q.eq('workspaceId', workspaceId))
			.take(200);
		const members = [];
		for (const row of rows) {
			const person = await ctx.db.get('users', row.userId);
			if (!person) continue;
			members.push({
				userId: person._id,
				name: person.name,
				email: person.email,
				picture: person.picture,
				me: person._id === user._id,
				joinedAt: row.createdAt
			});
		}
		return members.sort((a, b) => a.name.localeCompare(b.name));
	}
});

/**
 * The organisation behind a workspace, for a member of it; null for a workspace of one person.
 * The server's invitation route asks this as the caller before it speaks to the identity
 * provider with its own key: the organisation it acts on is always one the caller is in, never
 * one a request names. Takes the id as a string: it comes from a request.
 */
export const organisation = query({
	args: { workspaceId: v.string() },
	returns: v.object({ orgCode: v.union(v.string(), v.null()) }),
	handler: async (ctx, args) => {
		const workspaceId = ctx.db.normalizeId('workspaces', args.workspaceId);
		if (!workspaceId) throw fail('workspace_not_found', 'No such workspace.');
		await requireMember(ctx, workspaceId);
		const workspace = await ctx.db.get('workspaces', workspaceId);
		return { orgCode: workspace?.kindeOrgCode ?? null };
	}
});
