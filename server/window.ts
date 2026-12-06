/*
 * Bringing the desktop app's window forward from the server it started. The app says in
 * `TILES_APP` where its program is; running that a second time reaches the first one, which
 * comes forward on the page it is given and ends the second (src-tauri/src/background.rs).
 */
import { execFile } from 'node:child_process';
import type { ShowWindow } from '../src/lib/server/window.ts';

/** How long the second launch may take before it is given up. */
const PATIENCE = 10_000;

/** The way to this server's window; undefined where the desktop app did not start it. */
export function windowOf(env: NodeJS.ProcessEnv): ShowWindow | undefined {
	const app = env.TILES_APP;
	if (!app) return undefined;
	return (page) =>
		new Promise((resolve, reject) => {
			execFile(app, ['--show', page], { timeout: PATIENCE }, (error) =>
				error ? reject(error) : resolve()
			);
		});
}
