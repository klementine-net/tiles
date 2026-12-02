/** The person using the app, as the chrome shows them (the account row). */
export type User = {
	name: string | null;
	email: string | null;
	/** An avatar URL (Kinde's `picture` claim, often a social provider's photo). */
	picture: string | null;
};

/**
 * Who is asking, as the pages see it (made on the server, src/lib/server/session.ts). Exactly one of:
 * - `dev`: Kinde isn't set up; everyone is the local dev user (Convex's DEV_USER_ID);
 * - `signed-out`: Kinde is on and there is no session;
 * - `signed-in`: Kinde is on and the session holds an ID token.
 */
export type Viewer = { kind: 'dev' } | { kind: 'signed-out' } | (User & { kind: 'signed-in' });

/**
 * The user a viewer shows, null signed out. `name` is the one the database knows them by
 * (`account.me`: chosen in Settings, else the sign-in's, or on one's own computer the
 * computer's); undefined while it loads, when a signed-in person shows the session's name and
 * the local person none yet.
 */
export function userOf(viewer: Viewer, name: string | undefined): User | null {
	if (viewer.kind === 'signed-out') return null;
	if (viewer.kind === 'dev') return { name: name ?? null, email: null, picture: null };
	return { name: name ?? viewer.name, email: viewer.email, picture: viewer.picture };
}
