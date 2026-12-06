/*
 * The database beside the app: Convex's backend as one program (program.ts finds or fetches
 * it), its data in one folder. This starts it on this machine only, makes the key that may
 * change it, and pushes the app's functions (convex/) whenever they differ from what this
 * folder was given last.
 *
 * The data folder holds everything that has to survive a restart:
 *   instance-secret   made once; the database's keys are derived from it
 *   db.sqlite3        the data
 *   storage/          files the database keeps
 *   pushed            a fingerprint of the functions pushed last
 *   convex.env        where the Convex CLI finds this database (rewritten on every start)
 *   database.log      the backend's own log of this run
 *   server.pid        the server that has this folder open, so a second one refuses it
 *   database.pid      the database of this run, so one left behind by a killed server is ended
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { StartError } from './start-error.ts';

const run = promisify(execFile);

/** The backend's name for this database. Its keys carry it, so it never changes. */
const INSTANCE = 'self-hosted';

export type BackendOptions = {
	/** The backend program (`convex-local-backend`). */
	bin: string;
	dataDir: string;
	port: number;
	/** The backend's second port (HTTP actions). The app has none, but the program wants one. */
	sitePort: number;
	/** The app's folder: where convex/, src/ and node_modules/ are. */
	root: string;
	/** What the functions read from the deployment's environment. */
	variables: Record<string, string>;
};

export type RunningBackend = {
	url: string;
	/** Resolves with the exit code when the backend stops, whoever stopped it. */
	exited: Promise<number | null>;
	stop: () => void;
};

const log = (line: string) => console.log(`[start] ${line}`);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The command line of a running process, or null when there is no such process. */
async function commandOf(pid: number): Promise<string | null> {
	try {
		// Windows has no `ps`: the same line comes from its own list of processes.
		const asked =
			process.platform === 'win32'
				? await run('powershell.exe', [
						'-NoProfile',
						'-NonInteractive',
						'-Command',
						`(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`
					])
				: await run('ps', ['-ww', '-p', String(pid), '-o', 'command=']);
		return asked.stdout.trim() || null;
	} catch {
		return null;
	}
}

function pidIn(file: string): number | null {
	if (!existsSync(file)) return null;
	const pid = Number(readFileSync(file, 'utf8').trim());
	return Number.isInteger(pid) && pid > 1 ? pid : null;
}

/**
 * One server per data folder: two would run two databases on one file. Throws when another
 * server that is still running has this folder; a note left by one that is gone is taken over.
 */
async function claim(dataDir: string): Promise<void> {
	const file = join(dataDir, 'server.pid');
	const pid = pidIn(file);
	if (pid !== null && pid !== process.pid) {
		const command = await commandOf(pid);
		if (command?.includes('start.ts')) {
			throw new StartError(
				'data_in_use',
				`Another server (process ${pid}) has this data folder open: ${dataDir}. Stop it first.`
			);
		}
	}
	writeFileSync(file, `${process.pid}\n`);
}

/**
 * A database left running by a server that was killed still holds the data and its port. It
 * is ended before a new one starts: only a process whose command line names this folder's own
 * database file, so a number that went to another program is never touched.
 */
async function endLeftover(dataDir: string): Promise<void> {
	const file = join(dataDir, 'database.pid');
	const pid = pidIn(file);
	rmSync(file, { force: true });
	if (pid === null) return;
	const mine = (command: string | null) => !!command?.includes(join(dataDir, 'db.sqlite3'));
	if (!mine(await commandOf(pid))) return;
	log(`ending a database a stopped server left running (process ${pid})`);
	process.kill(pid, 'SIGTERM');
	for (let i = 0; i < 50 && mine(await commandOf(pid)); i++) await pause(100);
	if (mine(await commandOf(pid))) process.kill(pid, 'SIGKILL');
	await pause(200);
}

function secretOf(dataDir: string): string {
	const file = join(dataDir, 'instance-secret');
	if (!existsSync(file)) {
		writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
	}
	const secret = readFileSync(file, 'utf8').trim();
	if (!/^[0-9a-f]{64}$/.test(secret)) {
		throw new StartError(
			'secret_invalid',
			`${file} does not hold a secret this server made. Restore it from a backup.`
		);
	}
	return secret;
}

// Every file's path and bytes under the folders the functions are built from.
function fingerprint(root: string, variables: Record<string, string>): string {
	const hash = createHash('sha256');
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
			a.name < b.name ? -1 : 1
		)) {
			if (entry.name === 'node_modules' || entry.name === 'paraglide') continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.isFile()) {
				hash.update(relative(root, path));
				hash.update(readFileSync(path));
			}
		}
	};
	for (const dir of ['convex', 'src/lib']) {
		if (existsSync(join(root, dir))) walk(join(root, dir));
	}
	hash.update(readFileSync(join(root, 'package.json')));
	hash.update(JSON.stringify(Object.entries(variables).sort()));
	return hash.digest('hex');
}

async function answers(url: string, child: ChildProcess, logFile: string): Promise<void> {
	const until = Date.now() + 60_000;
	while (Date.now() < until) {
		if (child.exitCode !== null) {
			throw new StartError(
				'database_failed',
				`The database stopped while starting. Its log: ${logFile}`
			);
		}
		try {
			const res = await fetch(`${url}/version`, { signal: AbortSignal.timeout(2000) });
			if (res.ok) return;
		} catch {
			// not up yet
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	throw new StartError(
		'database_failed',
		`The database did not answer within a minute. Its log: ${logFile}`
	);
}

/** Runs the Convex CLI against this database; rejects with what it said when it fails. */
async function cli(options: BackendOptions, envFile: string, args: string[]): Promise<void> {
	const main = join(options.root, 'node_modules', 'convex', 'bin', 'main.js');
	// The CLI never looks at the environment's own choice of a deployment here: --env-file
	// names the one database to touch. Without it the CLI would read .env.local, which in a
	// checkout names the development database.
	const env: NodeJS.ProcessEnv = { ...process.env };
	for (const name of [
		'CONVEX_DEPLOYMENT',
		'CONVEX_SELF_HOSTED_URL',
		'CONVEX_SELF_HOSTED_ADMIN_KEY'
	]) {
		delete env[name];
	}
	try {
		await run(process.execPath, [main, ...args, '--env-file', envFile], {
			cwd: options.root,
			env,
			maxBuffer: 16 * 1024 * 1024,
			// A push bundles and checks the functions: seconds, on a slow disk a minute.
			timeout: 180_000
		});
	} catch (e) {
		const failure = e as { stdout?: string; stderr?: string };
		const said = `${failure.stdout ?? ''}${failure.stderr ?? ''}`.trim().split('\n').slice(-12);
		throw new StartError('setup_failed', `convex ${args[0]} failed:\n${said.join('\n')}`, {
			cause: e
		});
	}
}

/**
 * Sets the deployment's variables in one request, the one `convex env set` sends for each: a
 * run of the CLI per variable took most of a second each.
 */
async function setVariables(
	url: string,
	adminKey: string,
	variables: Record<string, string>
): Promise<void> {
	const changes = Object.entries(variables).map(([name, value]) => ({ name, value }));
	const answer = await fetch(`${url}/api/update_environment_variables`, {
		method: 'POST',
		headers: { Authorization: `Convex ${adminKey}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({ changes })
	});
	if (!answer.ok) {
		const said = (await answer.text()).slice(0, 2000);
		throw new StartError(
			'setup_failed',
			`Setting the database's variables failed (${answer.status}): ${said}`
		);
	}
}

/** Starts the database and brings its functions up to date. Rejects when either fails. */
export async function startBackend(options: BackendOptions): Promise<RunningBackend> {
	const { bin, dataDir, port, sitePort } = options;
	mkdirSync(dataDir, { recursive: true });
	await claim(dataDir);
	await endLeftover(dataDir);
	const secret = secretOf(dataDir);
	const url = `http://127.0.0.1:${port}`;

	// The backend writes its log straight into the file: nothing here has to keep reading it.
	const logFile = join(dataDir, 'database.log');
	log('starting the database');
	const out = openSync(logFile, 'w');
	const child = spawn(
		bin,
		[
			'--interface',
			'127.0.0.1',
			'--port',
			String(port),
			'--site-proxy-port',
			String(sitePort),
			'--instance-name',
			INSTANCE,
			'--instance-secret',
			secret,
			'--local-storage',
			join(dataDir, 'storage'),
			'--disable-beacon',
			join(dataDir, 'db.sqlite3')
		],
		{ stdio: ['ignore', out, out] }
	);
	closeSync(out);
	const pidFile = join(dataDir, 'database.pid');
	if (child.pid) writeFileSync(pidFile, `${child.pid}\n`);
	const exited = new Promise<number | null>((resolve) => {
		const gone = (code: number | null) => {
			rmSync(pidFile, { force: true });
			rmSync(join(dataDir, 'server.pid'), { force: true });
			resolve(code);
		};
		child.on('exit', gone);
		child.on('error', () => gone(null));
	});
	const stop = () => void child.kill('SIGTERM');

	try {
		await answers(url, child, logFile);
		// Something else on that port would answer too: the one started here has to be alive.
		await new Promise((resolve) => setTimeout(resolve, 300));
		if (child.exitCode !== null) {
			throw new StartError(
				'database_failed',
				`The database stopped while starting (is port ${port} taken?). Its log: ${logFile}`
			);
		}
		log(`database up on ${url}`);

		const mark = join(dataDir, 'pushed');
		const now = fingerprint(options.root, options.variables);
		if (existsSync(mark) && readFileSync(mark, 'utf8').trim() === now) {
			log('functions are up to date');
		} else {
			const key = await run(bin, [
				'keygen',
				'admin-key',
				'--instance-name',
				INSTANCE,
				'--instance-secret',
				secret
			]);
			const adminKey = key.stdout.trim();
			const envFile = join(dataDir, 'convex.env');
			writeFileSync(
				envFile,
				`CONVEX_SELF_HOSTED_URL=${url}\nCONVEX_SELF_HOSTED_ADMIN_KEY=${adminKey}\n`,
				{ mode: 0o600 }
			);
			// The variables first: the functions name them, and a push fails while one is missing.
			log('setting up the functions');
			await setVariables(url, adminKey, options.variables);
			await cli(options, envFile, [
				'deploy',
				'--yes',
				'--codegen',
				'disable',
				'--typecheck',
				'disable'
			]);
			writeFileSync(mark, `${now}\n`);
			log('functions pushed');
		}
	} catch (e) {
		stop();
		throw e;
	}
	return { url, exited, stop };
}
