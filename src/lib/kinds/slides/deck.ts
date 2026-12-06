import { ArtifactError } from '../../live/error.ts';
import { putPictures } from '../../pictures/markdown.ts';
import { fenceTracker } from './markdown.ts';
import { checkData, type SlideData } from './model.ts';

/*
 * A deck as a file: Markdown that opens without us (`Name.slides.md`). The slides stand one
 * after the other, separated by a line that is `---`, as other Markdown slide tools write
 * them. What Markdown has no word for sits in comments, so any Markdown reader shows the
 * slides and skips the rest: speaker notes in a block, a slide's table in one line.
 *
 *   ---
 *   title: Quarterly review
 *   tiles: slides
 *   ---
 *
 *   # Quarterly review
 *
 *   <!-- notes
 *   Say hello first.
 *   -->
 *
 *   ---
 *
 *   # Revenue
 *
 *   <!-- data {"as":"bar","sheet":"…","range":"A1:C5"} -->
 *
 * What is written is exactly what is read: a deck comes back with the same slides.
 */

/** The ending of a deck file. */
export const DECK_ENDING = '.slides.md';

/** A slide as it is written or sent, before it has an id and a place. */
export type SlideInput = { text: string; notes?: string; data?: SlideData };

const SEPARATOR = /^---[ \t]*$/;
const NOTES_OPEN = /^<!--[ \t]*notes[ \t]*$/;
const NOTES_CLOSE = /^-->[ \t]*$/;
const NOTES_LINE = /^<!--[ \t]*notes\b:?[ \t]*(.*?)[ \t]*-->[ \t]*$/;
const DATA_START = /^<!--[ \t]*data\b/;
const DATA_LINE = /^<!--[ \t]*data[ \t]+(.*?)[ \t]*-->[ \t]*$/;
/** A line of a slide's own text that the file would read as one of its marks. */
const GUARDED = /^\\*(?:---[ \t]*$|<!--[ \t]*(?:notes|data)\b)/;
const UNGUARD = /^\\+(?:---[ \t]*$|<!--[ \t]*(?:notes|data)\b)/;

const trimBlankLines = (text: string) =>
	text.replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');

/** A title as front matter keeps it: as it is when that is safe, else as a JSON string. */
function titleLine(title: string): string {
	const plain = /^[\p{L}\p{N}]/u.test(title) && !/[:"'#\n\r]/.test(title) && title === title.trim();
	return `title: ${plain ? title : JSON.stringify(title)}`;
}

function readTitle(value: string): string {
	const raw = value.trim();
	if (raw.startsWith('"')) {
		try {
			const read: unknown = JSON.parse(raw);
			if (typeof read === 'string') return read;
		} catch {
			// Not a JSON string after all: the quotes are taken off below.
		}
	}
	const quoted = /^(["'])(.*)\1$/.exec(raw);
	return quoted ? (quoted[1] === "'" ? quoted[2].replace(/''/g, "'") : quoted[2]) : raw;
}

/** A slide's own text as the file holds it: no line of it reads as a separator or a mark. */
function guardText(text: string): string {
	const fence = fenceTracker();
	/** The marker of the fence that is open, if one is. */
	let open: string | null = null;
	const lines = text.split('\n').map((line) => {
		const fenced = fence(line);
		if (fenced === null) return GUARDED.test(line) ? `\\${line}` : line;
		if (fenced === 'open') open = /(`{3,}|~{3,})/.exec(line)?.[1] ?? '```';
		if (fenced === 'close') open = null;
		return line;
	});
	// A fence left open would take the next slides with it: the file closes it.
	if (open !== null) lines.push(open);
	return lines.join('\n');
}

/**
 * A deck as a Markdown file. `pictures` are the files of the pictures it names, by name, as
 * `data:` addresses: the file then holds them itself, at its end.
 */
export function toDeckFile(
	title: string,
	slides: SlideInput[],
	pictures: ReadonlyMap<string, string> = new Map()
): string {
	const head = ['---', ...(title ? [titleLine(title)] : []), 'tiles: slides', '---'];
	const parts = slides.map((slide) => {
		const text = guardText(trimBlankLines(slide.text.replace(/\r\n?/g, '\n')));
		const notes = trimBlankLines((slide.notes ?? '').replace(/\r\n?/g, '\n'));
		const part = [text];
		if (notes.trim()) {
			// „-->“ in the notes would end the comment early: it is written „--\>“.
			part.push(`<!-- notes\n${notes.replace(/--(\\*)>/g, '--\\$1>')}\n-->`);
		}
		if (slide.data) {
			// In JSON „<“ and „>“ only stand inside text, where they have an escape.
			const json = JSON.stringify(slide.data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
			part.push(`<!-- data ${json} -->`);
		}
		return part.filter((piece) => piece !== '').join('\n\n');
	});
	return putPictures(`${head.join('\n')}\n\n${parts.join('\n\n---\n\n')}\n`, pictures);
}

/**
 * A deck file read back: its title, if it names one, and its slides. A file from elsewhere
 * reads too: no front matter, no separator (one slide), Windows line ends, a byte order mark.
 * A table comment that cannot be read throws `file_invalid`.
 */
export function parseDeckFile(text: string): { title?: string; slides: SlideInput[] } {
	const lines = text
		.replace(/^\uFEFF/, '')
		.replace(/\r\n?/g, '\n')
		.split('\n');
	let title: string | undefined;
	let at = 0;

	// Front matter: `---`, lines of `key: value`, `---`, before anything else.
	let first = 0;
	while (first < lines.length && !lines[first].trim()) first++;
	if (first < lines.length && SEPARATOR.test(lines[first])) {
		let end = first + 1;
		while (end < lines.length && !SEPARATOR.test(lines[end])) end++;
		const inside = lines.slice(first + 1, end);
		const isHead =
			end < lines.length &&
			inside.some((line) => line.trim()) &&
			inside.every((line) => !line.trim() || /^[A-Za-z_][\w-]*[ \t]*:/.test(line));
		if (isHead) {
			for (const line of inside) {
				const entry = /^title[ \t]*:(.*)$/.exec(line);
				if (entry && readTitle(entry[1])) title = readTitle(entry[1]);
			}
			at = end + 1;
		}
	}

	type Part = { text: string[]; notes: string[]; data?: SlideData };
	const parts: Part[] = [{ text: [], notes: [] }];
	const fence = fenceTracker();
	for (let i = at; i < lines.length; i++) {
		const line = lines[i];
		const part = parts[parts.length - 1];
		if (fence(line) !== null) {
			part.text.push(line);
			continue;
		}
		if (SEPARATOR.test(line)) {
			parts.push({ text: [], notes: [] });
			continue;
		}
		if (NOTES_OPEN.test(line)) {
			let close = i + 1;
			while (close < lines.length && !NOTES_CLOSE.test(lines[close])) close++;
			// A notes block nobody closed is no block: the line stays what was written.
			if (close < lines.length) {
				part.notes.push(lines.slice(i + 1, close).join('\n'));
				i = close;
				continue;
			}
		}
		const notes = NOTES_LINE.exec(line);
		if (notes) {
			if (notes[1]) part.notes.push(notes[1]);
			continue;
		}
		if (DATA_START.test(line)) {
			const where = `Slide ${parts.length}`;
			const data = DATA_LINE.exec(line);
			if (!data) {
				throw new ArtifactError('file_invalid', `${where}: its table comment is not closed.`);
			}
			try {
				part.data = checkData(JSON.parse(data[1]), where);
			} catch (e) {
				const why = e instanceof Error ? e.message : String(e);
				throw new ArtifactError('file_invalid', `${where}: its table cannot be read (${why})`);
			}
			continue;
		}
		part.text.push(UNGUARD.test(line) ? line.slice(1) : line);
	}

	const slides = parts.map((part): SlideInput => {
		const notes = trimBlankLines(
			part.notes
				.map((block) =>
					block.replace(/--(\\+)>/g, (_, slashes: string) => `--${slashes.slice(1)}>`)
				)
				.join('\n\n')
		);
		return {
			text: trimBlankLines(part.text.join('\n')),
			...(notes.trim() ? { notes } : {}),
			...(part.data ? { data: part.data } : {})
		};
	});
	// Nothing but an empty slide is a deck with nothing in it.
	const only = slides.length === 1 ? slides[0] : undefined;
	if (only && !only.text && !only.notes && !only.data) return { title, slides: [] };
	return { title, slides };
}
