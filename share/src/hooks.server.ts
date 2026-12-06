import type { Handle } from '@sveltejs/kit/hooks';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { env } from './server/env.js';
import { answer } from './server/errors.js';
import { countUse } from './server/limit.js';
import { isToken } from './server/token.js';

/*
 * What every answer says. A shared tile's address is its only protection, so nothing may carry it
 * on: search engines are told to stay out (its page and its file), a link in it names no
 * referrer, and nobody in between keeps a copy.
 *
 * The service sets no cookie of its own. Cloudflare writes its bot check into the pages (Bot Fight
 * Mode, on purpose), and that sets one: „How it works“ and the privacy page say so.
 */
export const handle: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, async ({ request, locale }) => {
		const response = await answer(async () => {
			await countUse(env, event);
			return resolve(
				{ ...event, request },
				{ transformPageChunk: ({ html }) => html.replace('%paraglide.lang%', locale) }
			);
		});
		const { headers } = response;
		headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
		headers.set('X-Content-Type-Options', 'nosniff');
		headers.set('Referrer-Policy', 'no-referrer');
		// The frame a shared page runs in names more than these three (stranger-frame.ts): its own
		// list stays.
		if (!headers.has('Permissions-Policy')) {
			headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
		}
		// The home page and how it works may be found; a shared tile, and any address that could be
		// one, never.
		if (isToken(event.url.pathname.split('/')[1] ?? '') || response.status >= 400) {
			headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
			headers.set('Cache-Control', 'private, no-store');
		}
		return response;
	});
