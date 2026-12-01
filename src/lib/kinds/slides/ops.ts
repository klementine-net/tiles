import { ArtifactError } from '../../live/error.ts';
import { makeRoom, ordersBetween } from '../keys.ts';
import type { SlideInput } from './deck.ts';
import { slideTitle } from './markdown.ts';
import {
	checkData,
	checkNotes,
	checkText,
	inOrder,
	slideId,
	SLIDES_LIMITS,
	type SlideData,
	type SlideRecord
} from './model.ts';

/*
 * What an agent does to a deck, and how it reads one. An agent works in slides (`{ "text":
 * "# Revenue\n\n- up 12%" }`) and names the ones that exist by id; here that becomes changes to
 * the deck's records, checked on the way, so whatever an agent sends ends up a slide the screen
 * can show. Only records that really change are written, so a person's slide an agent did not
 * name is never touched.
 */

/** An agent's edit: each part is optional; they run in the order remove, update, add, order. */
export type SlidesOps = { add?: unknown; update?: unknown; remove?: unknown; order?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

function list(value: unknown, name: string): unknown[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) {
		throw new ArtifactError('argument_invalid', `\`${name}\` must be a list.`);
	}
	return value;
}

function tooMany(count: number): never {
	throw new ArtifactError(
		'artifact_too_large',
		`A deck holds at most ${SLIDES_LIMITS.slides} slides; this would make ${count}.`
	);
}

/** One slide as someone sent it, checked: its Markdown, and its notes and table if it has them. */
export function checkSlide(value: unknown, where: string): SlideInput {
	if (!isObject(value)) {
		throw new ArtifactError(
			'slide_invalid',
			`${where}: a slide is an object with \`text\` (Markdown), and optional \`notes\` and \`data\`.`
		);
	}
	const text = checkText(value.text, where).replace(/\r\n?/g, '\n');
	const notes = checkNotes(value.notes, where);
	const data =
		value.data === undefined || value.data === null ? undefined : checkData(value.data, where);
	return { text, ...(notes ? { notes } : {}), ...(data ? { data } : {}) };
}

/** A list of slides as someone sent it, each checked. */
export function checkSlides(value: unknown, name = 'slides'): SlideInput[] {
	return list(value, name).map((slide, i) => checkSlide(slide, `${name}[${i}]`));
}

/** The records a new deck starts with: these slides, in this order. */
export function startRecords(slides: SlideInput[]): SlideRecord[] {
	if (slides.length > SLIDES_LIMITS.slides) tooMany(slides.length);
	const orders = ordersBetween(undefined, undefined, slides.length);
	return slides.map((slide, i): SlideRecord => {
		const { text, notes, data } = checkSlide(slide, `slides[${i}]`);
		return {
			id: slideId(),
			type: 'slide',
			order: orders[i],
			text,
			...(notes ? { notes } : {}),
			...(data ? { data } : {})
		};
	});
}

/**
 * An agent's edit, worked out on the deck as it is: what to write and what to take away, and
 * the ids of the slides it added, in the order they were given.
 *
 * - `remove`: ids of slides to take out.
 * - `update`: `{ id, text?, notes?, data? }`; only the keys passed change, and `notes: null`
 *   (or empty) and `data: null` take them off.
 * - `add`: `{ text, notes?, data?, after? }`; `after` is the id of the slide to go behind,
 *   null for the very start, left out for the end. Several behind the same slide keep the
 *   order they are given in.
 * - `order`: every slide's id, once, in the new order.
 *
 * An id the deck does not hold throws `slide_not_found`; anything else that is off throws
 * `argument_invalid` or `slide_invalid`, and nothing is changed.
 */
export function applySlidesOps(
	current: SlideRecord[],
	ops: SlidesOps
): { put: SlideRecord[]; remove: string[]; added: string[] } {
	const before = new Map(current.map((record) => [record.id, record]));
	/** The deck as it becomes, in order. */
	let deck = inOrder(current);
	const removed: string[] = [];
	const added: string[] = [];

	const existing = (id: unknown, where: string): SlideRecord => {
		const found = typeof id === 'string' ? deck.find((slide) => slide.id === id) : undefined;
		if (!found) {
			throw new ArtifactError(
				'slide_not_found',
				`${where}: the deck has no slide "${String(id)}". Read the deck again for its ids.`
			);
		}
		return found;
	};

	for (const [i, id] of list(ops.remove, 'remove').entries()) {
		if (typeof id === 'string' && removed.includes(id)) continue;
		const slide = existing(id, `remove[${i}]`);
		removed.push(slide.id);
		deck = deck.filter((other) => other !== slide);
	}

	for (const [i, entry] of list(ops.update, 'update').entries()) {
		const where = `update[${i}]`;
		if (!isObject(entry)) {
			throw new ArtifactError(
				'argument_invalid',
				`${where}: an update is an object with the slide's \`id\` and what changes.`
			);
		}
		const slide = existing(entry.id, where);
		const next: SlideRecord = { ...slide };
		if (entry.text !== undefined) next.text = checkText(entry.text, where).replace(/\r\n?/g, '\n');
		if (entry.notes !== undefined) {
			const notes = checkNotes(entry.notes, where);
			if (notes) next.notes = notes;
			else delete next.notes;
		}
		if (entry.data !== undefined) {
			if (entry.data === null) delete next.data;
			else next.data = checkData(entry.data, where);
		}
		deck[deck.indexOf(slide)] = next;
	}

	const adds = list(ops.add, 'add');
	if (deck.length + adds.length > SLIDES_LIMITS.slides) tooMany(deck.length + adds.length);
	/** The slide the next one behind the same anchor goes after, by id. */
	const last = new Map<string | null, string>();
	for (const [i, entry] of adds.entries()) {
		const where = `add[${i}]`;
		const { text, notes, data } = checkSlide(entry, where);
		const after = (entry as Record<string, unknown>).after;
		let at = deck.length;
		if (after !== undefined) {
			const anchor = after === null ? null : existing(after, `${where}, after`).id;
			const behind = last.get(anchor) ?? anchor;
			at = behind === null ? 0 : deck.findIndex((slide) => slide.id === behind) + 1;
		}
		// Where slides share a key (two people added at one place) they make room first.
		const { orders, rekeyed } = makeRoom(deck, at);
		if (rekeyed.length > 0) {
			const moved = new Map(rekeyed.map((slide) => [slide.id, slide]));
			deck = deck.map((slide) => moved.get(slide.id) ?? slide);
		}
		const slide: SlideRecord = {
			id: slideId(),
			type: 'slide',
			order: orders[0],
			text,
			...(notes ? { notes } : {}),
			...(data ? { data } : {})
		};
		deck.splice(at, 0, slide);
		added.push(slide.id);
		if (after !== undefined) last.set(after === null ? null : (after as string), slide.id);
	}

	if (ops.order !== undefined) {
		const ids = list(ops.order, 'order');
		const known = new Set(deck.map((slide) => slide.id));
		const named = new Set(ids);
		if (
			ids.length !== deck.length ||
			named.size !== ids.length ||
			ids.some((id) => typeof id !== 'string' || !known.has(id))
		) {
			throw new ArtifactError(
				'argument_invalid',
				`\`order\` must name every slide of the deck once (${deck.length} ids). A slide added in this call has an id you do not know yet: place it with \`after\`, or reorder in a second call.`
			);
		}
		if (ids.some((id, i) => deck[i].id !== id)) {
			const orders = ordersBetween(undefined, undefined, ids.length);
			const byId = new Map(deck.map((slide) => [slide.id, slide]));
			deck = (ids as string[]).map((id, i) => ({ ...byId.get(id)!, order: orders[i] }));
		}
	}

	const put = deck.filter((slide) => {
		const was = before.get(slide.id);
		return !was || JSON.stringify(was) !== JSON.stringify(slide);
	});
	return { put, remove: removed, added };
}

/** A deck as an agent reads it: its slides in order, each with its id and what it is called. */
export function readSlides(
	records: SlideRecord[]
): { id: string; title: string; text: string; notes?: string; data?: SlideData }[] {
	return inOrder(records).map((slide) => ({
		id: slide.id,
		title: slideTitle(slide.text),
		text: slide.text,
		...(slide.notes ? { notes: slide.notes } : {}),
		...(slide.data ? { data: slide.data } : {})
	}));
}

/**
 * How a slide reads to an agent: its place and what it is called (`slide 3 („Revenue“)`) when
 * the deck is at hand, else its id.
 */
export function recordName(id: string, records?: SlideRecord[]): string {
	const deck = records ? inOrder(records) : [];
	const at = deck.findIndex((slide) => slide.id === id);
	if (at === -1) return id;
	const title = slideTitle(deck[at].text);
	return title ? `slide ${at + 1} („${title}“)` : `slide ${at + 1}`;
}
