/*
 * A page's words, for search: what its screen says (the HTML without its scripts, styles and
 * tags) and the text its items hold. Plain string work, no DOM, so the data layer can load it;
 * it is good enough to find a page by, not a rendering of it.
 */

const SOURCE_CUT = 20_000;
const ITEM_CUT = 2_000;

/** Entities back to their characters; `&amp;` last, so `&amp;lt;` stays `&lt;`. */
const decode = (text: string) =>
	text
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&quot;', '"')
		.replaceAll('&#39;', "'")
		.replaceAll('&apos;', "'")
		.replaceAll('&amp;', '&');

/**
 * The words a person reads in a piece of HTML: its text without tags, comments, scripts and
 * styles. One pass from left to right (every search starts where the last one ended), so no
 * text, however it is made, takes more than time in line with its length: a pattern that tried
 * again from every „<“ took seconds on a page of them, in a function with a second to live.
 */
export function htmlText(html: string): string {
	const lower = html.toLowerCase();
	let out = '';
	let at = 0;
	while (at < html.length) {
		const open = html.indexOf('<', at);
		if (open < 0) {
			out += html.slice(at);
			break;
		}
		out += html.slice(at, open) + ' ';
		if (html.startsWith('<!--', open)) {
			const end = html.indexOf('-->', open + 4);
			at = end < 0 ? html.length : end + 3;
			continue;
		}
		const close = html.indexOf('>', open + 1);
		if (close < 0) break; // a tag that never ends: nothing after it is shown
		// What is never shown goes with all it holds; one that is not closed runs to the end.
		const hidden = ['script', 'style'].find(
			(name) =>
				lower.startsWith(name, open + 1) && !/[a-z0-9-]/.test(lower[open + 1 + name.length] ?? '')
		);
		if (hidden) {
			const end = lower.indexOf(`</${hidden}`, close + 1);
			if (end < 0) break;
			const after = html.indexOf('>', end);
			at = after < 0 ? html.length : after + 1;
		} else {
			at = close + 1;
		}
	}
	return decode(out).replace(/\s+/g, ' ').trim();
}

/** What stands between `<title …>` and `</title>` in a piece of HTML, as words; '' without one. */
export function htmlTitle(html: string): string {
	const lower = html.toLowerCase();
	let from = 0;
	// The first „<title“ that is that tag (not „<titlebar“), found without trying each one twice.
	for (;;) {
		const open = lower.indexOf('<title', from);
		if (open < 0) return '';
		from = open + 6;
		if (/[a-z0-9-]/.test(lower[from] ?? '')) continue;
		const start = html.indexOf('>', from);
		if (start < 0) return '';
		const end = lower.indexOf('</title', start + 1);
		return end < 0 ? '' : htmlText(html.slice(start + 1, end));
	}
}

/** Every piece of text in a value, in the order it is written. */
function strings(value: unknown, out: string[]): string[] {
	if (typeof value === 'string') out.push(value);
	else if (Array.isArray(value)) for (const entry of value) strings(entry, out);
	else if (typeof value === 'object' && value !== null) {
		for (const entry of Object.values(value)) strings(entry, out);
	}
	return out;
}

/** The words of one record of a page; none for anything else. */
export function pageText(record: unknown): string {
	const r = record as { type?: unknown; html?: unknown; value?: unknown } | null;
	if (r?.type === 'source' && typeof r.html === 'string') {
		return htmlText(r.html).slice(0, SOURCE_CUT);
	}
	if (r?.type === 'item') {
		return strings(r.value, []).join(' ').replace(/\s+/g, ' ').trim().slice(0, ITEM_CUT);
	}
	return '';
}
