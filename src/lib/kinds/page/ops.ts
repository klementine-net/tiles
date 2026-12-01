import { ArtifactError } from '../../live/error.ts';
import { dataOf, itemsFrom } from './file.ts';
import {
	checkHtml,
	checkName,
	checkValue,
	itemChars,
	itemId,
	PAGE_LIMITS,
	SOURCE_ID,
	type ItemRecord,
	type Json,
	type PageRecord
} from './model.ts';

/*
 * What an agent does to a page, and how it reads one. An agent works in the page's own words:
 * its HTML, and its data as collections of keyed values. Here that becomes changes to the
 * page's records, checked on the way, and only for what really differs, so an agent that sends
 * the whole page again writes over nothing a person changed meanwhile.
 */

/** An agent's edit: each part is optional; `remove` runs before `set`. */
export type PageOps = { html?: unknown; set?: unknown; remove?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

function list(value: unknown, name: string): unknown[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) {
		throw new ArtifactError('argument_invalid', `\`${name}\` must be a list.`);
	}
	return value;
}

/** The records a new page starts with: its HTML, and items from `{ collection: { key: value } }`. */
export function startRecords(html: string, data?: unknown): PageRecord[] {
	return [{ id: SOURCE_ID, type: 'source', html: checkHtml(html) }, ...itemsFrom(data)];
}

/**
 * An agent's edit as changes to the records. `html` replaces the page's HTML. `remove` is a
 * list of `{ collection, key }` (one item; skipped when it is not there) or `{ collection }`
 * (everything in it). `set` is a list of `{ collection, key, value }`; a value of null takes
 * the item away. Only what differs from `current` is put or removed. Throws `page_invalid`,
 * `item_invalid`, `argument_invalid`, or `artifact_too_large` past what a page keeps.
 */
export function applyPageOps(
	current: readonly PageRecord[],
	ops: PageOps
): { put: PageRecord[]; remove: string[] } {
	const before = new Map<string, ItemRecord>();
	let source: string | undefined;
	for (const record of current) {
		if (record.type === 'item') before.set(record.id, record);
		else source = record.html;
	}
	const put: PageRecord[] = [];
	if (ops.html !== undefined) {
		const html = checkHtml(ops.html);
		if (html !== source) put.push({ id: SOURCE_ID, type: 'source', html });
	}

	// The items as they will be: what stays, what goes, what comes.
	const after = new Map(before);
	for (const [i, entry] of list(ops.remove, 'remove').entries()) {
		if (!isObject(entry)) {
			throw new ArtifactError(
				'argument_invalid',
				`remove[${i}] must be { collection, key } or { collection }.`
			);
		}
		const collection = checkName(entry.collection, 'collection');
		if (entry.key === undefined) {
			for (const item of before.values()) {
				if (item.collection === collection) after.delete(item.id);
			}
		} else {
			after.delete(itemId(collection, checkName(entry.key, 'key')));
		}
	}
	for (const [i, entry] of list(ops.set, 'set').entries()) {
		if (!isObject(entry)) {
			throw new ArtifactError('argument_invalid', `set[${i}] must be { collection, key, value }.`);
		}
		const collection = checkName(entry.collection, 'collection');
		const key = checkName(entry.key, 'key');
		const value = checkValue(entry.value);
		const id = itemId(collection, key);
		if (value === null) after.delete(id);
		else after.set(id, { id, type: 'item', collection, key, value });
	}
	// What a page may hold is checked against what the edit adds: a page that is already over
	// (two screens filled the last places at once) can still be given new HTML, or be emptied.
	if (after.size > PAGE_LIMITS.items && after.size > before.size) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page keeps at most ${PAGE_LIMITS.items} items; this edit would make it ${after.size}.`
		);
	}
	const chars = (items: Iterable<ItemRecord>) => {
		let sum = 0;
		for (const item of items) sum += itemChars(item);
		return sum;
	};
	const charsAfter = chars(after.values());
	if (charsAfter > PAGE_LIMITS.chars && charsAfter > chars(before.values())) {
		throw new ArtifactError(
			'artifact_too_large',
			`A page keeps at most ${PAGE_LIMITS.chars} characters of data in all; this edit would make it ${charsAfter}.`
		);
	}

	for (const item of after.values()) {
		const was = before.get(item.id);
		if (!was || JSON.stringify(was.value) !== JSON.stringify(item.value)) put.push(item);
	}
	return { put, remove: [...before.keys()].filter((id) => !after.has(id)) };
}

/** A page as an agent reads it: its HTML, its data in order, and how many items that is. */
export function readPage(records: readonly PageRecord[]): {
	html: string;
	data: Record<string, Record<string, Json>>;
	items: number;
} {
	const source = records.find((record) => record.type === 'source');
	return {
		html: source?.type === 'source' ? source.html : '',
		data: dataOf(records),
		items: records.filter((record) => record.type === 'item').length
	};
}

/** How a record's id reads to an agent. */
export function recordName(id: string): string {
	if (id === SOURCE_ID) return 'the page’s HTML';
	const item = /^item:([^:]+):(.+)$/.exec(id);
	return item ? `item ${item[1]}/${item[2]}` : id;
}
