import { LIMITS } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';
import { byOrder, newKey, ORDER_KEY } from '../keys.ts';
import { checkSource, type TableSource } from '../tables.ts';

/*
 * A deck as records: one record per slide. A slide is written, not laid out: its `text` is
 * Markdown (a heading, bullets, a quote), and the screen picks the layout from what is written
 * (markdown.ts). A slide can carry speaker `notes`, and one table (`data`): rows it keeps
 * itself, or a range of a sheet in the same workspace, shown as a table or a chart. Slides keep
 * their place with an order key (../keys.ts), so moving one changes only that one.
 */

/** The version of the record shape below; kept with every deck. */
export const SLIDES_VERSION = 1;

export const SLIDES_LIMITS = {
	/** How many slides a deck holds. */
	slides: 500,
	/** One slide's Markdown, in characters. */
	text: LIMITS.blockText,
	/** One slide's speaker notes, in characters. */
	notes: LIMITS.blockText
} as const;

/** How a slide shows its table. */
export const SLIDE_FIGURES = ['table', 'bar', 'line'] as const;
export type SlideFigure = (typeof SLIDE_FIGURES)[number];

/** A table on a slide: where it comes from (../tables.ts) and how it is shown. */
export type SlideData = TableSource & { as: SlideFigure };

export type SlideRecord = {
	id: string;
	type: 'slide';
	order: string;
	text: string;
	notes?: string;
	data?: SlideData;
};

const SLIDE_ID = /^slide:[\w-]{1,64}$/;

/** A slide's id; a new one is random, so slides added on two screens at once never clash. */
export const slideId = (key = newKey()) => `slide:${key}`;

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

function fail(where: string, what: string): never {
	throw new ArtifactError('slide_invalid', `${where}: ${what}`);
}

/**
 * A slide's table as someone sent it, checked: `as` ("table", "bar" or "line") and its source,
 * `rows` or a `sheet` id with an optional `range`. A bad source throws `table_invalid`.
 */
export function checkData(value: unknown, where: string): SlideData {
	if (!isObject(value)) {
		fail(where, '`data` is an object: `as` ("table", "bar" or "line") with `rows` or `sheet`.');
	}
	const as = value.as;
	if (typeof as !== 'string' || !(SLIDE_FIGURES as readonly string[]).includes(as)) {
		fail(where, `\`data.as\` must be one of: ${SLIDE_FIGURES.join(', ')}.`);
	}
	return { as: as as SlideFigure, ...checkSource(value, `${where}, data`) };
}

/** A slide's Markdown, checked: text of a length a slide holds (it may be empty). */
export function checkText(value: unknown, where: string): string {
	if (typeof value !== 'string' || value.length > SLIDES_LIMITS.text) {
		fail(where, `\`text\` is Markdown of up to ${SLIDES_LIMITS.text} characters.`);
	}
	return value;
}

/** Speaker notes, checked; nothing and empty text both mean no notes. */
export function checkNotes(value: unknown, where: string): string | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value !== 'string' || value.length > SLIDES_LIMITS.notes) {
		fail(where, `\`notes\` is text of up to ${SLIDES_LIMITS.notes} characters.`);
	}
	return value;
}

/** One record of a deck, checked. Throws `slide_invalid` (or `table_invalid`) with the reason. */
export function checkRecord(value: unknown): SlideRecord {
	if (!isObject(value) || typeof value.id !== 'string') {
		throw new ArtifactError('slide_invalid', 'A slide record must be an object with an id.');
	}
	const where = `Record ${value.id}`;
	if (value.type !== 'slide') fail(where, '`type` must be "slide".');
	if (!SLIDE_ID.test(value.id)) fail(where, 'not the id of a slide.');
	if (typeof value.order !== 'string' || !ORDER_KEY.test(value.order)) {
		fail(where, '`order` must be an order key.');
	}
	const text = checkText(value.text, where);
	const notes = checkNotes(value.notes, where);
	const data =
		value.data === undefined || value.data === null ? undefined : checkData(value.data, where);
	return {
		id: value.id,
		type: 'slide',
		order: value.order,
		text,
		...(notes ? { notes } : {}),
		...(data ? { data } : {})
	};
}

/** The slides in the order they are shown: by place, then by id. */
export function inOrder(records: SlideRecord[]): SlideRecord[] {
	return [...records].sort(byOrder);
}
