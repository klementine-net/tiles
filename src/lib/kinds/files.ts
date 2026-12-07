import type { KindFiles } from './contract.ts';
import type { Kind } from './records.ts';

/*
 * The files each kind opens as a new one (Import): the endings it takes, and its reader, loaded
 * only when such a file is chosen. Plain data and lazy imports, so a test loads it without the
 * screens. A .json file is asked of every kind that keeps one; what is inside says whose it is.
 */
export const KIND_FILES: Record<Kind, KindFiles> = {
	document: {
		extensions: ['.md', '.markdown', '.txt'],
		read: async (file) => (await import('./document/open.ts')).openDocumentFile(file)
	},
	sheet: {
		extensions: ['.csv', '.tsv', '.json'],
		read: async (file) => (await import('./sheet/open.ts')).openSheetFile(file)
	},
	board: {
		extensions: ['.json'],
		read: async (file) => (await import('./board/open.ts')).openBoardFile(file)
	},
	slides: {
		extensions: ['.slides.md'],
		read: async (file) => (await import('./slides/open.ts')).openSlidesFile(file)
	},
	dashboard: {
		extensions: ['.json'],
		read: async (file) => (await import('./dashboard/open.ts')).openDashboardFile(file)
	},
	page: {
		extensions: ['.html', '.htm', '.json'],
		read: async (file) => (await import('./page/open.ts')).openPageFile(file)
	},
	kanban: {
		extensions: ['.json'],
		read: async (file) => (await import('./kanban/open.ts')).openKanbanFile(file)
	}
};
