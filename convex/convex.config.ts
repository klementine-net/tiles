import presence from '@convex-dev/presence/convex.config.js';
import { defineApp } from 'convex/server';
import { v } from 'convex/values';

// Typed environment, read as `env` from ./_generated/server. DEV_USER_ID is set on local
// deployments only: without a Kinde token, functions act as this user (lib/auth.ts), named
// DEV_USER_NAME (the one server sets it to the computer's name for its person, server/start.ts).
// KINDE_UNMAPPED_ORGS names the Kinde organisations (codes, comma-separated) that never become
// a workspace: Kinde's default organisation above all, which takes every sign-up it cannot
// place, so mapping it would put strangers in one workspace. Until this is set, no organisation
// becomes a workspace at all (lib/auth.ts). SHARE_URL is the sharing service tiles are shared
// to by link (sharing.ts); without it no tile leaves this deployment that way.
const app = defineApp({
	env: {
		DEV_USER_ID: v.optional(v.string()),
		DEV_USER_NAME: v.optional(v.string()),
		KINDE_UNMAPPED_ORGS: v.optional(v.string()),
		SHARE_URL: v.optional(v.string())
	}
});
// Who is in an artifact right now (convex/presence.ts wraps it; clients never call it).
app.use(presence);
export default app;
