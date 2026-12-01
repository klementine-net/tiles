import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { memberProject } from './lib/access';
import { requireMember } from './lib/auth';
import { fail } from './lib/errors';

/**
 * Projects: folders of artifacts in a workspace. Every member sees, names and removes them; an
 * artifact is filed in one project or in none (artifacts.move).
 */

const project = v.object({ id: v.id('projects'), name: v.string() });

/** A project's name as it is kept: trimmed, 1 to `LIMITS.projectName` characters. */
function cleanName(name: string): string {
	const n = name.trim();
	if (!n || n.length > LIMITS.projectName) {
		throw fail('name_invalid', `A name of 1 to ${LIMITS.projectName} characters.`);
	}
	return n;
}

/** A workspace's projects, by name. Bounded: a workspace has tens of projects, not thousands. */
export const list = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.array(project),
	handler: async (ctx, { workspaceId }) => {
		await requireMember(ctx, workspaceId);
		const rows = await ctx.db
			.query('projects')
			.withIndex('by_workspace', (q) => q.eq('workspaceId', workspaceId))
			.take(200);
		return rows
			.map((p) => ({ id: p._id, name: p.name }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}
});

/** One project, by the id in its URL. */
export const get = query({
	args: { projectId: v.string() },
	returns: v.object({ id: v.id('projects'), workspaceId: v.id('workspaces'), name: v.string() }),
	handler: async (ctx, args) => {
		const { project: p } = await memberProject(ctx, args.projectId);
		return { id: p._id, workspaceId: p.workspaceId, name: p.name };
	}
});

export const create = mutation({
	args: { workspaceId: v.id('workspaces'), name: v.string() },
	returns: v.id('projects'),
	handler: async (ctx, { workspaceId, name }) => {
		const { user } = await requireMember(ctx, workspaceId);
		return ctx.db.insert('projects', {
			workspaceId,
			name: cleanName(name),
			createdBy: user._id,
			createdAt: Date.now()
		});
	}
});

export const rename = mutation({
	args: { projectId: v.string(), name: v.string() },
	returns: v.null(),
	handler: async (ctx, { projectId, name }) => {
		const { project: p } = await memberProject(ctx, projectId);
		await ctx.db.patch('projects', p._id, { name: cleanName(name) });
		return null;
	}
});

/** How many artifacts one change takes out of a project that is being removed. */
const UNFILE_STEP = 200;

/**
 * Takes the next artifacts out of the project (whatever their status) and removes the project
 * once it is empty. True when it is gone.
 */
async function unfile(ctx: MutationCtx, projectId: Id<'projects'>): Promise<boolean> {
	const rows = await ctx.db
		.query('artifacts')
		.withIndex('by_project_and_status_and_updated_at', (q) => q.eq('projectId', projectId))
		.take(UNFILE_STEP);
	for (const artifact of rows) {
		await ctx.db.patch('artifacts', artifact._id, { projectId: undefined });
	}
	if (rows.length === UNFILE_STEP) return false;
	await ctx.db.delete('projects', projectId);
	return true;
}

/**
 * Removes a project. Its artifacts stay: they are loose in the workspace afterwards. A project
 * with more artifacts than one change holds is emptied step by step (`finishRemove`).
 */
export const remove = mutation({
	args: { projectId: v.string() },
	returns: v.null(),
	handler: async (ctx, args) => {
		const { project: p } = await memberProject(ctx, args.projectId);
		if (!(await unfile(ctx, p._id))) {
			await ctx.scheduler.runAfter(0, internal.projects.finishRemove, { projectId: p._id });
		}
		return null;
	}
});

export const finishRemove = internalMutation({
	args: { projectId: v.id('projects') },
	returns: v.null(),
	handler: async (ctx, { projectId }) => {
		if (!(await ctx.db.get('projects', projectId))) return null;
		if (!(await unfile(ctx, projectId))) {
			await ctx.scheduler.runAfter(0, internal.projects.finishRemove, { projectId });
		}
		return null;
	}
});
