import AppWindow from 'phosphor-svelte/lib/AppWindow';
import ChartBar from 'phosphor-svelte/lib/ChartBar';
import FileText from 'phosphor-svelte/lib/FileText';
import Kanban from 'phosphor-svelte/lib/Kanban';
import PresentationChart from 'phosphor-svelte/lib/PresentationChart';
import Shapes from 'phosphor-svelte/lib/Shapes';
import Table from 'phosphor-svelte/lib/Table';
import { m } from '#lib/paraglide/messages.js';
import type { KindFrame } from './contract.js';
import { KIND_IDS, type Kind } from './records.js';

/*
 * The kinds of artifact, as the frame needs them: what each is called, its glyph, how a new
 * one starts, and its screen. Everything else about a kind lives in its folder (contract.ts).
 */

export type { Kind };

/** The kinds, in the order the band on Home offers them. */
export const KINDS = KIND_IDS;

export const KIND: Record<Kind, KindFrame> = {
	document: {
		name: m.kind_document,
		plural: m.kinds_document,
		untitled: m.untitled_document,
		startLabel: m.new_document,
		startNamed: (title) => m.new_document_named({ title }),
		icon: FileText,
		start: async () => {
			const { DOCUMENT_VERSION } = await import('./document/records.ts');
			return { kind: 'document', schema: DOCUMENT_VERSION };
		},
		view: () => import('./document/view.svelte'),
		exports: () => [{ id: 'file', label: m.action_download() }],
		prompt: (tile) => m.prompt_document(tile)
	},
	sheet: {
		name: m.kind_sheet,
		plural: m.kinds_sheet,
		untitled: m.untitled_sheet,
		startLabel: m.new_sheet,
		startNamed: (title) => m.new_sheet_named({ title }),
		icon: Table,
		start: async () => {
			const { SHEET_VERSION } = await import('@klementine/svelte-sheet/core');
			return { kind: 'sheet', schema: SHEET_VERSION };
		},
		view: () => import('./sheet/view.svelte'),
		exports: () => [
			{ id: 'file', label: m.sheet_download_file() },
			{ id: 'csv', label: m.sheet_download_csv() }
		],
		prompt: (tile) => m.prompt_sheet(tile)
	},
	board: {
		name: m.kind_board,
		plural: m.kinds_board,
		untitled: m.untitled_board,
		startLabel: m.new_board,
		startNamed: (title) => m.new_board_named({ title }),
		icon: Shapes,
		start: async () => {
			const { SCHEMA_VERSION } = await import('#lib/kinds/board/format.js');
			return { kind: 'board', schema: SCHEMA_VERSION };
		},
		view: () => import('./board/view.svelte'),
		exports: () => [{ id: 'file', label: m.action_download() }],
		prompt: (tile) => m.prompt_board(tile)
	},
	slides: {
		name: m.kind_slides,
		plural: m.kinds_slides,
		untitled: m.untitled_slides,
		startLabel: m.new_slides,
		startNamed: (title) => m.new_slides_named({ title }),
		icon: PresentationChart,
		start: async () => {
			const { SLIDES_VERSION } = await import('./slides/model.ts');
			return { kind: 'slides', schema: SLIDES_VERSION };
		},
		view: () => import('./slides/view.svelte'),
		exports: () => [
			{ id: 'deck', label: m.slides_download_deck() },
			{ id: 'pdf', label: m.slides_download_pdf() }
		],
		prompt: (tile) => m.prompt_slides(tile)
	},
	dashboard: {
		name: m.kind_dashboard,
		plural: m.kinds_dashboard,
		untitled: m.untitled_dashboard,
		startLabel: m.new_dashboard,
		startNamed: (title) => m.new_dashboard_named({ title }),
		icon: ChartBar,
		start: async () => {
			const { DASHBOARD_VERSION } = await import('./dashboard/model.ts');
			return { kind: 'dashboard', schema: DASHBOARD_VERSION };
		},
		view: () => import('./dashboard/view.svelte'),
		exports: () => [{ id: 'file', label: m.action_download() }],
		prompt: (tile) => m.prompt_dashboard(tile)
	},
	page: {
		name: m.kind_page,
		plural: m.kinds_page,
		untitled: m.untitled_page,
		startLabel: m.new_page,
		startNamed: (title) => m.new_page_named({ title }),
		icon: AppWindow,
		start: async () => {
			const { PAGE_VERSION } = await import('./page/model.ts');
			return { kind: 'page', schema: PAGE_VERSION };
		},
		view: () => import('./page/view.svelte'),
		exports: () => [
			{ id: 'file', label: m.page_download_file() },
			{ id: 'html', label: m.page_download_html() }
		],
		prompt: (tile) => m.prompt_page(tile)
	},
	kanban: {
		name: m.kind_kanban,
		plural: m.kinds_kanban,
		untitled: m.untitled_kanban,
		startLabel: m.new_kanban,
		startNamed: (title) => m.new_kanban_named({ title }),
		icon: Kanban,
		start: async () => {
			const { BOARD_VERSION } = await import('@klementine/svelte-board/core');
			return { kind: 'kanban', schema: BOARD_VERSION };
		},
		view: () => import('./kanban/view.svelte'),
		exports: () => [{ id: 'file', label: m.action_download() }],
		prompt: (tile) => m.prompt_kanban(tile)
	}
};
