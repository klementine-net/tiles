import type { Cookies } from '@sveltejs/kit';
import type { Viewer } from '#lib/viewer.js';
import { kindeConfigured, refresh, type LoginAttempt, type Tokens } from './kinde.js';

const SESSION = 'tiles_session';
const LOGIN = 'tiles_login';
const COOKIE = { path: '/', httpOnly: true, sameSite: 'lax' } as const;
// As long as Kinde's refresh token lives (its default: 30 days).
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

const encode = (value: unknown) => btoa(JSON.stringify(value));
function decode<T>(raw: string | undefined): T | null {
	if (!raw) return null;
	try {
		return JSON.parse(atob(raw)) as T;
	} catch {
		return null;
	}
}

export const readTokens = (cookies: Cookies) => decode<Tokens>(cookies.get(SESSION));
export const writeTokens = (cookies: Cookies, tokens: Tokens) =>
	cookies.set(SESSION, encode(tokens), { ...COOKIE, maxAge: SESSION_MAX_AGE });
export const clearTokens = (cookies: Cookies) => cookies.delete(SESSION, COOKIE);

// Refresh a minute before the ID token runs out, so Convex never sees an expired one.
const MARGIN_MS = 60_000;

/**
 * The session's ID token, refreshed when it is about to run out (or when `force` asks). Null
 * means signed out: no Kinde, no session, or a refresh Kinde refused (the session is then
 * cleared). The browser's Convex client gets it through /api/token; server routes that act for
 * the person use it to ask Convex as them.
 */
export async function idToken(cookies: Cookies, force = false): Promise<string | null> {
	if (!kindeConfigured()) return null;
	const tokens = readTokens(cookies);
	if (!tokens) return null;
	if (!force && tokens.expiresAt - MARGIN_MS > Date.now()) return tokens.idToken;
	if (!tokens.refreshToken) {
		clearTokens(cookies);
		return null;
	}
	try {
		const fresh = await refresh(tokens.refreshToken);
		writeTokens(cookies, fresh);
		return fresh.idToken;
	} catch (e) {
		console.error('[auth] refresh failed', e);
		clearTokens(cookies);
		return null;
	}
}

// Only same-site paths: an open redirect would let a link send people elsewhere after sign-in.
export const safeReturnTo = (raw: string | null) =>
	raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/';

export const readLoginAttempt = (cookies: Cookies) => decode<LoginAttempt>(cookies.get(LOGIN));
export const writeLoginAttempt = (cookies: Cookies, attempt: LoginAttempt) =>
	cookies.set(LOGIN, encode(attempt), { ...COOKIE, maxAge: 60 * 10 });
export const clearLoginAttempt = (cookies: Cookies) => cookies.delete(LOGIN, COOKIE);

// The ID token's claims, for display only: Convex verifies the signature on every call.
function claimsOf(idToken: string): Record<string, unknown> {
	try {
		const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
		const bytes = Uint8Array.from(atob(payload), (ch) => ch.charCodeAt(0));
		return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
	} catch {
		return {};
	}
}

const text = (v: unknown) => (typeof v === 'string' && v ? v : null);

export function viewerOf(cookies: Cookies): Viewer {
	if (!kindeConfigured()) return { kind: 'dev' };
	const tokens = readTokens(cookies);
	if (!tokens) return { kind: 'signed-out' };
	const c = claimsOf(tokens.idToken);
	const name =
		text(c.name) ?? ([text(c.given_name), text(c.family_name)].filter(Boolean).join(' ') || null);
	return {
		kind: 'signed-in',
		name,
		email: text(c.email),
		picture: text(c.picture)
	};
}
