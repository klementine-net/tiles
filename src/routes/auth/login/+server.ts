import { redirect, type RequestHandler } from '@sveltejs/kit';
import { authorizationUrl, kindeConfigured } from '#lib/server/kinde.js';
import { loginWish } from '#lib/server/kinde-flow.js';
import { safeReturnTo, writeLoginAttempt } from '#lib/server/session.js';

/**
 * Start sign-in: off to Kinde with PKCE; `?returnTo=/a/…` brings the person back where they
 * were. The query also says what they came for (kinde-flow.ts): `?signup` registers and makes
 * an organisation (their workspace), `?org=<code>` signs in to one of several, and
 * `?invitation_code=…` is how Kinde sends an invitee here (this route is the "Application
 * login URI" of the Kinde application invitations use).
 */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const returnTo = safeReturnTo(url.searchParams.get('returnTo'));
	if (!kindeConfigured()) redirect(303, returnTo);
	const { url: to, attempt } = await authorizationUrl(
		`${url.origin}/auth/callback`,
		returnTo,
		loginWish(url.searchParams)
	);
	writeLoginAttempt(cookies, attempt);
	redirect(303, to);
};
