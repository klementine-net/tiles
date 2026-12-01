import { error, redirect, type RequestHandler } from '@sveltejs/kit';
import { finishLogin, kindeConfigured } from '#lib/server/kinde.js';
import { clearLoginAttempt, readLoginAttempt, writeTokens } from '#lib/server/session.js';

/** Kinde sends the person back here with a code; we swap it for tokens and start the session. */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const attempt = readLoginAttempt(cookies);
	clearLoginAttempt(cookies);
	if (!kindeConfigured() || !attempt) {
		error(400, { message: 'Sign-in did not start here. Please try again.', code: 'login_failed' });
	}
	let tokens;
	try {
		tokens = await finishLogin(url, `${url.origin}/auth/callback`, attempt);
	} catch (e) {
		console.error('[auth] callback failed', e);
		error(400, { message: 'Sign-in did not work. Please try again.', code: 'login_failed' });
	}
	writeTokens(cookies, tokens);
	redirect(303, attempt.returnTo);
};
