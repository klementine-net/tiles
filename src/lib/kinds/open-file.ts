import { LIMITS } from '../errors.ts';
import { ArtifactError } from '../live/error.ts';
import type { FileText, KindFile } from './contract.ts';
import type { Kind } from './records.ts';

/*
 * A file a person chose, as a new tile: which kind takes it, and what that kind makes of it.
 * Everything that can be wrong with a file is found here, before anything is made.
 */

/**
 * Why a file did not become a tile. Exactly one of:
 * - `unknown`: no kind opens this sort of file (its ending, or JSON that is nobody's);
 * - `empty`: there is nothing in it;
 * - `too_big`: more than a tile holds (the file, its records, or one paragraph or cell);
 * - `unreadable`: a kind's own sort of file, but damaged or from a newer version.
 */
export type ImportFailure = 'unknown' | 'empty' | 'too_big' | 'unreadable';

/** A file that cannot become a tile; `reason` is what the screen tells, the message is for a log. */
export class ImportError extends Error {
	reason: ImportFailure;
	constructor(reason: ImportFailure, message: string) {
		super(message);
		this.reason = reason;
	}
}

/** A kind's side of opening a file (its `files` in the kinds registry). */
export type FileReader = {
	kind: Kind;
	extensions: readonly string[];
	read: (file: FileText) => Promise<KindFile | null> | KindFile | null;
};

/** What a chosen file is to the reader: a browser's File is one. */
export type ChosenFile = { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> };

/** A file as the tile it becomes: its kind, its title (if the file or its name gives one) and its records. */
export type OpenedFile = Omit<KindFile, 'title'> & { kind: Kind; title: string | undefined };

/**
 * A file's bytes as text: UTF-8, UTF-16 when it starts with that byte order mark (Excel's
 * „Unicode text“), and Windows-1252 when it is not valid UTF-8 (Excel's plain CSV in Western
 * Europe, so „Brötchen“ arrives whole).
 */
export function decodeText(bytes: ArrayBuffer): string {
	const head = new Uint8Array(bytes.slice(0, 2));
	if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
	if (head[0] === 0xfe && head[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

const ending = (name: string) => /\.[^./\\]+$/.exec(name)?.[0].toLowerCase() ?? '';

/**
 * The readers that take a file of this name, each with the ending it takes it by. A longer
 * ending is the more exact claim, so it is asked first: „Plan.slides.md“ is a deck before it
 * is a document. Among equal endings the kinds keep their order.
 */
function takersOf(name: string, readers: FileReader[]) {
	const lower = name.toLowerCase();
	return readers
		.flatMap((reader) => {
			const ext = reader.extensions
				.filter((e) => lower.endsWith(e))
				.sort((a, b) => b.length - a.length)[0];
			return ext ? [{ ...reader, ext }] : [];
		})
		.sort((a, b) => b.ext.length - a.ext.length);
}

/** Reads a chosen file with the kinds' readers. Throws an ImportError saying why it cannot be one. */
export async function openFile(file: ChosenFile, readers: FileReader[]): Promise<OpenedFile> {
	const takers = takersOf(file.name, readers);
	if (takers.length === 0) {
		throw new ImportError('unknown', `No kind opens "${ending(file.name)}" files.`);
	}
	if (file.size > LIMITS.importBytes) {
		throw new ImportError(
			'too_big',
			`The file has ${file.size} bytes; ${LIMITS.importBytes} at most.`
		);
	}
	const text = decodeText(await file.arrayBuffer());
	if (!text.trim()) throw new ImportError('empty', 'The file is empty.');

	for (const { kind, read, ext } of takers) {
		let opened: KindFile | null;
		try {
			opened = await read({ name: file.name, text });
		} catch (e) {
			if (!(e instanceof ArtifactError)) throw e;
			const tooBig = e.code === 'artifact_too_large' || e.code === 'picture_too_large';
			throw new ImportError(tooBig ? 'too_big' : 'unreadable', e.message);
		}
		if (!opened) continue;
		if (opened.records.length > LIMITS.liveRecords) {
			throw new ImportError(
				'too_big',
				`The file holds ${opened.records.length} records; a tile holds ${LIMITS.liveRecords}.`
			);
		}
		if (opened.records.some((record) => record.json.length > LIMITS.recordJson)) {
			throw new ImportError('too_big', 'One record is larger than a tile keeps.');
		}
		const title = (opened.title ?? file.name.slice(0, file.name.length - ext.length))
			.trim()
			.slice(0, LIMITS.title);
		return { ...opened, kind, title: title || undefined };
	}
	throw new ImportError('unknown', 'The file is no kind’s own.');
}

/** A new tile's records in writes the data layer takes: by count, and by size. */
export function writeSlices<R extends { json: string }>(records: R[], maxChars = 2_000_000): R[][] {
	const slices: R[][] = [];
	let slice: R[] = [];
	let chars = 0;
	for (const record of records) {
		if (
			slice.length >= LIMITS.liveWrite ||
			(slice.length > 0 && chars + record.json.length > maxChars)
		) {
			slices.push(slice);
			slice = [];
			chars = 0;
		}
		slice.push(record);
		chars += record.json.length;
	}
	if (slice.length > 0) slices.push(slice);
	return slices;
}
