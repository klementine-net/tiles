/**
 * Every machine-readable error code the app and its API can return, next to the prose `detail`.
 * The code is the contract (agents and the UI branch on it); never rename one once shipped.
 * Shared by Convex (convex/lib/errors.ts), the MCP endpoint and the pages (errorText in i18n.ts).
 */
export const ERROR_CODES = [
	// who is asking
	'unauthenticated',
	'user_unknown',
	// what they ask for (not found and not allowed answer the same, so ids don't leak)
	'workspace_not_found',
	'artifact_not_found',
	'project_not_found',
	'version_missing',
	'head_missing',
	'token_not_found',
	// agent tokens
	'token_missing',
	'token_invalid',
	'token_too_short',
	'name_invalid',
	// what a person names and files
	'title_invalid',
	'template_has_no_project',
	'not_in_trash',
	'version_not_found',
	'version_outdated',
	'restore_running',
	'pin_not_allowed',
	'pins_full',
	// what an agent sends
	'body_invalid',
	'argument_invalid',
	'document_missing',
	'document_empty',
	'blocks_invalid',
	'version_conflict',
	'tool_unknown',
	// live artifacts (boards, sheets)
	'kind_mismatch',
	'changed_while_writing',
	'changed_since_read',
	'artifact_too_large',
	'record_invalid',
	'file_invalid',
	// boards
	'shape_invalid',
	'shape_not_found',
	// documents
	'block_not_found',
	// sheets
	'cell_invalid',
	'range_invalid',
	'cell_kind_invalid',
	'cell_kind_unknown',
	'cell_value_invalid',
	// a table a card or a slide shows (its own rows, or a range of a sheet)
	'table_invalid',
	'table_too_large',
	// dashboards
	'card_invalid',
	'card_not_found',
	// slides
	'slide_invalid',
	'slide_not_found',
	// pages
	'page_invalid',
	'item_invalid',
	// notes
	'note_too_long',
	'note_empty',
	'note_not_found',
	'note_not_yours',
	'anchor_block_missing',
	'anchor_out_of_range',
	// inviting someone into a workspace
	'invites_unavailable',
	'workspace_not_shared',
	'email_invalid',
	'invite_failed',
	'invite_not_found',
	// sign-in
	'login_failed',
	// anything else
	'internal'
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const LIMITS = {
	/** An agent token's label in Settings. */
	tokenName: 60,
	/** A project's name. */
	projectName: 60,
	/** A person's name, as they set it in Settings. */
	personName: 60,
	/** An artifact's title. */
	title: 200,
	/** How many records (shapes, cells) one live artifact holds. */
	liveRecords: 5000,
	/** How many records one write may put or remove. */
	liveWrite: 2000,
	/** One record as JSON text, in characters (a long pen stroke is the big one). */
	recordJson: 200_000,
	/** What is typed into one sheet cell, in characters. */
	cellText: 5000,
	/** One paragraph (any block of a document), in characters. */
	blockText: 20_000,
	/** How many days a tile stays in the trash before it is deleted for good. */
	trashDays: 30,
	/** How many tiles one person keeps pinned in a workspace's rail. */
	pins: 30,
	/** A file opened as a new tile (Import), in bytes. */
	importBytes: 5_000_000,
	/** How many days a tile's versions are kept (its newest one is kept for good). */
	historyDays: 30
} as const;
