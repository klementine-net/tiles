import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { callerIdentity, covers } from './lib/auth';
import { fail } from './lib/errors';

const workspaceRow = v.object({
	id: v.id('workspaces'),
	name: v.string(),
	/** True for a workspace of an organisation: others can be in it. False: this person's own. */
	shared: v.boolean()
});

/**
 * The signed-in person and their workspaces; null until `ensure` has run once. Only the
 * workspaces the caller's token still covers (lib/auth.ts). Bounded: a person is in a handful
 * of workspaces, not hundreds.
 */
export const me = query({
	args: {},
	returns: v.union(
		v.null(),
		v.object({
			userId: v.id('users'),
			name: v.string(),
			picture: v.optional(v.string()),
			/** What the person's agents are told when their edit meets someone's change (`setClash`). */
			clash: v.optional(v.object({ on: v.boolean(), text: v.string() })),
			workspaces: v.array(workspaceRow)
		})
	),
	handler: async (ctx) => {
		const identity = await callerIdentity(ctx);
		if (!identity) return null;
		const user = await ctx.db
			.query('users')
			.withIndex('by_token_identifier', (q) => q.eq('tokenIdentifier', identity.tokenIdentifier))
			.unique();
		if (!user) return null;
		const memberships = await ctx.db
			.query('members')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.take(100);
		const workspaces = [];
		for (const m of memberships) {
			const w = await ctx.db.get('workspaces', m.workspaceId);
			if (w && covers(identity, w)) {
				workspaces.push({ id: w._id, name: w.name, shared: w.kindeOrgCode !== undefined });
			}
		}
		workspaces.sort((a, b) => a.name.localeCompare(b.name));
		return {
			userId: user._id,
			name: user.name,
			picture: user.picture,
			clash: user.clash,
			workspaces
		};
	}
});

/**
 * The name the caller is shown by, everywhere: their faces, their notes, the members. Trimmed,
 * 1 to `LIMITS.personName` characters, else `name_invalid`. Once chosen, it stays over the name
 * the sign-in (or, on one's own computer, the computer) gives.
 */
export const rename = mutation({
	args: { name: v.string() },
	returns: v.null(),
	handler: async (ctx, { name }) => {
		const identity = await callerIdentity(ctx);
		if (!identity) throw fail('unauthenticated', 'Sign in required.');
		const kept = name.trim();
		if (!kept || kept.length > LIMITS.personName) {
			throw fail('name_invalid', `A name of 1 to ${LIMITS.personName} characters.`);
		}
		const user = await ctx.db
			.query('users')
			.withIndex('by_token_identifier', (q) => q.eq('tokenIdentifier', identity.tokenIdentifier))
			.unique();
		if (!user) throw fail('user_unknown', 'Open the app once before you change your name.');
		await ctx.db.patch('users', user._id, { name: kept, nameChosen: true });
		return null;
	}
});

/**
 * What the caller's agents are told when an edit of theirs is refused because someone changed
 * the same thing after they read it (`changed_since_read`, src/lib/server/live.ts). `on` false:
 * they read again and decide for themselves, and the text is kept for later. `on` true: the
 * text goes with the refusal, trimmed, 1 to `LIMITS.clashText` characters, else
 * `clash_text_invalid`. Off with no text is the same as never set.
 */
export const setClash = mutation({
	args: { on: v.boolean(), text: v.string() },
	returns: v.null(),
	handler: async (ctx, { on, text }) => {
		const identity = await callerIdentity(ctx);
		if (!identity) throw fail('unauthenticated', 'Sign in required.');
		const kept = text.trim();
		if (kept.length > LIMITS.clashText || (on && !kept)) {
			throw fail('clash_text_invalid', `Say it in 1 to ${LIMITS.clashText} characters.`);
		}
		const user = await ctx.db
			.query('users')
			.withIndex('by_token_identifier', (q) => q.eq('tokenIdentifier', identity.tokenIdentifier))
			.unique();
		if (!user) throw fail('user_unknown', 'Open the app once before you change a setting.');
		await ctx.db.patch('users', user._id, { clash: { on, text: kept } });
		return null;
	}
});

/**
 * Sets the caller up and brings their workspaces in step with their token. Run on every app
 * start; running it again changes nothing.
 *
 * - The person's row is created or refreshed.
 * - Every organisation the token names has a workspace (made the first time anyone of that
 *   organisation arrives, named after it when the token says its name), and the caller is a
 *   member of it.
 * - An organisation that is no longer in the token: the caller's membership of its workspace
 *   goes. The workspace and everything in it stay for the others.
 * - Whoever is in no workspace after that gets one of their own.
 *
 * The identity provider decides who is in an organisation; nothing here adds anyone to one.
 * Returns the workspace to open when the browser has no other wish, all of them, and the ones
 * this very call made (`started`: the browser gives each its first tile, once).
 */
export const ensure = mutation({
	args: {},
	returns: v.object({
		workspaceId: v.id('workspaces'),
		/** Every workspace the caller is in, the one to open by default first. */
		workspaceIds: v.array(v.id('workspaces')),
		/** The workspaces that did not exist before this call. */
		started: v.array(v.id('workspaces'))
	}),
	handler: async (ctx) => {
		const identity = await callerIdentity(ctx);
		if (!identity) throw fail('unauthenticated', 'Sign in required.');
		const now = Date.now();
		const profile = { name: identity.name, email: identity.email, picture: identity.picture };
		const existing = await ctx.db
			.query('users')
			.withIndex('by_token_identifier', (q) => q.eq('tokenIdentifier', identity.tokenIdentifier))
			.unique();
		let userId: Id<'users'>;
		if (existing) {
			userId = existing._id;
			// A name the person chose in Settings stays; the sign-in's only fills it until then.
			const name = existing.nameChosen ? existing.name : profile.name;
			const changed =
				existing.name !== name ||
				existing.email !== profile.email ||
				existing.picture !== profile.picture;
			if (changed) await ctx.db.patch('users', userId, { ...profile, name });
		} else {
			userId = await ctx.db.insert('users', {
				tokenIdentifier: identity.tokenIdentifier,
				...profile,
				createdAt: now
			});
		}

		const memberships = await ctx.db
			.query('members')
			.withIndex('by_user', (q) => q.eq('userId', userId))
			.take(100);
		const memberOf = new Set(memberships.map((m) => m.workspaceId));
		/** The workspaces the caller is in after this run: organisations first. */
		const open: Id<'workspaces'>[] = [];
		const started: Id<'workspaces'>[] = [];

		for (const org of identity.orgs ?? []) {
			const workspace = await ctx.db
				.query('workspaces')
				.withIndex('by_kinde_org_code', (q) => q.eq('kindeOrgCode', org.code))
				.unique();
			let workspaceId: Id<'workspaces'>;
			if (workspace) {
				workspaceId = workspace._id;
				// The organisation was renamed at the provider: the workspace follows.
				if (org.name && workspace.name !== org.name) {
					await ctx.db.patch('workspaces', workspaceId, { name: org.name });
				}
			} else {
				workspaceId = await ctx.db.insert('workspaces', {
					name: org.name ?? identity.name,
					plan: 'free',
					kindeOrgCode: org.code,
					createdAt: now
				});
				started.push(workspaceId);
			}
			if (!memberOf.has(workspaceId)) {
				await ctx.db.insert('members', {
					workspaceId,
					userId,
					// Not the provider's role: only who was here first. Nothing reads it yet.
					role: workspace ? 'member' : 'owner',
					createdAt: now
				});
			}
			open.push(workspaceId);
		}

		for (const membership of memberships) {
			if (open.includes(membership.workspaceId)) continue;
			const workspace = await ctx.db.get('workspaces', membership.workspaceId);
			if (workspace && covers(identity, workspace)) {
				open.push(workspace._id);
			} else {
				// Its organisation left the token (or the workspace is gone): the caller is out.
				await ctx.db.delete('members', membership._id);
			}
		}

		if (open.length === 0) {
			const workspaceId = await ctx.db.insert('workspaces', {
				name: identity.name,
				plan: 'free',
				createdAt: now
			});
			await ctx.db.insert('members', { workspaceId, userId, role: 'owner', createdAt: now });
			open.push(workspaceId);
			started.push(workspaceId);
		}
		return { workspaceId: open[0], workspaceIds: open, started };
	}
});
