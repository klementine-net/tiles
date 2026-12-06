import { dataUrl, readDataUrl } from './bytes.ts';
import { refsIn, replaceRefs } from './ref.ts';

/*
 * Pictures on their way into a file and out of one. A file brings its pictures along, named by
 * number; in a workspace each has an id of its own.
 */

type Records = { id: string; json: string }[];

/**
 * Records whose pictures came in a file, with each picture kept (`add` answers its reference)
 * and named by it. Each picture is kept once, however often it is named.
 */
export async function keepPictures(
	records: Records,
	pictures: Readonly<Record<string, string>> | undefined,
	add: (bytes: Uint8Array<ArrayBuffer>) => Promise<string>
): Promise<Records> {
	const named = new Set(records.flatMap(({ json }) => refsIn(json).map(({ name }) => name)));
	const refs = new Map<string, string>();
	for (const [name, url] of Object.entries(pictures ?? {})) {
		if (named.has(name)) refs.set(name, await add(readDataUrl(url).bytes));
	}
	if (refs.size === 0) return records;
	return records.map(({ id, json }) => ({ id, json: replaceRefs(json, refs) }));
}

/**
 * The files of the pictures a text names, as `data:` addresses by name, read from `address`. One
 * that is not there is left out: a download then says less, it does not fail.
 */
export async function bringPictures(
	text: string,
	address: (ref: string) => string | undefined
): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	await Promise.all(
		refsIn(text).map(async ({ ref, name }) => {
			const url = address(ref);
			if (!url) return;
			if (url.startsWith('data:')) return void out.set(name, url);
			const response = await fetch(url);
			if (!response.ok) return;
			const type = response.headers.get('content-type') ?? '';
			out.set(name, dataUrl(type, new Uint8Array(await response.arrayBuffer())));
		})
	);
	return out;
}

export const isPicture = (file: File) => file.type.startsWith('image/');

/** The files on a clipboard or in a drag, when it is pictures that are meant. */
export function picturesOf(data: DataTransfer | null): File[] {
	const files = [...(data?.files ?? [])].filter(isPicture);
	if (files.length === 0) return [];
	// Text copied from a word processor brings a picture of itself along: the text is meant.
	const html = data?.getData('text/html') ?? '';
	const words = html.replace(/<style[\s\S]*?<\/style>|<[^>]*>|&nbsp;|\s/gi, '');
	return words ? [] : files;
}
