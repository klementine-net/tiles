import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { errorId, logFailure } from '#lib/error-id.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { cookieMaxAge, cookieName } from '#lib/paraglide/runtime.js';
import { viewerOf } from '#lib/server/session.js';

// The language (see the strategy in vite.config.ts): the cookie, else the browser's preference.
// The answer is written into the cookie, so the browser picks the same one after loading and the
// page hydrates without switching language. Then who is asking (src/lib/server/session.ts).
/**
 * What a page tells the browser about frames. No page may load an address into a frame; the
 * one frame a page has, a page tile's, is written into the page itself. The exception is the
 * desktop window's own page, whose tabs are pages of this app in frames. And every page may
 * be put into a frame by this app alone, so no other site can show it under its own pixels.
 */
const framePolicy = (desktop: boolean) =>
	`frame-src ${desktop ? "'self'" : "'none'"}; frame-ancestors 'self'`;

export const handle: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, async ({ request, locale }) => {
		event.locals.viewer = viewerOf(event.cookies);
		// A browser says what a document is fetched for. In a frame it is a tab of the desktop
		// window (only this app may frame its pages, see below), whose rail is the window's own.
		event.locals.embedded = event.request.headers.get('sec-fetch-dest') === 'iframe';
		if (event.cookies.get(cookieName) !== locale)
			event.cookies.set(cookieName, locale, {
				path: '/',
				maxAge: cookieMaxAge,
				httpOnly: false,
				sameSite: 'lax'
			});
		const response = await resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) => html.replace('%paraglide.lang%', locale)
			}
		);
		// A link or a redirect inside a page tile's frame then loads nothing. The browser may
		// still look the host up before it refuses (src/lib/kinds/page/frame.ts says what holds
		// and what does not).
		if (response.headers.get('content-type')?.startsWith('text/html')) {
			response.headers.set('Content-Security-Policy', framePolicy(event.route.id === '/desktop'));
		}
		return response;
	});

// A failure nobody expected, on the server: a reference for the error page, the details in the
// Worker's log (observability in wrangler.jsonc keeps it); its message never reaches the browser.
// An app's own error(), a framework error (a 404) and a validation answer are left as they are.
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	const id = errorId();
	logFailure(id, 'server', event.url.pathname, error);
	return { id };
};
