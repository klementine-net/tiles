import { browser } from '$app/env';
import { PUBLIC_CONVEX_URL } from '$app/env/public';

/** The database's own address on this machine when nothing names another (server/start.ts). */
export const LOCAL_DATABASE = 'http://127.0.0.1:3210';

/**
 * Where the browser finds the database. An address that was set wins (development, or a
 * database hosted elsewhere). Without one the database runs beside the app, and the browser
 * asks the app's own address under /convex, which the server passes on (server/gate.ts names
 * the same path): the app then works on an address nobody knew when it was built.
 *
 * While a page is rendered on the server no connection is opened; the client only wants a
 * well-formed address there.
 */
export function convexUrl(): string {
	if (PUBLIC_CONVEX_URL) return PUBLIC_CONVEX_URL;
	return browser ? `${location.origin}/convex` : LOCAL_DATABASE;
}
