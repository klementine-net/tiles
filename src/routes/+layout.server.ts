import { adminConfig } from '#lib/server/kinde.js';
import type { LayoutServerLoad } from './$types';

/**
 * Who is asking (hooks.server.ts), for every page; and whether this server can invite people
 * into a workspace (src/routes/api/invites), for Settings, which opens over any page.
 */
export const load: LayoutServerLoad = ({ locals }) => ({
	viewer: locals.viewer,
	invites: adminConfig() !== null,
	// A tab of the desktop window: the page is drawn without a rail of its own (hooks.server.ts).
	embedded: locals.embedded
});
