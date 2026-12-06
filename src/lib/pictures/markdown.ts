import { readDataUrl } from './bytes.ts';
import { pictureRef, refsIn } from './ref.ts';

/*
 * Pictures in a Markdown file. The file holds them itself, at its end, as Markdown's own link
 * definitions, so the text above stays readable and any Markdown program shows them:
 *
 *   ![The counter][picture-1]
 *
 *   [picture-1]: data:image/webp;base64,UklGR…
 *
 * Read back, a picture is named by its number (`picture:1-1200x800`) and comes beside the text:
 * the readers of the text, and their limits, never see the files.
 */

const LABEL = 'picture-';

/**
 * The Markdown with its pictures in it. `pictures` are the files by name, as `data:` addresses;
 * one that is missing (deleted, or nobody's) leaves its caption.
 */
export function putPictures(markdown: string, pictures: ReadonlyMap<string, string>): string {
	let text = markdown;
	const lines: string[] = [];
	for (const { ref, name } of refsIn(markdown)) {
		const url = pictures.get(name);
		if (!url) continue;
		const label = `${LABEL}${lines.length + 1}`;
		text = text.replaceAll(`](${ref})`, `][${label}]`);
		lines.push(`[${label}]: ${url}`);
	}
	return lines.length ? `${text.trimEnd()}\n\n${lines.join('\n')}\n` : text;
}

/** A picture's file in the text: an address up to the bracket, space or line that ends it. */
const FILE = 'data:image/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+';

/**
 * The Markdown without its pictures, and the pictures by name. It takes our own files and the
 * inline form other programs write (`![](data:image/png;base64,…)`). Throws `picture_invalid` or
 * `picture_too_large` for a file in it that is no picture a tile keeps.
 */
export function takePictures(markdown: string): {
	text: string;
	pictures: Record<string, string>;
} {
	if (!markdown.includes('data:image/')) return { text: markdown, pictures: {} };
	const pictures: Record<string, string> = {};
	const refs = new Map<string, string>();
	const refOf = (url: string) => {
		const known = refs.get(url);
		if (known) return known;
		const { w, h } = readDataUrl(url);
		const name = String(refs.size + 1);
		pictures[name] = url;
		const ref = pictureRef(name, w, h);
		refs.set(url, ref);
		return ref;
	};
	const labels = new Map<string, string>();
	let text = markdown.replace(
		new RegExp(`^ {0,3}\\[([^\\]\\n]{1,200})\\]: *<?(${FILE})>?[ \\t]*$\\n?`, 'gim'),
		(_, label: string, url: string) => {
			labels.set(label.toLowerCase(), refOf(url));
			return '';
		}
	);
	if (labels.size > 0) {
		text = text.replace(/\]\[([^\]\n]{1,200})\]/g, (whole, label: string) => {
			const ref = labels.get(label.toLowerCase());
			return ref ? `](${ref})` : whole;
		});
	}
	text = text.replace(
		new RegExp(`\\]\\( *<?(${FILE})>?`, 'gi'),
		(_, url: string) => `](${refOf(url)}`
	);
	return { text: text === markdown ? markdown : `${text.trimEnd()}\n`, pictures };
}
