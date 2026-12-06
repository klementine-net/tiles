import { LIMITS } from '../../../src/lib/errors.ts';
import { KIND_SHARED } from '../../../src/lib/kinds/shared.ts';
import type { Kind } from '../../../src/lib/kinds/records.ts';
import { ShareError } from './errors.ts';

/** What a Tiles sends: the tile's kind, its title, and its copy as that kind writes it. */
export type Copy = { kind: Kind; title: string; file: string; size: number };

/** A copy as JSON may be longer than the copy (its line breaks and quotes are escaped). */
const BODY_BYTES = LIMITS.importBytes * 2 + 10_000;

/** What a title must not carry: control characters, line breaks, marks that turn the writing. */
const FORBIDDEN = /[\p{Cc}\p{Zl}\p{Zp}\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu;

/**
 * The copy in a request, checked: a kind that can be shared, a file that kind can read, no larger
 * than a tile's file may be. So nothing but a tile is ever kept here, and whoever opens the link
 * gets something their page can show.
 */
export async function copyOf(request: Request): Promise<Copy> {
	const tooLarge = () =>
		new ShareError(413, 'tile_too_large', `A copy can have ${LIMITS.importBytes} bytes at most.`);
	const invalid = (detail: string) => new ShareError(400, 'tile_invalid', detail);
	if (Number(request.headers.get('content-length') ?? 0) > BODY_BYTES) throw tooLarge();
	const body = await request.arrayBuffer();
	if (body.byteLength > BODY_BYTES) throw tooLarge();
	let sent: { kind?: unknown; title?: unknown; file?: unknown } | null;
	try {
		sent = JSON.parse(new TextDecoder().decode(body));
	} catch {
		throw invalid('Send { "kind", "title", "file" } as JSON.');
	}
	if (typeof sent?.title !== 'string' || typeof sent.file !== 'string' || !sent.file) {
		throw invalid('Send { "kind", "title", "file" } as JSON.');
	}
	const kind = sent.kind as Kind;
	const shared = Object.hasOwn(KIND_SHARED, String(kind)) ? KIND_SHARED[kind] : undefined;
	if (!shared) throw new ShareError(400, 'kind_unknown', 'A tile of this kind is not shared here.');
	const size = new TextEncoder().encode(sent.file).length;
	if (size > LIMITS.importBytes) throw tooLarge();
	try {
		const { records } = shared.read(sent.file);
		if (records.length > LIMITS.liveRecords) throw new Error('More records than a tile holds.');
	} catch (e) {
		throw invalid(e instanceof Error ? e.message : 'This is no copy of a tile.');
	}
	return { kind, title: cleanTitle(sent.title), file: sent.file, size };
}

/** A title that is safe to show and to save under. A stranger may have written it. */
export const cleanTitle = (title: string): string =>
	[...title.replace(FORBIDDEN, ' ').replace(/\s+/g, ' ').trim()].slice(0, LIMITS.title).join('') ||
	'Untitled';
