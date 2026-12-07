/*
 * What a kind of artifact (a document, a sheet, a board, a dashboard, …) is to the rest of
 * the app.
 *
 * A kind lives in its own folder, src/lib/kinds/<kind>/, and brings five things:
 *
 *   Records      what it stores: its record types and what is valid (its model files; the
 *                types the data layer accepts are named in ../records.ts)
 *   Operations   what an agent can do with it, in the kind's own words (tools.server.ts)
 *   Projections  what others read out of it: the read side of its tools, its words for search
 *                (text.ts), and, for a kind that has one, its table (a sheet's range as rows
 *                of values: what a dashboard's card or a slide shows and follows live)
 *   View         its screen inside the frame (view.svelte)
 *   File         its open format, in and out (file.ts or format.ts), and how a file becomes
 *                a new one (open.ts)
 *
 * It is named in the registries, one entry each, and nowhere else:
 *
 *   records.ts        what it stores; the schema and the data layer read this
 *   index.ts          what the frame needs: its name, its glyph, how one starts, its screen
 *   files.ts          the files it opens as a new one, and its reader (Import)
 *   tools.server.ts   what an agent can do with it
 *   text.ts           the words its records hold, for search
 *   tables.ts         only a kind others read a table out of: its reader
 *   shared.ts         only a kind that can be shared by link: what a copy of it holds; and
 *   shared-views.ts   the copy's screen, for someone with nothing but the link
 *
 * A kind never reads another kind's records and never talks to a client on its own: the page,
 * the data layer (convex/) and the agent door (/mcp) reach it through these registries. A kind
 * that shows another tile's table asks tables.ts for that kind's reader and hands it the
 * records the data layer gave it (src/lib/live/use-table.svelte.ts on a screen,
 * src/lib/server/tables.ts for an agent); it never imports the other kind's folder.
 */

import type { Component } from 'svelte';
import type { FunctionArgs } from 'convex/server';
import type { api } from '#convex/_generated/api.js';
import type { RecordInput } from '../live/sync.ts';

/** What `artifacts.create` takes as a new artifact's content. */
export type KindStart = FunctionArgs<typeof api.artifacts.create>['content'];

/** A file as its kind read it: what a new one made from it starts with. */
export type KindFile = {
	/** The title the file names, when it names one. */
	title?: string;
	/** The version of the record format the records are written in. */
	schema: number;
	records: RecordInput[];
	/**
	 * The pictures the file brings, as `data:` addresses by the name its records use for them
	 * (src/lib/pictures/ref.ts). Whoever keeps the records keeps these first.
	 */
	pictures?: Record<string, string>;
};

/** A file as a kind's reader gets it: its name and its text. */
export type FileText = { name: string; text: string };

/** A kind's screen: it gets the artifact's id and brings its own bar (#lib/components/bar). */
export type KindView = Component<{ id: string }>;

/** What the frame knows about a kind (index.ts). */
export type KindFrame = {
	name: () => string;
	/** Several of them, as a filter names them („Documents“). */
	plural: () => string;
	/** The title a new one gets until someone names it. */
	untitled: () => string;
	/** Starting one, as an action says it („New document“). */
	startLabel: () => string;
	/** Starting one with a title already typed (⌘K: „New document „Budget““). */
	startNamed: (title: string) => string;
	/** Its glyph in lists and in the band (a Phosphor icon). */
	icon: Component<{ 'aria-hidden'?: 'true' | true; size?: number | string }>;
	/** What a new one starts with. Loads the kind's own code only when one is started. */
	start: (title: string) => Promise<KindStart>;
	/** Its screen, loaded when an artifact of this kind is opened. */
	view: () => Promise<{ default: KindView }>;
	/**
	 * Its ways to export, by id and name, for the tile menu where the tile is not open (a row, a
	 * tab, the rail). Its screen offers the same ids with what runs them (tile-export.svelte.ts).
	 * One way: the menu says only „Export“.
	 */
	exports: () => { id: string; label: string }[];
	/**
	 * What to say to an agent about a tile of this kind, for the tile menu's „Copy prompt“: it
	 * names the tile by its title and its id, so the agent works on this one and makes no other.
	 * The person adds what is to be done.
	 */
	prompt: (tile: { title: string; id: string }) => string;
};

/**
 * The files a kind opens as a new one (files.ts). `extensions` are the endings it takes, lower
 * case with the dot. `read` loads the kind's own code and turns the file into records: null for
 * a file that is another kind's (two kinds keep .json files; what is inside says whose it is),
 * an ArtifactError for one of its own that cannot be read.
 */
export type KindFiles = {
	extensions: readonly string[];
	read: (file: FileText) => Promise<KindFile | null>;
};
