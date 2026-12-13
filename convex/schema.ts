import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { KIND_IDS, LIVE_KINDS } from '../src/lib/kinds/records';

/**
 * Tiles' data. Everything belongs to a **workspace**, not to a person: a team's artifacts, its
 * agent tokens and (later) its plan. People are members of workspaces; agents act for a workspace
 * through a token. Access paths (lib/access.ts): a signed-in member, or an agent token.
 */

export const run = v.object({
	text: v.string(),
	marks: v.optional(v.array(v.string())),
	href: v.optional(v.string())
});

export const blockType = v.union(
	v.literal('heading'),
	v.literal('paragraph'),
	v.literal('quote'),
	v.literal('code'),
	v.literal('list-item'),
	v.literal('table-row'),
	v.literal('hr'),
	v.literal('picture')
);

/** One anchorable unit of a document; see src/lib/kinds/document/blocks.ts. */
export const block = v.object({
	id: v.string(),
	type: blockType,
	level: v.optional(v.number()),
	ordered: v.optional(v.boolean()),
	lang: v.optional(v.string()),
	/** A picture's reference (src/lib/pictures/ref.ts); its text is the caption. */
	picture: v.optional(v.string()),
	runs: v.array(run),
	/** Plain text = concatenated runs; anchors are offsets into this. */
	text: v.string()
});

/** A range in one block's plain text; start === end is a caret note. */
export const anchor = v.object({
	blockId: v.string(),
	start: v.number(),
	end: v.number(),
	exact: v.string(),
	prefix: v.string(),
	suffix: v.string()
});

/**
 * The thing of a tile a note is on: its record's id (a slide's, a shape's, a card's; for a
 * sheet a cell's), what it was called when the note was written (`about`: what is left to
 * show once the thing is gone), and a detail the kind owns (a sheet's range, `B2:C5`).
 */
export const noteOn = v.object({
	record: v.string(),
	about: v.string(),
	detail: v.optional(v.string())
});

export const noteState = v.union(v.literal('open'), v.literal('resolved'));

export const role = v.union(v.literal('owner'), v.literal('member'));

/**
 * What an artifact is: one of the kinds named in src/lib/kinds/records.ts. A `document` is a
 * series of immutable versions that people put notes on. A `board` (a whiteboard) and a
 * `sheet` (a spreadsheet) are live: one thing that people and agents change in place, kept as
 * `records`.
 */
export const artifactKind = v.union(...KIND_IDS.map((kind) => v.literal(kind)));

/** The kinds that are changed in place. */
export const liveKind = v.union(...LIVE_KINDS.map((kind) => v.literal(kind)));

/** Who made a change to a live artifact: an agent (through its token) or a person. */
export const actor = v.union(
	v.object({ kind: v.literal('agent'), tokenId: v.id('tokens') }),
	v.object({ kind: v.literal('person'), userId: v.id('users') })
);

/**
 * Where an artifact shows up. Exactly one of: `active` (in the lists), `template` (in the band on
 * Home, as a starting point; never filed in a project), `trash` (nowhere, until it is restored).
 */
export const artifactStatus = v.union(
	v.literal('active'),
	v.literal('template'),
	v.literal('trash')
);

export default defineSchema({
	/** A person, keyed by the identity provider's canonical id (Kinde, or the local dev user). */
	users: defineTable({
		tokenIdentifier: v.string(),
		/** The name shown for this person: the sign-in's (or the computer's), until they choose one. */
		name: v.string(),
		/** True once the person chose their name in Settings: a new sign-in no longer replaces it. */
		nameChosen: v.optional(v.boolean()),
		email: v.optional(v.string()),
		picture: v.optional(v.string()),
		createdAt: v.number(),
		/**
		 * What this person's agents are told when an edit of theirs is refused because someone
		 * changed the same thing after they read it (`changed_since_read`). `on` false, or no
		 * value: they read again and decide for themselves. The text is kept while it is off.
		 */
		clash: v.optional(v.object({ on: v.boolean(), text: v.string() }))
	}).index('by_token_identifier', ['tokenIdentifier']),

	/** The unit that owns everything and that a plan is sold to. */
	workspaces: defineTable({
		name: v.string(),
		/** The plan this workspace is on. A free-form id until pricing is decided ('free' for now). */
		plan: v.string(),
		/** The Kinde Organization this workspace maps to, once billing runs through Kinde. */
		kindeOrgCode: v.optional(v.string()),
		createdAt: v.number()
	}).index('by_kinde_org_code', ['kindeOrgCode']),

	members: defineTable({
		workspaceId: v.id('workspaces'),
		userId: v.id('users'),
		role,
		createdAt: v.number()
	})
		.index('by_user', ['userId'])
		.index('by_workspace_and_user', ['workspaceId', 'userId']),

	/**
	 * A folder of artifacts. Every member of the workspace sees it; an artifact is filed in one
	 * project or in none.
	 */
	projects: defineTable({
		workspaceId: v.id('workspaces'),
		name: v.string(),
		createdBy: v.id('users'),
		createdAt: v.number()
	}).index('by_workspace', ['workspaceId']),

	/**
	 * One thing people and agents work on: a document, a board, a sheet. This row is what lists
	 * read, so it holds only what changes rarely; a live artifact's moving part is its `heads` row.
	 */
	artifacts: defineTable({
		workspaceId: v.id('workspaces'),
		/** The project it is filed in; none: loose in the workspace. */
		projectId: v.optional(v.id('projects')),
		title: v.string(),
		kind: artifactKind,
		/** An agent's ask: what it wants judged. */
		context: v.optional(v.string()),
		status: artifactStatus,
		/** In the trash only: what it was before, and since when it is there. */
		trashedFrom: v.optional(v.union(v.literal('active'), v.literal('template'))),
		trashedAt: v.optional(v.number()),
		/** Documents: the newest version. A live artifact stays at 1. */
		latestVersion: v.number(),
		/** Counters kept by every note write, so lists never count rows. */
		noteCount: v.number(),
		openNoteCount: v.number(),
		/**
		 * The last number given to a thread of notes in this tile (`notes.n`); a number is never
		 * given twice. Absent until a number is first given here.
		 */
		noteSeq: v.optional(v.number()),
		/** Who made it: an agent (through its token) or a person. */
		createdBy: actor,
		createdAt: v.number(),
		/** When it last changed. A live artifact moves this at most once a minute (lib/live.ts). */
		updatedAt: v.number()
	})
		.index('by_workspace_and_status_and_updated_at', ['workspaceId', 'status', 'updatedAt'])
		.index('by_project_and_status_and_updated_at', ['projectId', 'status', 'updatedAt'])
		/** All tiles, one kind at a time (artifacts.listPage with `kind`). */
		.index('by_workspace_and_status_and_kind_and_updated_at', [
			'workspaceId',
			'status',
			'kind',
			'updatedAt'
		])
		/** The tiles filed in no folder (artifacts.listPage with `loose`): the rail lists them. */
		.index('by_workspace_and_project_and_status_and_updated_at', [
			'workspaceId',
			'projectId',
			'status',
			'updatedAt'
		])
		/** The daily clean-up finds what has been in the trash too long (purge.ts). */
		.index('by_status_and_trashed_at', ['status', 'trashedAt'])
		/** ⌘K finds a tile by its title (search.ts). */
		.searchIndex('search_title', {
			searchField: 'title',
			filterFields: ['workspaceId', 'status']
		}),

	/**
	 * The words inside an artifact, so ⌘K finds it by what it says (search.ts): one row per
	 * artifact, rewritten from its records at most once a minute while it changes. Never read
	 * as the artifact's content; only searched.
	 */
	searchTexts: defineTable({
		artifactId: v.id('artifacts'),
		workspaceId: v.id('workspaces'),
		text: v.string(),
		updatedAt: v.number()
	})
		.index('by_artifact', ['artifactId'])
		.searchIndex('search_text', { searchField: 'text', filterFields: ['workspaceId'] }),

	/** A tile a person keeps in the rail (Pinned), in the order they pinned them. */
	pins: defineTable({
		workspaceId: v.id('workspaces'),
		userId: v.id('users'),
		artifactId: v.id('artifacts'),
		createdAt: v.number()
	})
		.index('by_user_and_workspace', ['userId', 'workspaceId'])
		.index('by_user_and_artifact', ['userId', 'artifactId'])
		.index('by_artifact', ['artifactId']),

	/**
	 * A live artifact's moving part, one row per artifact: every write bumps it, so it sits apart
	 * from the row that lists read. `rev` counts the artifact's changes, `recordCount` is how many
	 * records it holds, `changedBy` who wrote last, `schema` the version of the record format it
	 * was written with (a board: the whiteboard engine's; a sheet: its own).
	 */
	heads: defineTable({
		artifactId: v.id('artifacts'),
		rev: v.number(),
		recordCount: v.number(),
		schema: v.number(),
		changedBy: v.optional(actor),
		changedAt: v.number(),
		/**
		 * Removals at or below this `rev` may have been cleaned up (`removals`): a screen that has
		 * not seen that far reads the artifact whole again instead of following its changes.
		 */
		horizon: v.optional(v.number()),
		/**
		 * History: when the changes not yet kept as a version began. Set by the first write after
		 * a version, which also schedules the one job that keeps the next (history.ts).
		 */
		historyFrom: v.optional(v.number()),
		/** History: the version being restored, and since when, while a restore runs. */
		restoring: v.optional(v.object({ version: v.id('snapshots'), since: v.number() }))
	}).index('by_artifact', ['artifactId']),

	/**
	 * The presence component's room of an artifact (presence.ts): its token, kept here so the
	 * list of who is in an artifact is asked by the artifact, after an access check, and never by
	 * a token a client hands in.
	 */
	presenceRooms: defineTable({
		artifactId: v.id('artifacts'),
		roomToken: v.string()
	}).index('by_artifact', ['artifactId']),

	/**
	 * The hue a person has in an artifact (an index into the theme's person hues), given when they
	 * arrive and kept while they are there, so nobody changes colour when someone else comes or
	 * goes. One row per person and artifact; it is given again on their next visit.
	 */
	presenceHues: defineTable({
		artifactId: v.id('artifacts'),
		userId: v.id('users'),
		hue: v.number()
	}).index('by_artifact_and_user', ['artifactId', 'userId']),

	/**
	 * A record that was removed, and at which `rev`: what tells a screen following the changes
	 * (live.changes) that one is gone. Old ones are cleaned up as the artifact moves on.
	 */
	removals: defineTable({
		artifactId: v.id('artifacts'),
		recordId: v.string(),
		rev: v.number()
	}).index('by_artifact_and_rev', ['artifactId', 'rev']),

	/**
	 * History: a live artifact as it was at the end of an editing session (or just before a
	 * restore), kept for good: versions go only with their artifact (history.ts, purge.ts). Its
	 * records are in `snapshotParts`, written step by step; until the last one is in it is
	 * `taking`, unlisted.
	 */
	snapshots: defineTable({
		artifactId: v.id('artifacts'),
		takenAt: v.number(),
		/** The head's `rev` the copy started at. */
		rev: v.number(),
		schema: v.number(),
		/** `edits`: the end of a session; `restore`: what was there just before a restore. */
		cause: v.union(v.literal('edits'), v.literal('restore')),
		/** Who changed it since the version before (at most a few). */
		by: v.array(actor),
		state: v.union(v.literal('taking'), v.literal('ready')),
		/** How many parts hold its records (set when ready). */
		parts: v.number(),
		/** The artifact's newest ready version. */
		latest: v.boolean(),
		/** A restore waits for this copy (of what was there before it): the version to restore, by whom. */
		then: v.optional(v.object({ restore: v.id('snapshots'), by: actor }))
	}).index('by_artifact_and_state_and_taken_at', ['artifactId', 'state', 'takenAt']),

	/**
	 * One part of a version's records, in record-id order. Part `i` holds the ids after `after`
	 * up to and including `last`; the final part reaches to the end. Kept well under the size
	 * one row may have.
	 */
	snapshotParts: defineTable({
		snapshotId: v.id('snapshots'),
		artifactId: v.id('artifacts'),
		i: v.number(),
		after: v.optional(v.string()),
		last: v.optional(v.string()),
		records: v.array(v.object({ id: v.string(), json: v.string() }))
	})
		.index('by_snapshot_and_i', ['snapshotId', 'i'])
		.index('by_artifact', ['artifactId']),

	versions: defineTable({
		artifactId: v.id('artifacts'),
		n: v.number(),
		blocks: v.array(block),
		/** The Markdown this version was made from, when the agent pushed Markdown. */
		markdown: v.optional(v.string()),
		contentSha256: v.string(),
		createdAt: v.number()
	}).index('by_artifact_and_n', ['artifactId', 'n']),

	/**
	 * A note on a tile of any kind (on the screen: a comment). A root opens a thread; replies
	 * hang under it. Where a thread is: on a passage of a document's block (`anchor`), on one
	 * thing of the tile (`on`), or, with neither, on the tile as a whole. A passage is found again
	 * in the block as it is now (anchors.ts). `versionId` is only on notes written before
	 * documents became live, on a version that was not the latest: those stay, unshown.
	 */
	notes: defineTable({
		artifactId: v.id('artifacts'),
		versionId: v.optional(v.id('versions')),
		/**
		 * A reply's thread (its root note); absent on a root. A reply carries its root's `anchor`
		 * and `on`.
		 */
		parentId: v.optional(v.id('notes')),
		anchor: v.optional(anchor),
		on: v.optional(noteOn),
		/**
		 * A thread's number in its tile, from 1 (`artifacts.noteSeq`), on roots only. A root written
		 * before threads had numbers is given its own when a note is next added to its tile or a
		 * thread removed from it; until then it is read with that same number (notes.ts).
		 */
		n: v.optional(v.number()),
		text: v.string(),
		/** Who wrote it, exactly one of the two: a person, or an agent through its token. */
		authorId: v.optional(v.id('users')),
		tokenId: v.optional(v.id('tokens')),
		/** A root's: whether a person marked the thread as done. A reply stays `open`. */
		state: noteState,
		resolvedAt: v.optional(v.number()),
		resolvedBy: v.optional(v.union(v.literal('human'), v.literal('agent'))),
		createdAt: v.number(),
		updatedAt: v.number()
	})
		.index('by_version', ['versionId'])
		.index('by_artifact', ['artifactId'])
		.index('by_parent', ['parentId']),

	/**
	 * A live artifact's content: one row per record (a board's shape, a sheet's cell), last write
	 * wins per record. `json` is the record as its kind keeps it, stored as text so nothing in it
	 * can run into a limit on field names or nesting. `rev` is the artifact's `rev` when this row
	 * last changed.
	 */
	records: defineTable({
		artifactId: v.id('artifacts'),
		recordId: v.string(),
		json: v.string(),
		rev: v.number(),
		by: actor
	})
		.index('by_artifact_and_record', ['artifactId', 'recordId'])
		.index('by_artifact_and_rev', ['artifactId', 'rev']),

	/**
	 * A workspace's connection to a database's MCP server (connections.ts): its address, the
	 * token it is reached with, and the tool that runs a query there with the name of that tool's
	 * argument that takes the SQL; `tools` are the server's tools that can, as it listed them when
	 * the connection was added. The token is read only by the data layer's own functions (internal
	 * ones, for the action that runs a query): no function a browser or an agent calls returns it.
	 */
	connections: defineTable({
		workspaceId: v.id('workspaces'),
		name: v.string(),
		url: v.string(),
		token: v.optional(v.string()),
		tool: v.string(),
		argument: v.string(),
		tools: v.array(
			v.object({ name: v.string(), argument: v.string(), description: v.optional(v.string()) })
		),
		createdBy: v.id('users'),
		createdAt: v.number()
	}).index('by_workspace', ['workspaceId']),

	/**
	 * The latest answer to a dashboard card's query (queries.ts), one row per card, apart from the
	 * card's record so a run never changes the dashboard (its `rev`, its history). The row is for
	 * `connectionId` and `sql`: when the card's query changes, the old answer goes with it.
	 * `runningSince` while a run is on its way; `rows` (a table as JSON) and `cut`, or `error`,
	 * from the last run that finished at `ranAt`.
	 */
	queryResults: defineTable({
		workspaceId: v.id('workspaces'),
		artifactId: v.id('artifacts'),
		cardId: v.string(),
		connectionId: v.string(),
		sql: v.string(),
		runningSince: v.optional(v.number()),
		ranAt: v.optional(v.number()),
		rows: v.optional(v.string()),
		cut: v.optional(v.number()),
		error: v.optional(v.object({ code: v.string(), detail: v.string() }))
	})
		.index('by_artifact_and_card', ['artifactId', 'cardId'])
		/** A removed connection's answers say so at once (connections.remove). */
		.index('by_connection', ['connectionId']),

	/**
	 * A tile's link (sharing.ts): the copy of it the sharing service keeps until `expiresAt`, as the
	 * tile was at `rev`, called `title`. `key` changes and deletes the copy; only internal functions
	 * read it. One row per shared tile; it goes when the link ends or runs out.
	 */
	shares: defineTable({
		artifactId: v.id('artifacts'),
		url: v.string(),
		token: v.string(),
		key: v.string(),
		title: v.string(),
		rev: v.number(),
		madeAt: v.number(),
		expiresAt: v.number()
	})
		.index('by_artifact', ['artifactId'])
		.index('by_token', ['token']),

	/**
	 * A picture in a workspace's tiles (pictures.ts): its file in the file storage, and what it is.
	 * Records name it by a reference (src/lib/pictures/ref.ts). `used`: some tile has named it; one
	 * that none does (any more) is deleted a day later.
	 */
	pictures: defineTable({
		workspaceId: v.id('workspaces'),
		storageId: v.id('_storage'),
		type: v.string(),
		w: v.number(),
		h: v.number(),
		size: v.number(),
		by: actor,
		used: v.boolean()
	}).index('by_used', ['used']),

	/**
	 * Which tile names which picture, or did once: its history keeps every version, so this ends
	 * only with the tile (purge.ts).
	 */
	pictureUses: defineTable({
		pictureId: v.id('pictures'),
		artifactId: v.id('artifacts')
	})
		.index('by_picture_and_artifact', ['pictureId', 'artifactId'])
		.index('by_artifact', ['artifactId']),

	/** An address an agent may send one picture to, without its token (pictures.ts). */
	pictureDoors: defineTable({
		tokenId: v.id('tokens'),
		secretHash: v.string(),
		expiresAt: v.number()
	})
		.index('by_secret_hash', ['secretHash'])
		.index('by_expires_at', ['expiresAt']),

	/** Agent (MCP) tokens of a workspace; only the hash is stored, the token is shown once. */
	tokens: defineTable({
		workspaceId: v.id('workspaces'),
		createdBy: v.id('users'),
		name: v.string(),
		tokenHash: v.string(),
		createdAt: v.number(),
		lastUsedAt: v.optional(v.number()),
		revokedAt: v.optional(v.number())
	})
		.index('by_token_hash', ['tokenHash'])
		.index('by_workspace', ['workspaceId'])
});
