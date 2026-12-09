/*
 * Installs a package of the desktop app and starts it, as someone who downloaded it would, and
 * says whether it came up (docs/desktop.md, Packages). Run on the system the package is for.
 * It installs the package on the machine it runs on, so it is for a machine that is thrown
 * away afterwards: the release's workflows run it on GitHub's runners.
 *
 *   node scripts/start-package.mjs [--out <folder>] <path> …
 *
 * A path is a package (a `.deb`, an AppImage, a `.dmg`, a Windows installer) or a folder with
 * packages in it; what is not a package for this system is passed over. `TILES_PACKAGES` in
 * the environment, a JSON list of paths, names more of them: the build hands over what it made
 * that way, the same in every system's shell. Each package is started on a new data folder of
 * its own and has to show three things:
 *
 *   1. Its server is up: the app's address answers with the app's page.
 *   2. Its own window ran the app: the app knows its person. On a new data folder nobody is
 *      known until a page of the app has run in a browser, which makes the person's account
 *      (src/routes/_lib/components/app-root.svelte). This script loads no page, so the only
 *      browser there is the package's window.
 *   3. The server is the package's own: the Node the package carries runs under the app. An
 *      app that finds none of its own files starts the server of the checkout it was built
 *      from, where there is one at the same place (src-tauri/src/lib.rs, `server_place`), and
 *      on the runner that built it there is.
 *
 * Then everything it started is stopped. `--out` names the folder that keeps what a start
 * left: the app's own lines, the server's, and a picture of the screen where the system gives
 * one. What the app answers about its person is never printed.
 *
 * It needs nothing but Node. On Linux without a display it runs itself again on one of its
 * own (xvfb-run), with the session bus the app's tray and its second-start check ask for
 * (dbus-run-session).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	appendFileSync,
	chmodSync,
	closeSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	readdirSync,
	readlinkSync,
	realpathSync,
	statSync,
	writeFileSync
} from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The app's address on this machine (src-tauri/src/lib.rs, `SERVER`). */
export const BASE = 'http://127.0.0.1:47610';
/** What the app's page carries in its head (src/app.html); the desktop shell looks for it too. */
export const MARK = 'name="app" content="tiles"';
/** Where the app passes a question on to its database (server/gate.ts, `DATABASE_PATH`). */
export const DATABASE_PATH = '/convex';
/** The question that says who the person is: nobody, until a page made the account. */
export const PERSON_QUERY = 'account:me';
/** The Node a package carries beside its program (src-tauri/src/lib.rs, `server_place`). */
export const CARRIED_NODE = 'tiles-node';
/** How the server's log begins the line that says why its start stopped (server/start-error.ts). */
export const STOPPED_LINE = '[start] stopped: ';

/** How long a first start may take: it fetches the database program and pushes the functions. */
const SERVER_PATIENCE = 8 * 60_000;
/** How long the window gets, once the server is up, to load the app's page and run it. */
const WINDOW_PATIENCE = 3 * 60_000;

/** The system each kind of package is for, in the order they are started. */
const SYSTEM_OF = { deb: 'linux', appimage: 'linux', dmg: 'darwin', nsis: 'win32' };
const KINDS = Object.keys(SYSTEM_OF);

/** Which kind of package a file is, by its name; null when it is none. */
export function kindOf(file) {
	const name = basename(file).toLowerCase();
	if (name.endsWith('.deb')) return 'deb';
	if (name.endsWith('.appimage')) return 'appimage';
	if (name.endsWith('.dmg')) return 'dmg';
	if (name.endsWith('.exe')) return 'nsis';
	return null;
}

/**
 * The packages for this system among the paths, and what was passed over. A folder stands for
 * the files directly in it. Every file looked at ends up in exactly one of the two lists.
 */
export function packagesIn(paths, platform = process.platform) {
	const packages = new Set();
	const passed = [];
	const take = (file) => {
		const kind = kindOf(file);
		if (kind && SYSTEM_OF[kind] === platform && statSync(file).isFile()) {
			packages.add(resolve(file));
		} else {
			passed.push(file);
		}
	};
	for (const path of paths) {
		if (!existsSync(path)) passed.push(path);
		else if (statSync(path).isDirectory() && !kindOf(path)) {
			for (const name of readdirSync(path)) {
				if (statSync(join(path, name)).isFile()) take(join(path, name));
			}
		} else take(path);
	}
	const sorted = [...packages].sort(
		(a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)) || a.localeCompare(b)
	);
	return { packages: sorted, passed };
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** The temporary folder by its real path: on a Mac the usual one is reached through a link. */
const TMP = realpathSync(tmpdir());

/** Runs a program to its end and gives what it wrote; throws with its last lines when it fails. */
function run(program, args, { quiet = false } = {}) {
	const result = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
	if (result.error) throw new Error(`${program} did not run: ${result.error.message}`);
	if (result.status !== 0 && !quiet) {
		const said = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split('\n').slice(-15);
		throw new Error(
			`${program} ${args.join(' ')} ended with ${result.status}:\n${said.join('\n')}`
		);
	}
	return result.stdout ?? '';
}

/** The one program in a folder that is the app: not the Node beside it, not an uninstaller. */
function programIn(folder, names) {
	const programs = names.filter((name) => {
		const plain = name.toLowerCase().replace(/\.exe$/, '');
		return plain !== CARRIED_NODE && !plain.startsWith('unins');
	});
	if (programs.length !== 1) {
		throw new Error(`Expected one program in ${folder}, found: ${names.join(', ') || 'none'}.`);
	}
	return join(folder, programs[0]);
}

/*
 * Installing: each kind the way a person does it, as far as a script can. Each answers with
 * the program to start, what it needs in its environment, and the folder the package's files
 * lie in where there is one to look into (`holds`, for the lines about a start that failed).
 */
const INSTALL = {
	// apt, so that what the package says it needs is installed with it. A runner's lists are
	// as old as its image, hence the update.
	deb(file) {
		run('sudo', ['apt-get', 'update', '-q']);
		run('sudo', ['apt-get', 'install', '-y', '-q', file]);
		const name = run('dpkg-deb', ['-f', file, 'Package']).trim();
		const files = run('dpkg', ['-L', name]).split('\n');
		const programs = files
			.filter((path) => /^\/usr\/bin\/[^/]+$/.test(path))
			.map((p) => basename(p));
		const server = files.find((path) => path.endsWith('/app/server/start.ts'));
		const holds = server ? resolve(server, '..', '..', '..') : null;
		return { program: programIn('/usr/bin', programs), env: {}, holds };
	},
	// Nothing to install. It unpacks itself instead of mounting itself, which needs a library
	// (FUSE 2) a runner does not have: what is inside is started, not the mount.
	appimage(file) {
		chmodSync(file, 0o755);
		return { program: file, env: { APPIMAGE_EXTRACT_AND_RUN: '1' }, holds: null };
	},
	// The app is copied out of the image into Applications, as dragging it there does. Not into
	// a folder of this script's own: a Mac's temporary folder is reached through a link (/var),
	// and the app does not find its own files where its path has one. The window's framework
	// refuses to say where the program is then, and the window says that Tiles couldn't start.
	dmg(file) {
		const volume = mkdtempSync(join(TMP, 'tiles-dmg-'));
		run('hdiutil', ['attach', file, '-nobrowse', '-readonly', '-mountpoint', volume]);
		let app;
		try {
			const name = readdirSync(volume).find((entry) => entry.endsWith('.app'));
			if (!name) throw new Error(`No app in ${basename(file)}.`);
			app = join('/Applications', name);
			if (existsSync(app)) throw new Error(`${app} is there already. Nothing was replaced.`);
			run('ditto', [join(volume, name), app]);
		} finally {
			run('hdiutil', ['detach', volume, '-force'], { quiet: true });
		}
		const folder = join(app, 'Contents', 'MacOS');
		return {
			program: programIn(folder, readdirSync(folder)),
			env: {},
			holds: join(app, 'Contents')
		};
	},
	// The installer, without its questions (`/S`). Where it put the app is found by the Node
	// the app carries, in the places an installer for one person or for all uses.
	async nsis(file) {
		run(file, ['/S']);
		const env = process.env;
		const roots = [
			env.LOCALAPPDATA,
			env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'),
			env.ProgramFiles,
			env['ProgramFiles(x86)']
		].filter((root) => root && existsSync(root));
		const carried = `${CARRIED_NODE}.exe`;
		// The installer has ended; its last files may land a moment later.
		for (let round = 0; round < 30; round++) {
			for (const root of roots) {
				for (const name of readdirSync(root)) {
					const folder = join(root, name);
					if (!existsSync(join(folder, carried))) continue;
					const programs = readdirSync(folder).filter((entry) => /\.exe$/i.test(entry));
					return { program: programIn(folder, programs), env: {}, holds: folder };
				}
			}
			await sleep(1000);
		}
		throw new Error(
			`The installer ended, and no folder under ${roots.join(', ')} holds ${carried}.`
		);
	}
};

/** Whether anything listens on the address' port. */
function listening(base) {
	const { hostname, port } = new URL(base);
	return new Promise((answer) => {
		const socket = net.connect({ host: hostname, port: Number(port) });
		socket.setTimeout(2000);
		socket.once('connect', () => (socket.destroy(), answer(true)));
		socket.once('timeout', () => (socket.destroy(), answer(true)));
		socket.once('error', () => answer(false));
	});
}

/** Whether the address answers with the app's page. */
async function pageUp(base) {
	try {
		const answer = await fetch(`${base}/`, { signal: AbortSignal.timeout(5000) });
		return answer.ok && (await answer.text()).includes(MARK);
	} catch {
		return false;
	}
}

/**
 * What the app says about its person: `known`, `nobody` (the database answered, and no page
 * has made the account) or `no_answer`. The answer itself holds the account's name and stays
 * here.
 */
async function person(base) {
	try {
		const answer = await fetch(`${base}${DATABASE_PATH}/api/query`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ path: PERSON_QUERY, args: {}, format: 'json' }),
			signal: AbortSignal.timeout(5000)
		});
		const said = await answer.json();
		if (said.status !== 'success') return 'no_answer';
		return said.value === null ? 'nobody' : 'known';
	} catch {
		return 'no_answer';
	}
}

/**
 * Waits for a started app and says how it went. Exactly one outcome:
 *
 *   up           the server answered and the window ran the app
 *   ended        the app ended before both were seen
 *   stopped      the server said that its start stopped (`stopped` gives its word for why)
 *   no_server    the app's page never answered
 *   no_database  the page answered, the question to the database never did
 *   no_window    both answered, and nobody was known to the end: no page ran
 *
 * `serverAfter` and `windowAfter` are the milliseconds each took, null when it never came.
 */
export async function watch({
	base = BASE,
	alive,
	stopped = () => null,
	serverPatience = SERVER_PATIENCE,
	windowPatience = WINDOW_PATIENCE,
	pause = 1000
}) {
	const began = Date.now();
	let serverAfter = null;
	let answered = false;
	for (;;) {
		if (!alive()) return { outcome: 'ended', serverAfter, windowAfter: null };
		const why = stopped();
		if (why !== null) return { outcome: 'stopped', why, serverAfter, windowAfter: null };
		const now = Date.now() - began;
		if (serverAfter === null) {
			if (await pageUp(base)) serverAfter = Date.now() - began;
			else if (now > serverPatience) {
				return { outcome: 'no_server', serverAfter, windowAfter: null };
			}
		}
		if (serverAfter !== null) {
			const who = await person(base);
			if (who === 'known') return { outcome: 'up', serverAfter, windowAfter: Date.now() - began };
			if (who === 'nobody') answered = true;
			if (Date.now() - began - serverAfter > windowPatience) {
				return { outcome: answered ? 'no_window' : 'no_database', serverAfter, windowAfter: null };
			}
		}
		await sleep(pause);
	}
}

/** What each outcome means, for the line that says it. */
const SAID = {
	up: 'It came up.',
	ended: 'The app ended before it was up.',
	stopped: "The app's server said that its start stopped.",
	no_server: "The app's page never answered.",
	no_database: "The app's page answered, but its database never did.",
	no_window: "The server came up, but the app's own window never ran the app's page."
};

const running = (pid) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

/** A process and everything it started, as far as the system still says who started whom. */
function family(pid) {
	const rows = run('ps', ['-A', '-o', 'pid=', '-o', 'ppid='])
		.split('\n')
		.map((row) => row.trim().split(/\s+/).map(Number))
		.filter((row) => row.length === 2 && row.every(Number.isInteger));
	const found = [pid];
	for (let i = 0; i < found.length; i++) {
		for (const [child, parent] of rows) {
			if (parent === found[i] && !found.includes(child)) found.push(child);
		}
	}
	return found;
}

/** Whether the Node a package carries runs among what the app started. */
export function carriedRuns(pid) {
	if (process.platform === 'win32') {
		const asked = spawnSync(
			'powershell',
			[
				'-NoProfile',
				'-Command',
				`(Get-CimInstance Win32_Process -Filter "ParentProcessId=${Number(pid)}").Name`
			],
			{ encoding: 'utf8', timeout: 60_000 }
		);
		const names = (asked.stdout ?? '').split(/\r?\n/).map((name) => name.trim().toLowerCase());
		return names.includes(`${CARRIED_NODE}.exe`);
	}
	const pids = family(pid);
	if (process.platform === 'linux') {
		return pids.some((each) => {
			try {
				return basename(readlinkSync(`/proc/${each}/exe`)) === CARRIED_NODE;
			} catch {
				return false;
			}
		});
	}
	return run('ps', ['-A', '-o', 'pid=', '-o', 'comm='])
		.split('\n')
		.map((row) => /^\s*(\d+)\s+(.*)$/.exec(row))
		.some(
			(row) => row && pids.includes(Number(row[1])) && basename(row[2].trim()) === CARRIED_NODE
		);
}

/** The names in a folder, three folders deep, without what the app's packages hold. */
function namesIn(folder, depth = 3, under = '') {
	const names = [];
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		const name = `${under}${entry.name}${entry.isDirectory() ? '/' : ''}`;
		names.push(name);
		if (entry.isDirectory() && depth > 1 && entry.name !== 'node_modules') {
			names.push(...namesIn(join(folder, entry.name), depth - 1, name));
		}
	}
	return names;
}

/**
 * Stops a process this script started and everything that process started, and nothing else:
 * by their ids, never by a name or a port. Only Linux takes the server down with the app, so
 * the server and its database are asked themselves, and killed when they do not go. Once the
 * app has ended nobody says any more what it started: then `lastSeen`, its family as it was
 * while it ran, is stopped.
 */
export async function stopFamily(pid, lastSeen = []) {
	if (process.platform === 'win32') {
		spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
		return;
	}
	const pids = running(pid) ? family(pid) : lastSeen.filter(running);
	const signal = (name) => {
		for (const each of pids) {
			try {
				process.kill(each, name);
			} catch {
				// Gone already.
			}
		}
	};
	signal('SIGTERM');
	const until = Date.now() + 15_000;
	while (pids.some(running) && Date.now() < until) await sleep(250);
	signal('SIGKILL');
}

/** A picture of the whole screen, where the system gives one to a script. Says whether it did. */
function picture(file) {
	const tried = {
		linux: () => spawnSync('import', ['-window', 'root', file], { timeout: 30_000 }),
		darwin: () => spawnSync('screencapture', ['-x', file], { timeout: 30_000 }),
		win32: () =>
			spawnSync(
				'powershell',
				[
					'-NoProfile',
					'-Command',
					[
						'Add-Type -AssemblyName System.Windows.Forms,System.Drawing',
						'$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen',
						'$bitmap = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height',
						'$graphics = [System.Drawing.Graphics]::FromImage($bitmap)',
						'$graphics.CopyFromScreen($screen.Left, $screen.Top, 0, 0, $bitmap.Size)',
						`$bitmap.Save('${file.replaceAll("'", "''")}')`
					].join('; ')
				],
				{ timeout: 60_000 }
			)
	}[process.platform]?.();
	return tried?.status === 0 && existsSync(file) && statSync(file).size > 0;
}

const tail = (file, lines) =>
	existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').slice(-lines) : [];

/** Installs one package, starts it, waits, stops it. Answers with what to report. */
async function startOne(file, out) {
	const name = basename(file);
	const report = { name, lines: [], ok: false };
	const say = (line) => {
		report.lines.push(line);
		console.log(`  ${line}`);
	};
	console.log(`\n${name}`);
	say(`SHA-256 ${createHash('sha256').update(readFileSync(file)).digest('hex')}`);
	if (await listening(BASE)) {
		say(`Something already listens on ${BASE}. Nothing was installed or started.`);
		return report;
	}

	let installed;
	try {
		installed = await INSTALL[kindOf(file)](file);
	} catch (e) {
		say(`It did not install: ${e instanceof Error ? e.message : String(e)}`);
		return report;
	}
	say(`Installed; its program is ${installed.program}`);

	// A folder of its own for every package: the person a second start finds there would be the
	// first start's.
	const data = mkdtempSync(join(TMP, 'tiles-start-'));
	const lines = join(out, `${name}.app.txt`);
	const log = openSync(lines, 'w');
	const env = { ...process.env, ...installed.env, TILES_DATA_DIR: data };
	if (process.platform === 'linux') {
		// The display this runs on is X's (AGENTS.md, Desktop app).
		env.GDK_BACKEND = 'x11';
		delete env.WAYLAND_DISPLAY;
	}
	const app = spawn(installed.program, [], { env, detached: true, stdio: ['ignore', log, log] });
	closeSync(log);
	let ended = null;
	app.once('exit', (code, signal) => (ended = code ?? signal ?? 'unknown'));
	app.once('error', (e) => (ended = e.message));
	// Who the app started, as long as it says so (stopFamily).
	let lastSeen = [];
	const looking =
		process.platform === 'win32'
			? null
			: setInterval(() => {
					if (ended === null && app.pid) lastSeen = family(app.pid);
				}, 2000);

	try {
		const stopped = () => {
			const line = tail(join(data, 'server.log'), 400).find((l) => l.startsWith(STOPPED_LINE));
			return line ? line.slice(STOPPED_LINE.length).trim() : null;
		};
		const seen = await watch({ alive: () => ended === null, stopped });
		const seconds = (ms) => `${Math.round(ms / 1000)} s`;
		if (seen.serverAfter !== null) say(`Its server answered after ${seconds(seen.serverAfter)}.`);
		if (seen.windowAfter !== null)
			say(`Its window ran the app after ${seconds(seen.windowAfter)}.`);
		// Whose server it is can only be asked of one that runs: one that stopped is gone.
		const own = seen.serverAfter !== null && ended === null ? carriedRuns(app.pid) : null;
		if (own === true) say("The server is the package's own: the Node it carries runs it.");
		if (own === false) {
			say(
				"The server that answered is not the package's own: the Node the package carries does not run under the app. The app found none of its own files and started a checkout's."
			);
		}
		report.ok = seen.outcome === 'up' && own === true;
		if (seen.outcome !== 'up') {
			const more = seen.why ?? (ended === null ? null : ended);
			say(`${SAID[seen.outcome]}${more === null ? '' : ` (${more})`}`);
		}
		// A moment for the window to draw what it loaded, before the picture.
		if (report.ok) await sleep(4000);
		const shot = join(out, `${name}.png`);
		if (picture(shot)) say(`A picture of the screen: ${basename(shot)}`);
		else say('No picture: this system gave the script none.');
	} finally {
		if (looking) clearInterval(looking);
		if (app.pid) await stopFamily(app.pid, lastSeen);
		const said = tail(join(data, 'server.log'), 400);
		const server = said.filter((line) => line.startsWith('[start] '));
		writeFileSync(join(out, `${name}.server.txt`), `${server.join('\n')}\n`);
		if (!report.ok) {
			// Everything the server wrote last, not only its lines about the start: a server that
			// never began says why in Node's words. Nothing that could be a secret is repeated.
			console.log("  The server's last lines:");
			for (const line of said.filter((l) => !/secret|key|token/i.test(l)).slice(-30)) {
				console.log(`    ${line}`);
			}
			console.log("  The app's own last lines:");
			for (const line of tail(lines, 30)) console.log(`    ${line}`);
			if (installed.holds && existsSync(installed.holds)) {
				console.log(`  What the package holds in ${installed.holds}:`);
				for (const entry of namesIn(installed.holds).slice(0, 150)) console.log(`    ${entry}`);
			}
		}
		for (let i = 0; i < 80 && (await listening(BASE)); i++) await sleep(250);
	}
	return report;
}

/** The run's result where GitHub shows it on the run's page. */
function summarise(reports) {
	const file = process.env.GITHUB_STEP_SUMMARY;
	if (!file) return;
	const text = reports
		.map(
			(r) =>
				`### ${r.ok ? 'Started' : 'Did not start'}: ${r.name}\n\n${r.lines.map((l) => `- ${l}`).join('\n')}\n`
		)
		.join('\n');
	appendFileSync(file, `${text}\n`);
}

async function main(args) {
	const paths = [];
	let out = null;
	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--out') out = args[++i];
		else paths.push(args[i]);
	}
	paths.push(...JSON.parse(process.env.TILES_PACKAGES || '[]'));

	// A display of its own, where there is none (a runner): this script again, inside one.
	if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.TILES_START_INSIDE) {
		const inside = spawnSync(
			'dbus-run-session',
			[
				'--',
				'xvfb-run',
				'-a',
				'-s',
				'-screen 0 1440x900x24',
				process.execPath,
				...process.argv.slice(1)
			],
			{ stdio: 'inherit', env: { ...process.env, TILES_START_INSIDE: '1' } }
		);
		if (inside.error) {
			throw new Error(`No display, and none could be made: ${inside.error.message} (xvfb, dbus).`);
		}
		return inside.status ?? 1;
	}

	const { packages, passed } = packagesIn(paths);
	for (const path of passed) console.log(`Passed over, no package for this system: ${path}`);
	if (packages.length === 0) {
		console.error(`No package for this system (${process.platform}) among what was named.`);
		return 1;
	}
	out = resolve(out ?? mkdtempSync(join(TMP, 'tiles-started-')));
	mkdirSync(out, { recursive: true });

	const reports = [];
	for (const file of packages) reports.push(await startOne(file, out));
	summarise(reports);
	const failed = reports.filter((report) => !report.ok);
	console.log(
		`\n${reports.length - failed.length} of ${reports.length} started. What they left: ${out}`
	);
	return failed.length === 0 ? 0 : 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main(process.argv.slice(2)).then(
		(code) => process.exit(code),
		(e) => {
			console.error(e instanceof Error ? e.message : String(e));
			process.exit(1);
		}
	);
}
