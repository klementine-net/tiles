import type { QuerySource } from '../queries/sql.ts';
import type { KindFile } from './contract.ts';
import type { Kind } from './records.ts';
import type { TableRead, TableSource } from './tables.ts';
import { boardShared } from './board/shared.ts';
import { dashboardShared } from './dashboard/shared.ts';
import { documentShared } from './document/shared.ts';
import { kanbanShared } from './kanban/shared.ts';
import { pageShared } from './page/shared.ts';
import { sheetShared } from './sheet/shared.ts';
import { slidesShared } from './slides/shared.ts';

/*
 * The kinds a person can share by link (docs/sharing.md), and what a copy of one is: a file, as
 * the tile is at that moment. The data layer writes it (convex/sharing.ts), the sharing service
 * checks it before it keeps it, and the page behind the link reads it (shared-views.ts).
 *
 * A copy leaves the workspace and anyone with the link can read all of it, so it holds what the
 * tile shows and nothing else: no ids of other tiles, no SQL, no connection, no speaker notes,
 * nobody's name. What a card or a slide reads from elsewhere is written out as rows.
 *
 * A page's copy is the page at that moment, and no more: what people do in it together stays in the
 * tile. It runs script somebody wrote, so its screen keeps it in a frame that reaches nothing and
 * says above it what it is (page/shared.svelte).
 */

/** A tile on its way into a copy. */
export type TileToShare = {
	title: string;
	records: readonly { id: string; json: string }[];
	/** What the sources named by `sources` show, by record id; one that cannot be read is missing. */
	tables: ReadonlyMap<string, TableRead>;
	/** The files of the pictures it names, by name, as `data:` addresses; one that is gone is missing. */
	pictures: ReadonlyMap<string, string>;
};

/** What a kind that can be shared brings. */
export type KindShared = {
	/** The ending of its file, with the dot: how a saved copy is called. */
	ending: string;
	/** Where records of the tile read a table from, by record id. Left out: the kind reads none. */
	sources?: (records: TileToShare['records']) => Map<string, TableSource | QuerySource>;
	/** The copy. */
	write: (tile: TileToShare) => string;
	/** Reads a copy back; throws an ArtifactError for what is none. A stranger may have written it. */
	read: (text: string) => KindFile;
};

export const KIND_SHARED: Partial<Record<Kind, KindShared>> = {
	document: documentShared,
	sheet: sheetShared,
	board: boardShared,
	slides: slidesShared,
	dashboard: dashboardShared,
	page: pageShared,
	kanban: kanbanShared
};
