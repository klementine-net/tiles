/*
 * The kinds of artifact and what each stores: the one list the schema (convex/schema.ts) and
 * the data layer (convex/lib/live.ts) read. Plain data, so both sides can load it. Adding a
 * kind starts here; see contract.ts for the rest.
 *
 * A live kind is one thing that people and agents change in place, kept as records (one row
 * each, last write wins per record); `recordTypes` are the record types the data layer accepts
 * for it. Every kind is live (a document is one record per
 * paragraph); the flag stays so a kind that is not can be added again.
 *
 * A kind whose engine is a library keeps every type that library writes: a type missing here
 * is refused on the way in, and the change it came with is never kept (a sheet's `row`, the
 * record of a row that was put in, moved or taken out; tests/sheet-rows.test.ts holds the list
 * against what the engine writes).
 */
export const KIND_RECORDS = {
	document: { live: true, recordTypes: ['block'] },
	sheet: { live: true, recordTypes: ['cell', 'col', 'row'] },
	board: { live: true, recordTypes: ['shape', 'asset'] },
	slides: { live: true, recordTypes: ['slide'] },
	dashboard: { live: true, recordTypes: ['card'] },
	page: { live: true, recordTypes: ['source', 'item'] },
	kanban: { live: true, recordTypes: ['column', 'card'] }
} as const satisfies Record<string, { live: boolean; recordTypes: readonly string[] }>;

export type Kind = keyof typeof KIND_RECORDS;

/** The kinds, in the order the band on Home offers them. */
export const KIND_IDS = Object.keys(KIND_RECORDS) as Kind[];

export type LiveKind = {
	[K in Kind]: (typeof KIND_RECORDS)[K]['live'] extends true ? K : never;
}[Kind];

/** The kinds that are changed in place. */
export const LIVE_KINDS = KIND_IDS.filter((kind) => KIND_RECORDS[kind].live) as LiveKind[];

/** The record types each live kind keeps on the server. Anything else is refused. */
export const RECORD_TYPES = Object.fromEntries(
	LIVE_KINDS.map((kind) => [kind, KIND_RECORDS[kind].recordTypes])
) as unknown as Record<LiveKind, readonly string[]>;
