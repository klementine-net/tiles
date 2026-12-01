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
