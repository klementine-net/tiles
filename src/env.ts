import { defineEnvVars } from '@sveltejs/kit/env';

// An empty or missing value means "not set up": the app then runs as the local dev user.
const optional = (value: string | undefined) => value || undefined;

/**
 * The app's environment (SvelteKit 3: `$app/env/public`, `$app/env/private`). Locally,
 * `pnpm convex` writes PUBLIC_CONVEX_URL into .env.local; the self-contained server sets none. The Kinde variables stay empty until the
 * Kinde app exists; see docs/sign-in.md.
 */
export const variables = defineEnvVars({
	PUBLIC_CONVEX_URL: {
		public: true,
		schema: (value: string | undefined) => value || '',
		description:
			'The Convex deployment (http://127.0.0.1:3240 in development). Empty: the database is beside the app, under the app’s own address (server/start.ts).'
	},
	CONVEX_INTERNAL_URL: {
		schema: optional,
		description:
			'How the server itself reaches the database when it runs beside the app (set by server/start.ts).'
	},
	KINDE_ISSUER_URL: {
		schema: optional,
		description: 'The Kinde domain, e.g. https://example.kinde.com. Empty: sign-in is off.'
	},
	KINDE_CLIENT_ID: { schema: optional, description: 'The Kinde back-end app’s client id.' },
	KINDE_CLIENT_SECRET: { schema: optional, description: 'The Kinde back-end app’s client secret.' },
	KINDE_M2M_CLIENT_ID: {
		schema: optional,
		description:
			'A Kinde machine-to-machine app that may invite (scopes create, read and delete organization_invites). Empty: inviting is off.'
	},
	KINDE_M2M_CLIENT_SECRET: { schema: optional, description: 'That app’s client secret.' },
	KINDE_INVITE_ROLES: {
		schema: optional,
		description:
			'The role keys every invitation carries, comma-separated (Kinde requires the field). Empty: inviting is off.'
	}
});
