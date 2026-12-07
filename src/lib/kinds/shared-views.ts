import type { Component } from 'svelte';
import AppWindow from 'phosphor-svelte/lib/AppWindow';
import ChartBar from 'phosphor-svelte/lib/ChartBar';
import FileText from 'phosphor-svelte/lib/FileText';
import Kanban from 'phosphor-svelte/lib/Kanban';
import PresentationChart from 'phosphor-svelte/lib/PresentationChart';
import Shapes from 'phosphor-svelte/lib/Shapes';
import Table from 'phosphor-svelte/lib/Table';
import { m } from '#lib/paraglide/messages.js';
import type { ActionIcon, ActionWay } from '../screen-actions.ts';
import type { KindFile } from './contract.ts';
import type { Kind } from './records.ts';
import type { KindShared } from './shared.ts';

/*
 * The screens of the kinds that can be shared (shared.ts): a copy as whoever has its link sees
 * it. They show and never change, and need nothing but the copy: no data layer, no account, no
 * frame around them. The page behind the link brings those (share/); a Tiles that serves its own
 * links later brings its own.
 */

export type SharedViewProps = {
	title: string;
	/** What the copy holds, as its kind read it. */
	records: KindFile['records'];
	/** Told once the ways to save it that only its screen can make (a picture, a PDF). */
	offer?: (ways: ActionWay[]) => void;
};

export type KindSharedView = {
	name: () => string;
	icon: ActionIcon;
	/** The kind's screen and its reader, loaded when a copy of this kind is opened. */
	view: () => Promise<{ default: Component<SharedViewProps> }>;
	read: () => Promise<KindShared['read']>;
	/** It fills the room it is given and scrolls by itself; left out: it is as long as it is. */
	fills?: true;
	/** What the copy's own file is called where a person saves it; left out: it is of no use to one. */
	file?: () => string;
};

export const KIND_SHARED_VIEWS: Partial<Record<Kind, KindSharedView>> = {
	document: {
		name: m.kind_document,
		icon: FileText,
		view: () => import('./document/shared.svelte'),
		read: async () => (await import('./document/shared.ts')).documentShared.read,
		file: m.shared_markdown
	},
	sheet: {
		name: m.kind_sheet,
		icon: Table,
		view: () => import('./sheet/shared.svelte'),
		read: async () => (await import('./sheet/shared.ts')).sheetShared.read,
		fills: true,
		file: m.shared_open_in_tiles
	},
	board: {
		name: m.kind_board,
		icon: Shapes,
		view: () => import('./board/shared.svelte'),
		read: async () => (await import('./board/shared.ts')).boardShared.read,
		fills: true,
		file: m.shared_open_in_tiles
	},
	slides: {
		name: m.kind_slides,
		icon: PresentationChart,
		view: () => import('./slides/shared.svelte'),
		read: async () => (await import('./slides/shared.ts')).slidesShared.read,
		file: m.slides_download_deck
	},
	dashboard: {
		name: m.kind_dashboard,
		icon: ChartBar,
		view: () => import('./dashboard/shared.svelte'),
		read: async () => (await import('./dashboard/shared.ts')).dashboardShared.read
	},
	page: {
		name: m.kind_page,
		icon: AppWindow,
		view: () => import('./page/shared.svelte'),
		read: async () => (await import('./page/shared.ts')).pageShared.read,
		fills: true,
		file: m.shared_open_in_tiles
	},
	kanban: {
		name: m.kind_kanban,
		icon: Kanban,
		view: () => import('./kanban/shared.svelte'),
		read: async () => (await import('./kanban/shared.ts')).kanbanShared.read,
		fills: true,
		file: m.shared_open_in_tiles
	}
};
