import * as oauth from 'oauth4webapi';
import {
	KINDE_CLIENT_ID,
	KINDE_CLIENT_SECRET,
	KINDE_INVITE_ROLES,
	KINDE_ISSUER_URL,
	KINDE_M2M_CLIENT_ID,
	KINDE_M2M_CLIENT_SECRET
} from '$app/env/private';
import type { AdminConfig } from './kinde-admin.js';
import { wishParams, type LoginWish } from './kinde-flow.js';

/**
 * Sign-in with Kinde over plain OpenID Connect (authorization code + PKCE), via oauth4webapi: no
 * SDK, so it runs the same on a Cloudflare Worker and in `vite dev`, and doesn't depend on
 * SvelteKit 2's `$env` modules (Kinde's SvelteKit SDK does). The ID token is what Convex checks
 * (convex/auth.config.ts). Unverified until the Kinde app exists; see docs/sign-in.md.
 */

/** Kinde is on when all three variables are set; otherwise the app runs as the local dev user. */
export function kindeConfigured(): boolean {
	return !!KINDE_ISSUER_URL && !!KINDE_CLIENT_ID && !!KINDE_CLIENT_SECRET;
}

/**
 * What inviting needs: sign-in itself, plus a machine-to-machine application and the role keys
 * an invitation carries. Null: inviting is off on this server.
 */
export function adminConfig(): AdminConfig | null {
	const roles = (KINDE_INVITE_ROLES ?? '')
		.split(',')
		.map((role) => role.trim())
		.filter(Boolean);
	if (!kindeConfigured() || !KINDE_M2M_CLIENT_ID || !KINDE_M2M_CLIENT_SECRET || !roles.length) {
		return null;
	}
	return {
		issuer: KINDE_ISSUER_URL!.replace(/\/+$/, ''),
		clientId: KINDE_M2M_CLIENT_ID,
		clientSecret: KINDE_M2M_CLIENT_SECRET,
		roles
	};
}

const SCOPE = 'openid profile email offline';

let discovered: Promise<oauth.AuthorizationServer> | undefined;

/** Kinde's endpoints, fetched once per isolate. */
function server(): Promise<oauth.AuthorizationServer> {
	discovered ??= (async () => {
		const issuer = new URL(KINDE_ISSUER_URL!);
		const response = await oauth.discoveryRequest(issuer, { algorithm: 'oidc' });
		return oauth.processDiscoveryResponse(issuer, response);
	})().catch((e) => {
		discovered = undefined;
		throw e;
	});
	return discovered;
}

const client = (): oauth.Client => ({ client_id: KINDE_CLIENT_ID! });
const clientAuth = () => oauth.ClientSecretPost(KINDE_CLIENT_SECRET!);

/** What the login step keeps (in a short-lived cookie) for the callback to check. */
export type LoginAttempt = { state: string; nonce: string; verifier: string; returnTo: string };

export async function authorizationUrl(
	redirectUri: string,
	returnTo: string,
	wish: LoginWish = { kind: 'sign-in' }
): Promise<{ url: URL; attempt: LoginAttempt }> {
	const as = await server();
	const verifier = oauth.generateRandomCodeVerifier();
	const attempt: LoginAttempt = {
		state: oauth.generateRandomState(),
		nonce: oauth.generateRandomNonce(),
		verifier,
		returnTo
	};
	const url = new URL(as.authorization_endpoint!);
	url.search = new URLSearchParams({
		client_id: KINDE_CLIENT_ID!,
		redirect_uri: redirectUri,
		response_type: 'code',
		scope: SCOPE,
		state: attempt.state,
		nonce: attempt.nonce,
		code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
		code_challenge_method: 'S256',
		// Into which organisation, a new one, or the one an invitation names (kinde-flow.ts).
		...wishParams(wish)
	}).toString();
	return { url, attempt };
}

/** The tokens a session keeps. `expiresAt` is the ID token's expiry (ms). */
export type Tokens = { idToken: string; refreshToken?: string; expiresAt: number };

function tokensOf(result: oauth.TokenEndpointResponse, previousRefresh?: string): Tokens {
	const claims = oauth.getValidatedIdTokenClaims(result);
	if (!result.id_token || !claims) throw new Error('Kinde returned no ID token.');
	return {
		idToken: result.id_token,
		refreshToken: result.refresh_token ?? previousRefresh,
		expiresAt: claims.exp * 1000
	};
}

/** Callback: exchange the code for tokens. Throws on any mismatch (state, nonce, issuer). */
export async function finishLogin(
	callbackUrl: URL,
	redirectUri: string,
	attempt: LoginAttempt
): Promise<Tokens> {
	const as = await server();
	const params = oauth.validateAuthResponse(as, client(), callbackUrl, attempt.state);
	const response = await oauth.authorizationCodeGrantRequest(
		as,
		client(),
		clientAuth(),
		params,
		redirectUri,
		attempt.verifier
	);
	const result = await oauth.processAuthorizationCodeResponse(as, client(), response, {
		expectedNonce: attempt.nonce,
		requireIdToken: true
	});
	return tokensOf(result);
}

/** A fresh ID token from the refresh token. */
export async function refresh(refreshToken: string): Promise<Tokens> {
	const as = await server();
	const response = await oauth.refreshTokenGrantRequest(as, client(), clientAuth(), refreshToken);
	const result = await oauth.processRefreshTokenResponse(as, client(), response);
	return tokensOf(result, refreshToken);
}

/** Kinde's logout ends its own session too, then comes back to `returnTo`. */
export function logoutUrl(returnTo: string): URL {
	const url = new URL('/logout', KINDE_ISSUER_URL!);
	url.searchParams.set('redirect', returnTo);
	return url;
}
