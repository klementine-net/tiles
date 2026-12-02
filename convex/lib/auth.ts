import type { Doc, Id } from '../_generated/dataModel';
import { env, type MutationCtx, type QueryCtx } from '../_generated/server';
import { fail } from './errors';
import { sha256hex } from './hash';

/** An organisation the identity provider says the caller is in. */
export type Org = { code: string; name?: string };

export type Identity = {
	tokenIdentifier: string;
	name: string;
	email?: string;
	picture?: string;
	/**
	 * The organisations the caller's token names, by code (see `orgsOf`). Null for the local
	 * dev user, who has no token: their workspaces are the ones they have a row in.
	 */
	orgs: Org[] | null;
};

/** One token names at most this many organisations to us; the rest are left out. */
const MAX_ORGS = 50;

/**
 * The organisations in a token, as Kinde's ID token carries them: `org_codes` (every
 * organisation the person is a member of) and, when the application's token customisation has
 * "Organizations (array)" on, `organizations` with their names. Anything that is not a list of
 * codes counts as no organisation: a token we cannot read admits nobody. The codes named in
 * KINDE_UNMAPPED_ORGS are left out (convex.config.ts says why), and until the deployment has
 * named them no organisation counts at all: Kinde's default organisation always exists, and a
 * deployment that has not said which one it is would share it among everyone who signs up.
 *
 * This is the one place that knows the provider's claim names; another provider gets its own
 * reading here.
 */
function orgsOf(claims: Record<string, unknown>): Org[] {
	const codes = claims.org_codes;
	if (!Array.isArray(codes)) return [];
	const unmapped = new Set(
		(env.KINDE_UNMAPPED_ORGS ?? '')
			.split(/[\s,]+/)
			.map((code) => code.trim())
			.filter(Boolean)
	);
	if (unmapped.size === 0) return [];
	const names = new Map<string, string>();
	if (Array.isArray(claims.organizations)) {
		for (const entry of claims.organizations as unknown[]) {
			const org = entry as { id?: unknown; name?: unknown } | null;
			if (org && typeof org.id === 'string' && typeof org.name === 'string' && org.name.trim()) {
				names.set(org.id, org.name.trim());
			}
		}
	}
	const orgs: Org[] = [];
	for (const code of codes) {
		if (typeof code !== 'string' || !code || unmapped.has(code)) continue;
		if (orgs.some((org) => org.code === code)) continue;
		orgs.push({ code, name: names.get(code) });
		if (orgs.length === MAX_ORGS) break;
	}
	return orgs;
}

/**
 * Who is calling. Production: the Kinde ID token (checked by auth.config.ts). Local dev without a
 * Kinde app: the deployment's DEV_USER_ID (never set on prod). Null: nobody.
 */
export async function callerIdentity(ctx: QueryCtx | MutationCtx): Promise<Identity | null> {
	const identity = await ctx.auth.getUserIdentity();
	if (identity) {
		return {
			tokenIdentifier: identity.tokenIdentifier,
			name: identity.name ?? identity.email ?? 'Someone',
			email: identity.email,
			picture: identity.pictureUrl,
			orgs: orgsOf(identity)
		};
	}
	if (env.DEV_USER_ID) {
		const name = env.DEV_USER_NAME?.trim() || 'Dev user';
		return { tokenIdentifier: `dev|${env.DEV_USER_ID}`, name, orgs: null };
	}
	return null;
}

/** The calling person's row with who they are. Throws until `account.ensure` has created it. */
async function caller(
	ctx: QueryCtx | MutationCtx
): Promise<{ user: Doc<'users'>; identity: Identity }> {
	const identity = await callerIdentity(ctx);
	if (!identity) throw fail('unauthenticated', 'Sign in required.');
	const user = await ctx.db
		.query('users')
		.withIndex('by_token_identifier', (q) => q.eq('tokenIdentifier', identity.tokenIdentifier))
		.unique();
	if (!user) throw fail('user_unknown', 'This account is not set up yet.');
	return { user, identity };
}

/** The calling person's row. Throws until `account.ensure` has created it. */
export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Doc<'users'>> {
	return (await caller(ctx)).user;
}

/**
 * Whether the caller's token still covers a workspace. A workspace of an organisation is only
 * open to a token that names that organisation, whatever rows exist: the provider says who is
 * in, and a member taken out there is out here as soon as their token says so. A workspace of
 * one person (no organisation) and the local dev user go by their rows alone.
 */
export function covers(identity: Identity, workspace: Doc<'workspaces'>): boolean {
	if (workspace.kindeOrgCode === undefined || identity.orgs === null) return true;
	return identity.orgs.some((org) => org.code === workspace.kindeOrgCode);
}

/** The calling person, if they belong to the workspace. Not a member and no such workspace look the same. */
export async function requireMember(
	ctx: QueryCtx | MutationCtx,
	workspaceId: Id<'workspaces'>
): Promise<{ user: Doc<'users'>; member: Doc<'members'> }> {
	const { user, identity } = await caller(ctx);
	const member = await ctx.db
		.query('members')
		.withIndex('by_workspace_and_user', (q) =>
			q.eq('workspaceId', workspaceId).eq('userId', user._id)
		)
		.unique();
	const workspace = member && (await ctx.db.get('workspaces', workspaceId));
	if (!member || !workspace || !covers(identity, workspace)) {
		throw fail('workspace_not_found', 'No such workspace.');
	}
	return { user, member };
}

/** An agent's token (MCP / HTTP). Revoked and unknown tokens look the same. */
export async function requireToken(
	ctx: QueryCtx | MutationCtx,
	token: string
): Promise<Doc<'tokens'>> {
	const row = await ctx.db
		.query('tokens')
		.withIndex('by_token_hash', (q) => q.eq('tokenHash', sha256hex(token)))
		.unique();
	if (!row || row.revokedAt) throw fail('token_invalid', 'Unknown or revoked token.');
	return row;
}
