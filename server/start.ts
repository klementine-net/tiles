/*
 * The whole app as one process to start: `node server/start.ts` (after `pnpm build`).
 *
 *   1. the database beside the app, its data in DATA_DIR (backend.ts); its program is
 *      fetched first, once, where this machine has none (program.ts)
 *   2. its functions, pushed when they changed since this folder's last start
 *   3. the app on one port, which also passes the database's requests on (serve.ts)
 *
 * What it reads from the environment, all optional:
 *   PORT              the one port (3000)
 *   HOST              the address to listen on (127.0.0.1: this machine only)
 *   DATA_DIR          where the data lives (./data beside the app)
 *   CONVEX_BIN        the database program; else the one kept on this machine, fetched once
 *   CONVEX_PORT       the database's own port on this machine (3210), and CONVEX_SITE_PORT (3211)
 *   ORIGIN            the app's public address, when the host's proxy does not say it
 *   SHARE_URL         the sharing service tiles are shared to by link (docs/sharing.md); unset
 *                     or `off`: no tile can be shared by link (sharing is off for now)
 *   TILES_APP         the desktop app's program, when it started this (window.ts, report.ts)
 *
 * Listening on this machine only, nobody signs in: whoever opens it is its one person.
 */
import { existsSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBackend, type RunningBackend } from './backend.ts';
import { isLoopbackAddress, type Mode } from './gate.ts';
import { databaseProgram } from './program.ts';
import { reportOf } from './report.ts';
import { LIMITS } from '../src/lib/errors.ts';
import { setReportSource } from '../src/lib/server/report.ts';
import { setShowWindow } from '../src/lib/server/window.ts';
import { computerName } from './person.ts';
import { serve } from './serve.ts';
import { StartError, STOPPED, stoppedCode } from './start-error.ts';
import { windowOf } from './window.ts';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const env = process.env;

const number = (name: string, fallback: number): number => {
	const value = Number(env[name] ?? fallback);
	if (!Number.isInteger(value) || value < 1 || value > 65535) {
		throw new Error(`${name} must be a port number, not "${env[name]}".`);
	}
	return value;
};

/** Rejects when the port is taken, before the database is started for nothing. */
function free(port: number, host: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const probe = net.createServer();
		probe.once('error', (e: NodeJS.ErrnoException) =>
			reject(
				e.code === 'EADDRINUSE'
					? new StartError('port_taken', `Port ${port} is taken. Set PORT to a free one.`, {
							cause: e
						})
					: e
			)
		);
		probe.listen(port, host, () => probe.close(() => resolve()));
	});
}

const dataDir = resolve(env.DATA_DIR ?? join(root, 'data'));

/** The database, once it runs: whatever fails after that has to stop it again. */
let backend: RunningBackend | null = null;

async function main(): Promise<void> {
	const host = env.HOST ?? '127.0.0.1';
	const port = number('PORT', 3000);
	if (!existsSync(join(root, 'build', 'handler.js'))) {
		throw new Error('The app is not built yet. Run `pnpm build` first.');
	}
	if (!isLoopbackAddress(host)) {
		throw new Error(
			`HOST=${host} would open this to other machines, and nobody signs in here. Leave HOST unset to use it on this machine.`
		);
	}
	const mode: Mode = { kind: 'local' };
	await free(port, host);

	const convexPort = number('CONVEX_PORT', 3210);
	// Everything that can refuse the start without the network has been asked by now.
	const bin = await databaseProgram({ env, log: (line) => console.log(`[start] ${line}`) });
	const person = computerName(LIMITS.personName);
	backend = await startBackend({
		bin,
		dataDir,
		port: convexPort,
		sitePort: number('CONVEX_SITE_PORT', 3211),
		root,
		// Nobody signs in: every caller is the one person of this instance (convex/lib/auth.ts),
		// shown by the computer's name for this account (person.ts) until they choose another.
		// The functions insist that the sign-in provider's two names exist, so they say "none".
		variables: {
			KINDE_ISSUER_URL: 'unconfigured',
			KINDE_CLIENT_ID: 'unconfigured',
			DEV_USER_ID: 'owner',
			...(person ? { DEV_USER_NAME: person } : {}),
			// Where tiles are shared to by link, when the person shares one (convex/lib/share.ts).
			// Sharing is off for now: only a service named here turns it on.
			SHARE_URL: env.SHARE_URL || 'off'
		}
	});

	// The app's own server-side calls go straight to the database beside it, and the browser
	// asks this server (src/lib/convex-url.ts). A database address left in the environment (a
	// development shell's) would send the browser to another database than the agents'.
	env.CONVEX_INTERNAL_URL = backend.url;
	delete env.PUBLIC_CONVEX_URL;
	// An agent can bring the desktop app's window forward, where there is one (tiles_show).
	setShowWindow(windowOf(env));
	// And a report of a problem made in that window carries the end of this server's log.
	setReportSource(reportOf(env, dataDir));
	let server;
	try {
		server = await serve({
			host,
			port,
			root,
			backend: { host: '127.0.0.1', port: convexPort },
			mode
		});
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
			throw new StartError('port_taken', `Port ${port} is taken. Set PORT to a free one.`, {
				cause: e
			});
		}
		throw e;
	}
	const shown = host === '127.0.0.1' || host === '::1' ? 'localhost' : host;
	console.log(`[start] open http://${shown}:${port}`);
	console.log(`[start] agents connect to http://${shown}:${port}/mcp (a token: Settings, Agents)`);

	let stopping = false;
	const stop = (code: number) => {
		if (stopping) return;
		stopping = true;
		server.close();
		server.closeAllConnections();
		void stopDatabase().then(() => process.exit(code));
	};
	process.on('SIGINT', () => stop(0));
	process.on('SIGTERM', () => stop(0));
	void backend.exited.then((code) => {
		if (stopping) return;
		console.error(`[start] the database stopped (exit ${code}). Stopping.`);
		stop(1);
	});
}

/** Stops the database and waits until it is gone, ten seconds at most. */
async function stopDatabase(): Promise<void> {
	if (!backend) return;
	backend.stop();
	await Promise.race([
		backend.exited,
		new Promise((resolve) => setTimeout(resolve, 10_000).unref())
	]);
}

main().catch(async (e) => {
	// The code first, for the desktop app's start page (server/start-error.ts), then the reason.
	console.error(`[start] ${STOPPED} ${stoppedCode(e, dataDir)}`);
	console.error(`[start] ${e instanceof Error ? e.message : String(e)}`);
	await stopDatabase();
	process.exit(1);
});
