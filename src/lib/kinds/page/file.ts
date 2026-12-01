import { ArtifactError } from '../../live/error.ts';
import {
	checkName,
	checkValue,
	itemChars,
	itemId,
	PAGE_LIMITS,
	PAGE_VERSION,
	SOURCE_ID,
	type ItemRecord,
	type Json,
	type PageRecord
} from './model.ts';

/*
 * A page as a file: plain JSON, made to be read without this app.
 *
 *   {
 *     "format": "tiles-page",
 *     "title": "Lunch poll",
 *     "version": 1,
 *     "html": "<h1>Lunch</h1>…",
 *     "data": { "votes": { "k3f9": { "name": "Ada", "choice": "Soup" } } }
 *   }
 *
 * `html` is the page's screen as it was written; `data` is what the page kept, collection by
 * collection, key by key, both sorted so the same page always gives the same file. Downloading
 * a page and opening the file gives the same page. The screen alone is also a file on its own:
 * an .html file opens as a page with no data (open.ts).
 */

export const PAGE_FORMAT = 'tiles-page';

export type PageFile = {
	format: typeof PAGE_FORMAT;
	title: string;
	version: number;
	html: string;
	data: Record<string, Record<string, Json>>;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** What a page keeps, collection by collection and key by key, both in order. */
export function dataOf(records: readonly PageRecord[]): Record<string, Record<string, Json>> {
	// On objects without a prototype: a name is then a name and nothing else, whatever it is.
	const data: Record<string, Record<string, Json>> = Object.create(null);
	const items = records
		.filter((record): record is ItemRecord => record.type === 'item')
		.sort((a, b) => compare(a.collection, b.collection) || compare(a.key, b.key));
	for (const item of items) {
		(data[item.collection] ??= Object.create(null) as Record<string, Json>)[item.key] = item.value;
	}
	return data;
}

/** A page's HTML out of a file: text, and no longer than a page holds. */
export function fileHtml(value: unknown): string {
	if (typeof value !== 'string') {
		throw new ArtifactError('file_invalid', 'A page file’s `html` must be text.');
	}
	if (value.length > PAGE_LIMITS.html) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page's HTML holds at most ${PAGE_LIMITS.html} characters; this file has ${value.length}.`
		);
	}
	return value;
}

/**
 * Items out of `{ collection: { key: value } }`, as a file or an agent gives them, checked. A
 * value of null is no item. Throws `item_invalid`, or `artifact_too_large` past what a page keeps.
 */
export function itemsFrom(data: unknown): ItemRecord[] {
	if (data === undefined || data === null) return [];
	if (!isObject(data)) {
		throw new ArtifactError('item_invalid', '`data` must be { collection: { key: value } }.');
	}
	const items: ItemRecord[] = [];
	for (const [collectionName, entries] of Object.entries(data)) {
		const collection = checkName(collectionName, 'collection');
		if (!isObject(entries)) {
			throw new ArtifactError(
				'item_invalid',
				`\`data.${collection}\` must be an object of values by key.`
			);
		}
		for (const [keyName, raw] of Object.entries(entries)) {
			const key = checkName(keyName, 'key');
			const value = checkValue(raw);
			if (value === null) continue;
			items.push({ id: itemId(collection, key), type: 'item', collection, key, value });
		}
	}
	if (items.length > PAGE_LIMITS.items) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page keeps at most ${PAGE_LIMITS.items} items; this one has ${items.length}.`
		);
	}
	const chars = items.reduce((sum, item) => sum + itemChars(item), 0);
	if (chars > PAGE_LIMITS.chars) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page keeps at most ${PAGE_LIMITS.chars} characters of data in all; this has ${chars}.`
		);
	}
	return items;
}

/** The page as a file: its HTML and its data in order, so the same page always gives the same file. */
export function toPageFile(title: string, records: readonly PageRecord[]): PageFile {
	const source = records.find((record) => record.type === 'source');
	return {
		format: PAGE_FORMAT,
		title,
		version: PAGE_VERSION,
		html: source?.type === 'source' ? source.html : '',
		data: dataOf(records)
	};
}

/**
 * Reads a page file (the object, or its JSON text). Throws `file_invalid` for something that is
 * no page file or one from a newer version, `item_invalid` for bad data, `artifact_too_large`
 * for more than a page holds.
 */
export function parsePageFile(input: unknown): { title?: string; records: PageRecord[] } {
	let file = input;
	if (typeof input === 'string') {
		try {
			file = JSON.parse(input);
		} catch {
			throw new ArtifactError('file_invalid', 'The page file is not valid JSON.');
		}
	}
	if (!isObject(file) || file.format !== PAGE_FORMAT) {
		throw new ArtifactError(
			'file_invalid',
			`A page file is { "format": "${PAGE_FORMAT}", "title", "version", "html", "data" }.`
		);
	}
	if (typeof file.version !== 'number' || file.version > PAGE_VERSION) {
		throw new ArtifactError(
			'file_invalid',
			`This file is version ${String(file.version)}; version ${PAGE_VERSION} is the newest read here.`
		);
	}
	return {
		title: typeof file.title === 'string' ? file.title : undefined,
		records: [{ id: SOURCE_ID, type: 'source', html: fileHtml(file.html) }, ...itemsFrom(file.data)]
	};
}
