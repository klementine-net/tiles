import type { Kind } from './records.ts';
import { boardText } from './board/text.ts';
import { dashboardText } from './dashboard/text.ts';
import { documentText } from './document/text.ts';
import { kanbanText } from './kanban/text.ts';
import { pageText } from './page/text.ts';
import { sheetText } from './sheet/text.ts';
import { slidesText } from './slides/text.ts';

/*
 * The words each kind's records hold: the kind's text projection (contract.ts), what search
 * reads (convex/search.ts). Plain functions of one record, so the data layer can load them; a
 * new kind adds one line here.
 */
export const KIND_TEXT: Record<Kind, (record: unknown) => string> = {
	document: documentText,
	sheet: sheetText,
	board: boardText,
	slides: slidesText,
	dashboard: dashboardText,
	page: pageText,
	kanban: kanbanText
};

/** The words of one record kept as JSON text; a record that does not parse has none. */
export function recordText(kind: Kind, json: string): string {
	try {
		return KIND_TEXT[kind](JSON.parse(json)).trim();
	} catch {
		return '';
	}
}
