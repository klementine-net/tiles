import { CONVEX_INTERNAL_URL } from '$app/env/private';
import { PUBLIC_CONVEX_URL } from '$app/env/public';
import { LOCAL_DATABASE } from '#lib/convex-url.js';

/**
 * Where the server finds the database for its own calls (the agent door, invitations): the
 * one beside the app when there is one, else the address the browser uses too.
 */
export const serverConvexUrl = (): string =>
	CONVEX_INTERNAL_URL ?? (PUBLIC_CONVEX_URL || LOCAL_DATABASE);
