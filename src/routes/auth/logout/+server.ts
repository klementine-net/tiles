import { redirect, type RequestHandler } from '@sveltejs/kit';
import { kindeConfigured, logoutUrl } from '#lib/server/kinde.js';
import { clearTokens } from '#lib/server/session.js';

/** Sign out here and at Kinde. A POST, so a link or an image can't sign anyone out. */
export const POST: RequestHandler = ({ url, cookies }) => {
	clearTokens(cookies);
	redirect(303, kindeConfigured() ? logoutUrl(url.origin) : '/');
};
