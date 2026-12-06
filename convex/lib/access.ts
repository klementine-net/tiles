import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { requireMember } from './auth';
import { fail } from './errors';

/**
 * Who may reach what. Every function that takes the id of an artifact or a project goes through
 * here, so the rule lives once: a person reaches what belongs to a workspace they are a member
 * of, an agent what belongs to its token's workspace. Something that is not there and something
 * that is someone else's answer the same, so ids never tell a stranger what exists.
 */

type Ctx = QueryCtx | MutationCtx;

const noArtifact = () => fail('artifact_not_found', 'No such artifact.');
const noProject = () => fail('project_not_found', 'No such project.');

/**
 * The artifact behind an id (from a URL or an argument) for the calling person. A malformed id,
 * a missing artifact, someone else's and one in the trash all look the same. `trashed: true`
 * also reaches the trash (to restore from it).
 */
export async function memberArtifact(
	ctx: Ctx,
	id: string,
	opts: { trashed?: boolean } = {}
): Promise<{ artifact: Doc<'artifacts'>; user: Doc<'users'> }> {
	const artifactId = ctx.db.normalizeId('artifacts', id);
	const artifact = artifactId && (await ctx.db.get('artifacts', artifactId));
	if (!artifact) throw noArtifact();
	const { user } = await requireMember(ctx, artifact.workspaceId).catch(() => {
		throw noArtifact();
	});
	if (artifact.status === 'trash' && !opts.trashed) throw noArtifact();
	return { artifact, user };
}

/**
 * Who may share a tile by link, and end its link: for now every member who reaches it. Said
 * once, here, so a narrower rule (the workspace's owners only) is one change.
 */
export const sharedByMember = (ctx: Ctx, id: string) => memberArtifact(ctx, id);

/** The project behind an id for the calling person; see `memberArtifact`. */
export async function memberProject(
	ctx: Ctx,
	id: string
): Promise<{ project: Doc<'projects'>; user: Doc<'users'> }> {
	const projectId = ctx.db.normalizeId('projects', id);
	const project = projectId && (await ctx.db.get('projects', projectId));
	if (!project) throw noProject();
	const { user } = await requireMember(ctx, project.workspaceId).catch(() => {
		throw noProject();
	});
	return { project, user };
}

/**
 * The project a write files something in. It has to be a project of `workspaceId`: the caller
 * has already shown they may act there. Nothing given: no project.
 */
export async function projectIn(
	ctx: Ctx,
	workspaceId: Id<'workspaces'>,
	id: string | null | undefined
): Promise<Id<'projects'> | undefined> {
	if (id === undefined || id === null) return undefined;
	const projectId = ctx.db.normalizeId('projects', id);
	const project = projectId && (await ctx.db.get('projects', projectId));
	if (!project || project.workspaceId !== workspaceId) throw noProject();
	return project._id;
}

/**
 * For a paginated query: what it lists from, or null when the caller may not reach it (any more).
 * It then answers `EMPTY_PAGE`, never the refusal. Convex's client re-reads a failed page while it
 * splits pages and throws before it passes the update on, so a refusal would cost the screen
 * everything else in that update, such as the news that the project it shows was removed.
 */
export async function ifReachable<T>(reaching: Promise<T>): Promise<T | null> {
	try {
		return await reaching;
	} catch (e) {
		if (e instanceof ConvexError) return null;
		throw e;
	}
}

/** A paginated query's answer where there is nothing to list from (`ifReachable`). */
export const EMPTY_PAGE = { page: [], isDone: true, continueCursor: '' };

/** An artifact of the token's workspace, for an agent. The trash is out of an agent's reach. */
export async function tokenArtifact(
	ctx: Ctx,
	token: Doc<'tokens'>,
	artifactId: Id<'artifacts'>
): Promise<Doc<'artifacts'>> {
	const artifact = await ctx.db.get('artifacts', artifactId);
	if (!artifact || artifact.workspaceId !== token.workspaceId || artifact.status === 'trash') {
		throw noArtifact();
	}
	return artifact;
}

const noConnection = () => fail('connection_not_found', 'No such connection in this workspace.');

/**
 * Who may see a workspace's connections and name one on a card: every member. Apart from who
 * may manage them (below), so a narrower rule there never takes a connection out of a card's
 * reach.
 */
export async function connectionUser(
	ctx: Ctx,
	workspaceId: Id<'workspaces'>
): Promise<{ user: Doc<'users'> }> {
	const { user } = await requireMember(ctx, workspaceId);
	return { user };
}

/**
 * Who may add a connection to a workspace, change which tool it runs queries with, or remove
 * it: for now every member, as with agent tokens. Said once, here, so a narrower rule (the
 * workspace's owners only) is one change.
 */
export async function connectionManager(
	ctx: Ctx,
	workspaceId: Id<'workspaces'>
): Promise<{ user: Doc<'users'> }> {
	const { user } = await requireMember(ctx, workspaceId);
	return { user };
}

/** A connection behind an id for someone who may manage it; see `connectionManager`. */
export async function managedConnection(
	ctx: Ctx,
	id: string
): Promise<{ connection: Doc<'connections'>; user: Doc<'users'> }> {
	const connectionId = ctx.db.normalizeId('connections', id);
	const connection = connectionId && (await ctx.db.get('connections', connectionId));
	if (!connection) throw noConnection();
	const { user } = await connectionManager(ctx, connection.workspaceId).catch(() => {
		throw noConnection();
	});
	return { connection, user };
}

/**
 * A connection a query of `workspaceId` may run through: one of that same workspace. The id
 * comes from a card, which anyone who may change the card wrote, so it is never trusted to be
 * the workspace's own. The caller has already shown it may act in the workspace.
 */
export async function connectionIn(
	ctx: Ctx,
	workspaceId: Id<'workspaces'>,
	id: string
): Promise<Doc<'connections'>> {
	const connectionId = ctx.db.normalizeId('connections', id);
	const connection = connectionId && (await ctx.db.get('connections', connectionId));
	if (!connection || connection.workspaceId !== workspaceId) throw noConnection();
	return connection;
}
