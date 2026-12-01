import type { Viewer } from '#lib/viewer.js';
import type { SettingsSection } from './routes/_lib/settings.js';

declare global {
	/** The package's version, set at build (vite.config.ts). */
	const __APP_VERSION__: string;
	/** The commit the build was made from, short; `dev` outside a git checkout. */
	const __APP_COMMIT__: string;
	namespace App {
		/** `code` is the machine-readable cause (e.g. `artifact_not_found`); pages branch on it, never on `message`. */
		interface Error {
			message: string;
			code?: string;
			/** The reference of an unexpected failure (hooks), shown so a person can quote it. */
			id?: string;
		}
		interface Locals {
			/** Who is asking: a Kinde user, the local dev user, or nobody. Set in hooks.server.ts. */
			viewer: Viewer;
			/**
			 * The page is being loaded into a frame: a tab of the desktop window, the only thing
			 * that may frame a page of this app. It is then rendered without the rail.
			 */
			embedded: boolean;
		}
		interface PageState {
			/** Settings is open on this section (src/routes/_lib/settings.ts). */
			settings?: SettingsSection;
		}
	}
}
export {};
