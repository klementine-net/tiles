/*
 * Whether a newer version of Tiles is out, as the app's server tells its pages
 * (src/routes/api/update, docs/desktop.md, New versions). Plain code: the server, the page and a
 * node test use it.
 */

/**
 * Where a person downloads the newest version. It is written here and nowhere else: a page
 * never shows an address another server sent.
 */
export const RELEASES_PAGE = 'https://github.com/klementine-net/tiles/releases/latest';

/**
 * What the server answers, one of four:
 *
 *   off      this copy is not one somebody downloaded (a host, a checkout): nobody is asked
 *   unknown  the newest version could not be asked for (no network, or the answer was refused)
 *   current  this is the newest version
 *   newer    a newer version is out, `latest`
 */
export type UpdateAnswer =
	| { state: 'off' }
	| { state: 'unknown' }
	| { state: 'current' }
	| { state: 'newer'; latest: string };

const VERSION = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;

/** A version's three numbers (a `v` in front is fine); null for anything else. */
export function versionOf(text: unknown): [number, number, number] | null {
	const match = typeof text === 'string' ? VERSION.exec(text.trim()) : null;
	return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** Whether `candidate` is a later version than `current`: as numbers, so 0.0.10 is after 0.0.9. */
export function newerThan(candidate: string, current: string): boolean {
	const a = versionOf(candidate);
	const b = versionOf(current);
	if (!a || !b) return false;
	for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
	return false;
}

/** What a page takes for the server's answer: one of the four, or null. */
export function updateAnswer(data: unknown): UpdateAnswer | null {
	const d = data as Record<string, unknown> | null;
	if (!d || typeof d !== 'object') return null;
	if (d.state === 'off' || d.state === 'unknown' || d.state === 'current') {
		return { state: d.state };
	}
	if (d.state === 'newer') {
		const latest = versionOf(d.latest);
		return latest ? { state: 'newer', latest: latest.join('.') } : null;
	}
	return null;
}
