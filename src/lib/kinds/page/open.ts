import { ArtifactError } from '../../live/error.ts';
import type { FileText, KindFile } from '../contract.ts';
import { fileHtml, PAGE_FORMAT, parsePageFile } from './file.ts';
import { PAGE_VERSION, SOURCE_ID, type PageRecord } from './model.ts';
import { htmlTitle } from './text.ts';

/**
 * A file as a new page. An .html file is a page's screen: its text is the page's HTML, its
 * `<title>` the tile's title, and it starts with no data. A .json file is a page's own file
 * when it says so (`format`); any other JSON is not a page's (null).
 */
export function openPageFile({ name, text }: FileText): KindFile | null {
	const lower = name.toLowerCase();
	let title: string | undefined;
	let records: PageRecord[];
	if (lower.endsWith('.html') || lower.endsWith('.htm')) {
		records = [{ id: SOURCE_ID, type: 'source', html: fileHtml(text) }];
		title = htmlTitle(text) || undefined;
	} else if (lower.endsWith('.json')) {
		let file: unknown;
		try {
			file = JSON.parse(text);
		} catch {
			throw new ArtifactError('file_invalid', 'The file is not valid JSON.');
		}
		if ((file as { format?: unknown } | null)?.format !== PAGE_FORMAT) return null;
		({ title, records } = parsePageFile(file));
	} else {
		return null;
	}
	return {
		title,
		schema: PAGE_VERSION,
		records: records.map((record) => ({ id: record.id, json: JSON.stringify(record) }))
	};
}
