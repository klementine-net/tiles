import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx } from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { EMPTY_PAGE, ifReachable, memberArtifact, projectIn } from './lib/access';
import { requireMember } from './lib/auth';
import { fail } from './lib/errors';
import { actorName, copyRecords, liveOf, startLive, writeRecords, type Actor } from './lib/live';
import { SHARE_GRACE_MS, shareOf } from './lib/share';
import { deleteArtifact } from './purge';
import { artifactKind, liveKind } from './schema';

/**
 * Artifacts as a person sees and files them: the lists, and making, naming, moving, copying and
 * trashing one. What is inside an artifact is in live.ts.
 */

const row = v.object({
	id: v.id('artifacts'),
	kind: artifactKind,
	title: v.string(),
	projectId: v.optional(v.id('projects')),
	latestVersion: v.number(),
	noteCount: v.number(),
	openNoteCount: v.number(),
	updatedAt: v.number()
});

const toRow = (a: Doc<'artifacts'>) => ({
	id: a._id,
	kind: a.kind,
	title: a.title,
	projectId: a.projectId,
	latestVersion: a.latestVersion,
	noteCount: a.noteCount,
	openNoteCount: a.openNoteCount,
	updatedAt: a.updatedAt
});

/** A title as it is kept: trimmed, 1 to `LIMITS.title` characters. */
export function cleanTitle(title: string): string {
	const t = title.trim();
	if (!t || t.length > LIMITS.title) {
		throw fail('title_invalid', `A title of 1 to ${LIMITS.title} characters.`);
	}
	return t;
}

/**
 * A workspace's artifacts, most recently changed first: all of them, or with `projectId` the
 * ones filed in that project. Templates and the trash are not among them.
 */
export const list = query({
	args: { workspaceId: v.id('workspaces'), projectId: v.optional(v.string()) },
	returns: v.array(row),
	handler: async (ctx, { workspaceId, projectId }) => {
		await requireMember(ctx, workspaceId);
		const inProject = await projectIn(ctx, workspaceId, projectId);
		const rows = inProject
			? await ctx.db
					.query('artifacts')
					.withIndex('by_project_and_status_and_updated_at', (q) =>
						q.eq('projectId', inProject).eq('status', 'active')
					)
					.order('desc')
					.take(100)
			: await ctx.db
					.query('artifacts')
					.withIndex('by_workspace_and_status_and_updated_at', (q) =>
						q.eq('workspaceId', workspaceId).eq('status', 'active')
					)
					.order('desc')
					.take(100);
		return rows.map(toRow);
	}
});

/**
 * The same list as `list`, page by page, so every tile is reached, not only the newest 100
 * (`list` stays as it is for ⌘K's recent tiles and the agents). Exactly one of: every tile of
 * the workspace; with `projectId` the ones filed in that folder; with `kind` the ones of that
 * kind (All tiles' filter); with `loose` the ones filed in no folder (the rail). A workspace or
 * a folder the caller cannot reach (any more) lists nothing; the screen around the list says so.
 */
export const listPage = query({
	args: {
		workspaceId: v.id('workspaces'),
		projectId: v.optional(v.string()),
		kind: v.optional(artifactKind),
		loose: v.optional(v.boolean()),
		paginationOpts: paginationOptsValidator
	},
	returns: paginationResultValidator(row),
	handler: async (ctx, { workspaceId, projectId, kind, loose, paginationOpts }) => {
		if ([projectId !== undefined, kind !== undefined, loose === true].filter(Boolean).length > 1) {
			throw fail('argument_invalid', 'One of projectId, kind and loose at a time.');
		}
		const reached = await ifReachable(
			requireMember(ctx, workspaceId).then(async () => ({
				inProject: await projectIn(ctx, workspaceId, projectId)
			}))
		);
		if (!reached) return EMPTY_PAGE;
		const { inProject } = reached;
		const tiles = ctx.db.query('artifacts');
		const found = inProject
			? tiles.withIndex('by_project_and_status_and_updated_at', (q) =>
					q.eq('projectId', inProject).eq('status', 'active')
				)
			: kind
				? tiles.withIndex('by_workspace_and_status_and_kind_and_updated_at', (q) =>
						q.eq('workspaceId', workspaceId).eq('status', 'active').eq('kind', kind)
					)
				: loose
					? tiles.withIndex('by_workspace_and_project_and_status_and_updated_at', (q) =>
							q.eq('workspaceId', workspaceId).eq('projectId', undefined).eq('status', 'active')
						)
					: tiles.withIndex('by_workspace_and_status_and_updated_at', (q) =>
							q.eq('workspaceId', workspaceId).eq('status', 'active')
						);
		const result = await found.order('desc').paginate(paginationOpts);
		return { ...result, page: result.page.map(toRow) };
	}
});

/** A workspace's templates: the starting points the band on Home offers, by name. */
export const templates = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.array(v.object({ id: v.id('artifacts'), kind: artifactKind, title: v.string() })),
	handler: async (ctx, { workspaceId }) => {
		await requireMember(ctx, workspaceId);
		const rows = await ctx.db
			.query('artifacts')
			.withIndex('by_workspace_and_status_and_updated_at', (q) =>
				q.eq('workspaceId', workspaceId).eq('status', 'template')
			)
			.take(50);
		return rows
			.map((a) => ({ id: a._id, kind: a.kind, title: a.title }))
			.sort((a, b) => a.title.localeCompare(b.title));
	}
});

/**
 * What an artifact is, so the page can pick the view for it (a document's paper, a board's
 * canvas) and say where it is filed. Takes the id as a string: it comes from the URL.
 */
export const head = query({
	args: { artifactId: v.string() },
	returns: v.object({
		id: v.id('artifacts'),
		workspaceId: v.id('workspaces'),
		kind: artifactKind,
		title: v.string(),
		template: v.boolean(),
		/** How many threads of comments are open (the key in the tile's bar says so). */
		openNoteCount: v.number(),
		project: v.optional(v.object({ id: v.id('projects'), name: v.string() }))
	}),
	handler: async (ctx, args) => {
		const { artifact } = await memberArtifact(ctx, args.artifactId);
		const project = artifact.projectId && (await ctx.db.get('projects', artifact.projectId));
		return {
			id: artifact._id,
			workspaceId: artifact.workspaceId,
			kind: artifact.kind,
			title: artifact.title,
			template: artifact.status === 'template',
			openNoteCount: artifact.openNoteCount,
			project: project ? { id: project._id, name: project.name } : undefined
		};
	}
});

/** The row every new artifact starts as; the caller adds what is inside. */
async function insertArtifact(
	ctx: MutationCtx,
	fields: {
		workspaceId: Id<'workspaces'>;
		projectId: Id<'projects'> | undefined;
		kind: Doc<'artifacts'>['kind'];
		title: string;
		status: 'active' | 'template';
		createdBy: Actor;
	}
): Promise<Id<'artifacts'>> {
	const now = Date.now();
	return ctx.db.insert('artifacts', {
		...fields,
		latestVersion: 1,
		noteCount: 0,
		openNoteCount: 0,
		createdAt: now,
		updatedAt: now
	});
}

/**
 * A person starts an artifact (a document, a sheet, a board; `schema` is the version of the
 * record format this browser writes): empty, or with the `records` a file they opened holds
 * (one write's worth; what is left of a larger file follows through live.apply). With
 * `projectId` it is filed in that project, else it is loose in the workspace.
 */
export const create = mutation({
	args: {
		workspaceId: v.id('workspaces'),
		projectId: v.optional(v.string()),
		title: v.string(),
		content: v.object({ kind: liveKind, schema: v.number() }),
		records: v.optional(v.array(v.object({ id: v.string(), json: v.string() })))
	},
	returns: v.id('artifacts'),
	handler: async (ctx, { workspaceId, projectId, title, content, records }) => {
		const { user } = await requireMember(ctx, workspaceId);
		const by: Actor = { kind: 'person', userId: user._id };
		const artifactId = await insertArtifact(ctx, {
			workspaceId,
			projectId: await projectIn(ctx, workspaceId, projectId),
			kind: content.kind,
			title: cleanTitle(title),
			status: 'active',
			createdBy: by
		});
		await startLive(ctx, artifactId, content.schema);
		if (records?.length) {
			const live = await liveOf(ctx, (await ctx.db.get('artifacts', artifactId))!);
			await writeRecords(ctx, live, by, records, []);
		}
		return artifactId;
	}
});

/**
 * A copy of an artifact, in the same workspace. `as: 'template'` keeps it as a starting point
 * (the band on Home offers it; it is filed nowhere). `as: 'artifact'` makes a working one, from
 * a template or from any artifact, filed in `projectId` if given. The copy gets every record,
 * and no notes.
 */
export const copy = mutation({
	args: {
		artifactId: v.string(),
		as: v.union(v.literal('artifact'), v.literal('template')),
		projectId: v.optional(v.string()),
		title: v.optional(v.string())
	},
	returns: v.id('artifacts'),
	handler: async (ctx, args) => {
		const { artifact: source, user } = await memberArtifact(ctx, args.artifactId);
		const by: Actor = { kind: 'person', userId: user._id };
		const artifactId = await insertArtifact(ctx, {
			workspaceId: source.workspaceId,
			projectId:
				args.as === 'template'
					? undefined
					: await projectIn(ctx, source.workspaceId, args.projectId),
			kind: source.kind,
			title: cleanTitle(args.title ?? source.title),
			status: args.as === 'template' ? 'template' : 'active',
			createdBy: by
		});

		const from = await liveOf(ctx, source);
		await startLive(ctx, artifactId, from.head.schema);
		const target = await liveOf(ctx, (await ctx.db.get('artifacts', artifactId))!);
		const next = await copyRecords(ctx, source._id, target, by, undefined);
		if (next !== undefined) {
			await ctx.scheduler.runAfter(0, internal.live.continueCopy, {
				from: source._id,
				to: artifactId,
				by,
				after: next
			});
		}
		return artifactId;
	}
});

/** A new title. */
export const rename = mutation({
	args: { artifactId: v.string(), title: v.string() },
	returns: v.null(),
	handler: async (ctx, { artifactId, title }) => {
		const { artifact } = await memberArtifact(ctx, artifactId);
		await ctx.db.patch('artifacts', artifact._id, { title: cleanTitle(title) });
		return null;
	}
});

/** Files an artifact in a project of its workspace, or (null) takes it out of its project. */
export const move = mutation({
	args: { artifactId: v.string(), projectId: v.union(v.string(), v.null()) },
	returns: v.null(),
	handler: async (ctx, { artifactId, projectId }) => {
		const { artifact } = await memberArtifact(ctx, artifactId);
		if (artifact.status === 'template' && projectId !== null) {
			throw fail('template_has_no_project', 'A template is not filed in a project.');
		}
		await ctx.db.patch('artifacts', artifact._id, {
			projectId: await projectIn(ctx, artifact.workspaceId, projectId)
		});
		return null;
	}
});

/**
 * Puts an artifact in the trash: it leaves every list, and nothing in it is deleted, so
 * `restore` brings it back as it was. Trashing what is already there changes nothing.
 */
export const trash = mutation({
	args: { artifactId: v.string() },
	returns: v.null(),
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await memberArtifact(ctx, artifactId, { trashed: true });
		if (artifact.status === 'trash') return null;
		await ctx.db.patch('artifacts', artifact._id, {
			status: 'trash',
			trashedFrom: artifact.status,
			trashedAt: Date.now()
		});
		// What was thrown away is not left open to whoever has its link (an Undo in time keeps it).
		if (await shareOf(ctx, artifact._id)) {
			await ctx.scheduler.runAfter(SHARE_GRACE_MS, internal.sharing.left, {
				artifactId: artifact._id
			});
		}
		return null;
	}
});

/** Takes an artifact out of the trash, back to what it was (an artifact or a template). */
export const restore = mutation({
	args: { artifactId: v.string() },
	returns: v.null(),
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await memberArtifact(ctx, artifactId, { trashed: true });
		if (artifact.status !== 'trash') return null;
		// The project it was filed in may be gone by now; then it comes back loose.
		const project = artifact.projectId && (await ctx.db.get('projects', artifact.projectId));
		await ctx.db.patch('artifacts', artifact._id, {
			status: artifact.trashedFrom ?? 'active',
			trashedFrom: undefined,
			trashedAt: undefined,
			projectId: project ? project._id : undefined
		});
		return null;
	}
});

/** How many tiles the Trash shows; past that it says there are more (Empty trash takes all). */
const TRASH_SHOWN = 200;

/**
 * A workspace's trash, most recently trashed first: what can be restored or deleted for good,
 * and when each goes by itself (`LIMITS.trashDays` after it was trashed; purge.ts). At most
 * `TRASH_SHOWN`; `more` says whether there are others.
 */
export const trashed = query({
	args: { workspaceId: v.id('workspaces') },
	returns: v.object({
		tiles: v.array(
			v.object({
				id: v.id('artifacts'),
				kind: artifactKind,
				title: v.string(),
				template: v.boolean(),
				trashedAt: v.number()
			})
		),
		more: v.boolean()
	}),
	handler: async (ctx, { workspaceId }) => {
		await requireMember(ctx, workspaceId);
		const rows = await ctx.db
			.query('artifacts')
			.withIndex('by_workspace_and_status_and_updated_at', (q) =>
				q.eq('workspaceId', workspaceId).eq('status', 'trash')
			)
			.take(TRASH_SHOWN + 1);
		const tiles = rows
			.map((a) => ({
				id: a._id,
				kind: a.kind,
				title: a.title,
				template: a.trashedFrom === 'template',
				trashedAt: a.trashedAt ?? a.updatedAt
			}))
			.sort((a, b) => b.trashedAt - a.trashedAt)
			.slice(0, TRASH_SHOWN);
		return { tiles, more: rows.length > TRASH_SHOWN };
	}
});

/** Deletes a tile in the trash for good: it and everything in it. There is no way back. */
export const deleteForGood = mutation({
	args: { artifactId: v.string() },
	returns: v.null(),
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await memberArtifact(ctx, artifactId, { trashed: true });
		if (artifact.status !== 'trash') {
			throw fail('not_in_trash', 'Only a tile in the trash can be deleted for good.');
		}
		await deleteArtifact(ctx, artifact);
		return null;
	}
});

/** Deletes everything in a workspace's trash for good, step by step (purge.ts). */
export const emptyTrash = mutation({
	args: { workspaceId: v.id('workspaces') },
	returns: v.null(),
	handler: async (ctx, { workspaceId }) => {
		await requireMember(ctx, workspaceId);
		await ctx.scheduler.runAfter(0, internal.purge.emptyStep, { workspaceId });
		return null;
	}
});

const by = v.optional(
	v.object({ kind: v.union(v.literal('agent'), v.literal('person')), name: v.string() })
);

/**
 * What the side panel's Info says about a tile: who made it and when, who changed it last and
 * when, how much it holds, and its notes.
 */
export const info = query({
	args: { artifactId: v.string() },
	returns: v.object({
		kind: artifactKind,
		createdBy: by,
		createdAt: v.number(),
		changedBy: by,
		changedAt: v.number(),
		records: v.number(),
		noteCount: v.number(),
		openNoteCount: v.number()
	}),
	handler: async (ctx, args) => {
		const { artifact } = await memberArtifact(ctx, args.artifactId);
		const head = await ctx.db
			.query('heads')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifact._id))
			.unique();
		return {
			kind: artifact.kind,
			createdBy: await actorName(ctx, artifact.createdBy),
			createdAt: artifact.createdAt,
			changedBy: await actorName(ctx, head?.changedBy),
			changedAt: head && head.rev > 0 ? head.changedAt : artifact.createdAt,
			records: head?.recordCount ?? 0,
			noteCount: artifact.noteCount,
			openNoteCount: artifact.openNoteCount
		};
	}
});
