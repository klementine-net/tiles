/*
 * Who may ask this server anything. The address it listens on picks one of two ways to run:
 *
 * - `local`: it listens on this machine only (127.0.0.1, ::1, localhost) and nobody signs in.
 *   Every request then has to name this machine in its Host header. A page from elsewhere
 *   whose name was pointed at this machine (DNS rebinding) names itself there and is refused,
 *   and so is a proxy on this machine that passes the world's requests on.
 * - `password`: it listens on any other address. Every request needs the session cookie
 *   (session.ts), except the sign-in page, what that page loads, and the two doors that carry
 *   a token of their own.
 *
 * In both, a request that says where it comes from (Origin) has to come from this app's own
 * pages when it goes to the database or changes something: the database answers any origin by
 * itself, so this is the one place that keeps another site's page out of it.
 *
 * Decisions are made on the parsed path (`pathOf`), never on the raw request line, so
 * `/mcp/../convex/x` is judged as what it is.
 */

/** Where the database is passed on under (src/lib/convex-url.ts names the same path). */
export const DATABASE_PATH = '/convex';

/** The sign-in page and where its form is sent (password mode). */
export const SIGN_IN_PATH = '/sign-in';
export const SIGN_OUT_PATH = '/sign-out';

/**
 * What an agent asks with a token of its own, or at an address it was given for one picture
 * (src/routes/api/pictures), so no session is needed.
 */
const TOKEN_DOORS = ['/mcp', '/api/push', '/api/pictures'];

/** What the sign-in page loads before anyone has signed in: the app's built files. */
const OPEN_PREFIXES = ['/_app/'];
const OPEN_FILES = ['/favicon.svg', '/favicon.ico', '/robots.txt'];

export type Mode = { kind: 'local' } | { kind: 'password'; signedIn: (cookie: string) => boolean };

export type Ask = {
	method: string;
	/** The request's target as it arrived (`req.url`). */
	url: string;
	host: string | undefined;
	origin: string | undefined;
	cookie: string | undefined;
	/** A WebSocket's opening request. */
	upgrade: boolean;
};

/** Why a request is turned away. `signIn` says a browser may be sent to the sign-in page. */
export type Refusal = { status: number; code: string; detail: string; signIn?: boolean };

/** The address a server binds to that only this machine can reach. */
export function isLoopbackAddress(address: string): boolean {
	const a = address.trim().toLowerCase();
	return a === 'localhost' || a === '::1' || a === '[::1]' || /^127(\.\d{1,3}){3}$/.test(a);
}

/** A Host header's name without its port, lower case; null when it is not a host at all. */
export function hostName(header: string | undefined): string | null {
	if (!header) return null;
	const host = header.trim().toLowerCase();
	const match = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:\d{1,5})?$/.exec(host);
	return match ? match[1] : null;
}

/** The path a request asks for, with `.` and `..` resolved; null when it cannot be read. */
export function pathOf(url: string): { path: string; search: string } | null {
	// An absolute target (`GET http://other/…`) or one that starts with `//` would be read as
	// another host's address: only a path is taken.
	if (!url.startsWith('/') || url.startsWith('//')) return null;
	try {
		const parsed = new URL(url, 'http://app.invalid');
		if (parsed.host !== 'app.invalid') return null;
		return { path: parsed.pathname, search: parsed.search };
	} catch {
		return null;
	}
}

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** Whether a path is the database's, and what the database is asked for then. */
export function databaseTarget(url: string): string | null {
	const target = pathOf(url);
	if (!target || !under(target.path, DATABASE_PATH)) return null;
	return (target.path.slice(DATABASE_PATH.length) || '/') + target.search;
}

/** Whether the request comes from one of this app's own pages (or does not say). */
function ownOrigin(ask: Ask): boolean {
	if (ask.origin === undefined) return true;
	try {
		return new URL(ask.origin).host === ask.host?.trim().toLowerCase();
	} catch {
		// `Origin: null` (a sandboxed frame, a file) and anything unreadable is somebody else.
		return false;
	}
}

const reads = (method: string) => method === 'GET' || method === 'HEAD' || method === 'OPTIONS';

/** Null when the request may pass; otherwise why not. One function for requests and upgrades. */
export function check(ask: Ask, mode: Mode): Refusal | null {
	const target = pathOf(ask.url);
	if (!target) {
		return { status: 400, code: 'path_invalid', detail: 'This address cannot be read.' };
	}
	const { path } = target;
	const database = under(path, DATABASE_PATH);

	if (mode.kind === 'local') {
		const name = hostName(ask.host);
		if (!name || !isLoopbackAddress(name)) {
			return {
				status: 403,
				code: 'host_not_allowed',
				detail: 'This server runs for this machine only. Open it as http://localhost.'
			};
		}
	}

	// A token door answers for itself: an agent has no page and no cookie.
	const door = TOKEN_DOORS.some((d) => under(path, d));

	if ((database || ask.upgrade || (!reads(ask.method) && !door)) && !ownOrigin(ask)) {
		return {
			status: 403,
			code: 'origin_not_allowed',
			detail: 'This request comes from another site.'
		};
	}

	if (mode.kind === 'password' && !door) {
		const open =
			path === SIGN_IN_PATH ||
			path === SIGN_OUT_PATH ||
			OPEN_FILES.includes(path) ||
			OPEN_PREFIXES.some((prefix) => path.startsWith(prefix));
		if (!open && !mode.signedIn(ask.cookie ?? '')) {
			return {
				status: 401,
				code: 'sign_in_required',
				detail: 'Sign in to open this.',
				signIn: !database && !ask.upgrade && reads(ask.method)
			};
		}
	}
	return null;
}
