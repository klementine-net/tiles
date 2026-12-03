import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmodSync, existsSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/*
 * A real database behind its real MCP server, for a test: Postgres in a container, and Google's
 * MCP Toolbox for Databases (https://github.com/googleapis/mcp-toolbox) in front of it, both on
 * ports of this machine only and gone when the test is over. The Toolbox signs in as a role
 * that can only read, as a connection's credential should. Both run as children of the test and
 * in its process group, so Ctrl-C ends them too.
 */

const IMAGE = 'postgres:17-alpine';
/** How long each of the two may take to be ready (the image is fetched the first time). */
const READY_MS = 120_000;

export type Servers = { url: string; close: () => Promise<void> };

/** A child process with everything it wrote, for the error when it does not come up. */
function start(command: string, args: string[], env: Record<string, string> = {}) {
	const child = spawn(command, args, {
		env: { ...process.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	let said = '';
	const hear = (chunk: Buffer) => (said = (said + chunk.toString()).slice(-4000));
	child.stdout.on('data', hear);
	child.stderr.on('data', hear);
	child.on('error', (e) => (said += `\n${e.message}`));
	return { child, said: () => said };
}

/** Runs a command to its end and answers what it wrote; throws when it fails. */
async function run(command: string, args: string[], input?: string): Promise<string> {
	const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
	let out = '';
	let err = '';
	child.stdout.on('data', (chunk) => (out += chunk));
	child.stderr.on('data', (chunk) => (err += chunk));
	child.stdin.on('error', () => undefined);
	child.stdin.end(input);
	const [code] = (await once(child, 'close')) as [number | null];
	if (code !== 0) throw new Error(`${command} ${args[0]} failed: ${err.trim() || `exit ${code}`}`);
	return out;
}

async function stop(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
	const closed = once(child, 'exit');
	child.kill(signal);
	await Promise.race([closed, wait(10_000, undefined, { ref: false })]);
	if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
}

/** Asks until it answers, the process behind it ends, or the time is up. */
async function ready(
	what: string,
	started: { child: ChildProcess; said: () => string },
	ask: () => Promise<unknown>
): Promise<void> {
	const until = Date.now() + READY_MS;
	for (;;) {
		try {
			await ask();
			return;
		} catch (e) {
			const ended = started.child.exitCode !== null || started.child.pid === undefined;
			if (ended || Date.now() > until) {
				throw new Error(
					`${what} ${ended ? 'ended' : 'was not ready in time'}: ${started.said().trim() || e}`,
					{ cause: e }
				);
			}
		}
		await wait(200);
	}
}

/**
 * The Toolbox's program for this system, from its package. Started itself and not through the
 * package's launcher, which passes no signal on: ended, it would leave the program running.
 */
function toolboxProgram(): string {
	const system = `${process.platform}-${process.arch}`;
	const file = process.platform === 'win32' ? 'toolbox.exe' : 'toolbox';
	const path = fileURLToPath(
		new URL(`node_modules/@toolbox-sdk/server-${system}/bin/${file}`, import.meta.url)
	);
	if (!existsSync(path)) {
		throw new Error(
			`The MCP Toolbox for ${system} is not installed. \`pnpm test:database\` installs it, where there is one.`
		);
	}
	// npm packages do not keep who may run a file.
	if (process.platform !== 'win32') chmodSync(path, 0o755);
	return path;
}

async function freePort(): Promise<number> {
	const server = createServer();
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address() as AddressInfo;
	server.close();
	await once(server, 'close');
	return port;
}

/**
 * Starts both, with `setup` run in the database by its owner first. Needs Docker; says so when
 * it is not there.
 */
export async function startServers(setup: string): Promise<Servers> {
	await run('docker', ['version', '--format', '{{.Server.Version}}']).catch((e) => {
		throw new Error(`This test needs Docker running, for its Postgres. ${(e as Error).message}`);
	});
	const name = `tiles-test-${randomBytes(6).toString('hex')}`;
	const password = randomBytes(12).toString('hex');
	const postgres = start('docker', [
		...['run', '--rm', '--name', name, '--tmpfs', '/var/lib/postgresql/data'],
		...['-e', `POSTGRES_PASSWORD=${password}`, '-p', '127.0.0.1::5432', IMAGE]
	]);
	// SIGINT is Postgres' quick end: it does not wait for who is still connected.
	const closePostgres = () => stop(postgres.child, 'SIGINT');
	try {
		// Over TCP: while it sets itself up, Postgres answers on its socket only, and then starts again.
		const psql = ['exec', '-i', '-e', `PGPASSWORD=${password}`, name, 'psql'];
		const as = ['-h', '127.0.0.1', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'];
		await ready('Postgres', postgres, () => run('docker', [...psql, ...as, '-c', 'select 1']));
		await run(
			'docker',
			[...psql, ...as],
			`${setup}
			create role reader login password '${password}';
			grant pg_read_all_data to reader;
			alter role reader set default_transaction_read_only = on;`
		);
		const at = (await run('docker', ['port', name, '5432'])).trim().split('\n')[0];
		const port = await freePort();
		const toolbox = start(
			toolboxProgram(),
			[
				...['--prebuilt', 'postgres', '--address', '127.0.0.1', '--port', String(port)],
				'--disable-version-check'
			],
			{
				POSTGRES_HOST: '127.0.0.1',
				POSTGRES_PORT: at.slice(at.lastIndexOf(':') + 1),
				POSTGRES_DATABASE: 'postgres',
				POSTGRES_USER: 'reader',
				POSTGRES_PASSWORD: password
			}
		);
		const close = async () => {
			await stop(toolbox.child, 'SIGTERM');
			await closePostgres();
		};
		try {
			await ready('The Toolbox', toolbox, () => fetch(`http://127.0.0.1:${port}/`));
		} catch (e) {
			await close();
			throw e;
		}
		return { url: `http://127.0.0.1:${port}/mcp`, close };
	} catch (e) {
		await closePostgres();
		throw e;
	}
}
