import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const NAME = 'tiles-share';
const WRANGLER = fileURLToPath(
	new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url)
);

/**
 * Runs wrangler for this service; answers what it printed, or lets it talk (`show`). When it
 * fails it has already said why: the script ends there, without a trace of its own.
 */
export function wrangler(args, { show = false } = {}) {
	try {
		return execFileSync(process.execPath, [WRANGLER, ...args], {
			cwd: root,
			encoding: 'utf8',
			stdio: show ? 'inherit' : ['ignore', 'pipe', 'inherit']
		});
	} catch (e) {
		console.error(`\nStopped: wrangler ${args.slice(0, 3).join(' ')} did not work.`);
		process.exit(e.status || 1);
	}
}
