import { LIMITS } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';

/*
 * A page as records. A page is a small app: its screen is one HTML document that an agent (or a
 * person) wrote, and its data is whatever that screen keeps while people use it. Both live in
 * the tile's records, so the page is changed in place like every other kind and everyone who
 * has it open sees the same data:
 *
 *   source   exactly one, `source:main`: the HTML
 *   item     one per thing the page keeps, filed under a collection and a key
 *            (`item:todos:k3f9…`), its value any plain JSON
 *
 * An item's value is never null: null is how the page's API and an agent say „not there“, so
 * setting an item to null takes it away (bridge.ts, ops.ts).
 *
 * The HTML is untrusted script (frame.ts says how it is kept in); the checks here are about
 * shape and size only, so that whatever is sent ends up a record the screen can show.
 */

/** The version of the record shapes below; kept with every page and every page file. */
export const PAGE_VERSION = 1;

/** The id of a page's one source record. */
export const SOURCE_ID = 'source:main';

/**
 * What a page holds, in characters: its HTML; a collection's or a key's name; one item's value
 * as JSON text; how many items; and all its items together (`chars`: a tile is read whole in
 * one read of the data layer, which takes 16 MiB, and a page's script is what writes here). A
 * name holds 56 so that an item's id (`item:` + collection + `:` + key) stays within the 120
 * characters the data layer takes for a record's id.
 */
export const PAGE_LIMITS = {
	html: 180_000,
	name: 56,
	value: 20_000,
	items: 4000,
	chars: 4_000_000
} as const;

/** Plain JSON: what an item's value is made of. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type SourceRecord = { id: typeof SOURCE_ID; type: 'source'; html: string };
export type ItemRecord = {
	id: string;
	type: 'item';
	collection: string;
	key: string;
	value: Json;
};
export type PageRecord = SourceRecord | ItemRecord;

/** The id an item is filed under. */
export const itemId = (collection: string, key: string) => `item:${collection}:${key}`;

const NAME = new RegExp(`^[A-Za-z0-9_-]{1,${PAGE_LIMITS.name}}$`);
/** How deep a value may nest; also what stops a value that contains itself. */
const DEPTH = 20;

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Names nobody may use: as a key of a plain object they reach the object's own machinery
 * (`data['__proto__'][key] = value` writes onto every object there is). Refused here, and what
 * is built from names is built on objects without a prototype as well (file.ts).
 */
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * A collection's or a key's name, checked: letters, digits, `_` and `-`, and none of the
 * reserved names. Throws `item_invalid`.
 */
export function checkName(value: unknown, what: 'collection' | 'key'): string {
	if (typeof value !== 'string' || !NAME.test(value) || RESERVED.has(value)) {
		throw new ArtifactError(
			'item_invalid',
			`A ${what} is a name of 1 to ${PAGE_LIMITS.name} letters, digits, "_" or "-".`
		);
	}
	return value;
}

const tooBig = () =>
	new ArtifactError(
		'item_invalid',
		`An item's value holds at most ${PAGE_LIMITS.value} characters of JSON.`
	);

/**
 * A value, checked and copied: plain JSON only (null, true or false, a finite number, text, a
 * list, or an object of those), at most 20 levels deep and no longer than a value may be as
 * JSON text. The copy holds nothing but data, whatever was handed in. Throws `item_invalid`.
 */
export function checkValue(value: unknown): Json {
	// Counted on the way down, so a huge value is refused before it is copied whole.
	let size = 0;
	const walk = (v: unknown, depth: number): Json => {
		if (++size > PAGE_LIMITS.value) throw tooBig();
		if (v === null || typeof v === 'boolean') return v;
		if (typeof v === 'number') {
			if (!Number.isFinite(v)) {
				throw new ArtifactError('item_invalid', 'A number in a value must be finite.');
			}
			return v;
		}
		if (typeof v === 'string') {
			size += v.length;
			if (size > PAGE_LIMITS.value) throw tooBig();
			return v;
		}
		if (depth >= DEPTH) {
			throw new ArtifactError('item_invalid', `A value nests at most ${DEPTH} levels deep.`);
		}
		if (Array.isArray(v)) {
			// Every entry costs a character at least, holes too: a list longer than a value may
			// be is refused before it is walked (a sparse array of 2^32 entries costs nothing to
			// send and minutes to walk).
			size += v.length;
			if (size > PAGE_LIMITS.value) throw tooBig();
			// A hole, or nothing at all, in a list is written as null, as JSON writes it.
			return Array.from(v, (entry) => (entry === undefined ? null : walk(entry, depth + 1)));
		}
		const proto = typeof v === 'object' ? Object.getPrototypeOf(v) : undefined;
		if (proto !== Object.prototype && proto !== null) {
			throw new ArtifactError(
				'item_invalid',
				'A value is plain JSON: null, true or false, a number, text, a list or an object of those.'
			);
		}
		return Object.fromEntries(
			Object.entries(v as Record<string, unknown>).map(([key, entry]): [string, Json] => {
				size += key.length;
				return [key, walk(entry, depth + 1)];
			})
		);
	};
	const copy = walk(value, 0);
	if (JSON.stringify(copy).length > PAGE_LIMITS.value) throw tooBig();
	return copy;
}

/**
 * A page's HTML, checked: text of a length a page holds (it may be empty), which also fits one
 * record once it is written as JSON (quotes and line breaks take two characters there). Throws
 * `page_invalid`.
 */
export function checkHtml(value: unknown): string {
	if (
		typeof value !== 'string' ||
		value.length > PAGE_LIMITS.html ||
		JSON.stringify(value).length > LIMITS.recordJson - 100
	) {
		throw new ArtifactError(
			'page_invalid',
			`A page's HTML is text of up to ${PAGE_LIMITS.html} characters (fewer when it holds many quotes or line breaks).`
		);
	}
	return value;
}

/** What an item takes of a page's room: its record as JSON text, in characters. */
export const itemChars = (item: ItemRecord) => JSON.stringify(item).length;

/**
 * One record of a page, checked; what it does not know is dropped. Throws `page_invalid` for
 * something that is no record of a page or a bad source, `item_invalid` for a bad item.
 */
export function checkRecord(value: unknown): PageRecord {
	if (!isObject(value) || typeof value.id !== 'string') {
		throw new ArtifactError('page_invalid', 'A page record must be an object with an id.');
	}
	if (value.type === 'source') {
		if (value.id !== SOURCE_ID) {
			throw new ArtifactError('page_invalid', `A page's source is filed under "${SOURCE_ID}".`);
		}
		return { id: SOURCE_ID, type: 'source', html: checkHtml(value.html) };
	}
	if (value.type === 'item') {
		const collection = checkName(value.collection, 'collection');
		const key = checkName(value.key, 'key');
		if (value.id !== itemId(collection, key)) {
			throw new ArtifactError(
				'item_invalid',
				`Record ${value.id}: an item is filed under "${itemId(collection, key)}".`
			);
		}
		const item = checkValue(value.value);
		if (item === null) {
			throw new ArtifactError(
				'item_invalid',
				`Record ${value.id}: an item's value is never null; an item that is not there has no record.`
			);
		}
		return { id: value.id, type: 'item', collection, key, value: item };
	}
	throw new ArtifactError(
		'page_invalid',
		`Record ${value.id}: \`type\` must be "source" or "item".`
	);
}
