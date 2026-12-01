import { json, type RequestHandler } from '@sveltejs/kit';
import { idToken } from '#lib/server/session.js';

/**
 * The ID token for the browser's Convex client (the layout's setupAuth). `{ token: null }` means
 * signed out: no Kinde, no session, or a refresh Kinde refused (the session is then cleared).
 */
export const GET: RequestHandler = async ({ url, cookies }) =>
	json({ token: await idToken(cookies, url.searchParams.has('refresh')) });
