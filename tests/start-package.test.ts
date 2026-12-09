import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DATABASE_PATH as gatePath } from '../server/gate.ts';
import { STOPPED } from '../server/start-error.ts';
import {
	BASE,
	CARRIED_NODE,
	DATABASE_PATH,
	MARK,
	PERSON_QUERY,
	STOPPED_LINE,
	carriedRuns,
	kindOf,
	packagesIn,
	stopFamily,
	watch
} from '../scripts/start-package.mjs';

/*
 * The check that installs a package and starts it (scripts/start-package.mjs), as far as it
 * runs without a package: which files it takes for which system, how it reads what a started
 * app answers, and that it stops what it started. The app is a stand-in here, a small server
 * that answers as it is told to; a real package is only started on the release's runners.
 */

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a file is one kind of package, or none', () => {
	assert.equal(kindOf('Tiles_0.0.4_amd64.deb'), 'deb');
	assert.equal(kindOf('/somewhere/Tiles_0.0.4_amd64.AppImage'), 'appimage');
	assert.equal(kindOf('Tiles_0.0.4_aarch64.dmg'), 'dmg');
	assert.equal(kindOf('Tiles_0.0.4_x64-setup.exe'), 'nsis');
	assert.equal(kindOf('Tiles.app'), null);
	assert.equal(kindOf('Tiles_0.0.4_amd64.deb.sig'), null);
});

test('each system starts its own packages and passes the others over', () => {
	const folder = mkdtempSync(join(tmpdir(), 'tiles-packages-'));
	try {
		const names = [
			'Tiles_1_amd64.AppImage',
			'Tiles_1_amd64.deb',
			'Tiles_1_aarch64.dmg',
			'Tiles_1_x64-setup.exe',
			'notes.txt'
		];
		for (const name of names) writeFileSync(join(folder, name), '');
		mkdirSync(join(folder, 'Tiles.app', 'Contents'), { recursive: true });
		const of = (platform: string) => {
			const { packages, passed } = packagesIn([folder], platform);
			return { packages: packages.map((p: string) => basename(p)), passed: passed.length };
		};
		// A folder stands for its files; the `.deb` is started before the AppImage.
		assert.deepEqual(of('linux'), {
			packages: ['Tiles_1_amd64.deb', 'Tiles_1_amd64.AppImage'],
			passed: 3
		});
		assert.deepEqual(of('darwin'), { packages: ['Tiles_1_aarch64.dmg'], passed: 4 });
		assert.deepEqual(of('win32'), { packages: ['Tiles_1_x64-setup.exe'], passed: 4 });

		// The list a build hands over names more than packages (the app's folder, a file that is
		// not there): only the package is taken, once, however often it is named.
		const dmg = join(folder, 'Tiles_1_aarch64.dmg');
		const listed = packagesIn(
			[join(folder, 'Tiles.app'), dmg, dmg, join(folder, 'gone.dmg')],
			'darwin'
		);
		assert.deepEqual(listed.packages, [dmg]);
		assert.deepEqual(listed.passed, [join(folder, 'gone.dmg')]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('what the check asks is what the app and its shell say', () => {
	const shell = read('src-tauri/src/lib.rs');
	assert.ok(read('src/app.html').includes(MARK), 'the page carries the mark in its head');
	assert.ok(shell.includes(MARK.replaceAll('"', '\\"')), 'the shell looks for the same mark');
	assert.ok(shell.includes(`"${new URL(BASE).host}"`), "the shell's server is at the same address");
	assert.ok(shell.includes(`"${CARRIED_NODE}"`), 'the shell names the carried Node the same');
	assert.equal(DATABASE_PATH, gatePath);
	assert.equal(STOPPED_LINE, `[start] ${STOPPED} `);
	const [module, name] = PERSON_QUERY.split(':');
	assert.ok(read(`convex/${module}.ts`).includes(`export const ${name} = query(`));
});

/*
 * What gives the window check its meaning: the person's account is made by a page running in
 * a browser, never by the server. If the server made it at its start, every package would
 * pass the check without a window. Whoever moves the call decides the check anew.
 */
test('only a page in a browser makes the account', () => {
	const calling: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(new URL(`../${dir}`, import.meta.url), {
			withFileTypes: true
		})) {
			const path = `${dir}/${entry.name}`;
			if (entry.isDirectory()) walk(path);
			else if (/\.(ts|js|svelte)$/.test(entry.name) && read(path).includes('account.ensure')) {
				calling.push(path);
			}
		}
	};
	walk('src');
	walk('server');
	assert.deepEqual(calling.sort(), [
		// The one place that calls the function, state of the browser's page.
		'src/lib/account.svelte.ts',
		// Its callers: the retry on the account's error, and the app's root on its first load.
		'src/lib/components/account-error.svelte',
		'src/routes/_lib/components/app-root.svelte'
	]);
});

/** A stand-in for a started app: its page and its answer about the person, as told. */
async function standIn() {
	const state = { page: `<meta ${MARK} />`, person: 'nobody' as 'nobody' | 'known' | 'broken' };
	const server = http.createServer((req, res) => {
		if (req.url === '/') return res.end(state.page);
		if (req.url === `${DATABASE_PATH}/api/query` && req.method === 'POST') {
			if (state.person === 'broken') {
				res.statusCode = 500;
				return res.end(JSON.stringify({ status: 'error', errorMessage: 'no' }));
			}
			const value = state.person === 'known' ? { name: 'somebody' } : null;
			return res.end(JSON.stringify({ status: 'success', value }));
		}
		res.statusCode = 404;
		res.end();
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return { state, base, close: () => new Promise((done) => server.close(done)) };
}

const quick = { serverPatience: 300, windowPatience: 300, pause: 20 };

test('a start is up once the page answers and a person is known', async () => {
	const app = await standIn();
	try {
		// The window loads a moment after the server is up.
		setTimeout(() => (app.state.person = 'known'), 100);
		const seen = await watch({ base: app.base, alive: () => true, ...quick });
		assert.equal(seen.outcome, 'up');
		assert.ok(seen.serverAfter !== null && seen.windowAfter !== null);
		assert.ok(seen.windowAfter >= seen.serverAfter);
	} finally {
		await app.close();
	}
});

test('a window that loaded before the first look counts as well', async () => {
	const app = await standIn();
	try {
		app.state.person = 'known';
		assert.equal((await watch({ base: app.base, alive: () => true, ...quick })).outcome, 'up');
	} finally {
		await app.close();
	}
});

test('every way a start fails has its own word', async () => {
	const app = await standIn();
	try {
		const outcome = async (alive = true) =>
			(await watch({ base: app.base, alive: () => alive, ...quick })).outcome;
		// The server is up, the database answers, and no page ever runs.
		assert.equal(await outcome(), 'no_window');
		// The page answers, the question to the database does not.
		app.state.person = 'broken';
		assert.equal(await outcome(), 'no_database');
		// Something answers on the port, and it is not the app's page.
		app.state.page = '<title>another program</title>';
		assert.equal(await outcome(), 'no_server');
		// The app is gone: nothing else is asked.
		assert.equal(await outcome(false), 'ended');
		// The server said that its start stopped: the wait ends there, with its word for why.
		const stopped = await watch({
			base: app.base,
			alive: () => true,
			stopped: () => 'port_taken',
			...quick
		});
		assert.deepEqual([stopped.outcome, stopped.why], ['stopped', 'port_taken']);
	} finally {
		await app.close();
	}
	// Nothing listens at all.
	assert.equal((await watch({ base: app.base, alive: () => true, ...quick })).outcome, 'no_server');
});

const running = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

/** A program that starts a second one and says its id; both run until they are stopped. */
function parentAndChild(): Promise<{ parent: number; child: number }> {
	const idle = 'setInterval(() => {}, 1000)';
	const code = `const c = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(idle)}], { stdio: 'ignore' }); console.log(c.pid); ${idle}`;
	const parent = spawn(process.execPath, ['-e', code], {
		detached: true,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	return new Promise((resolve, reject) => {
		parent.once('error', reject);
		parent.stdout.once('data', (said) => resolve({ parent: parent.pid!, child: Number(said) }));
	});
}

const gone = async (pid: number) => {
	for (let i = 0; i < 100 && running(pid); i++) await new Promise((done) => setTimeout(done, 50));
	return !running(pid);
};

test(
	'stopping takes what the app started with it',
	{ skip: process.platform === 'win32' },
	async () => {
		const { parent, child } = await parentAndChild();
		assert.ok(running(parent) && running(child));
		await stopFamily(parent);
		assert.ok(await gone(parent), 'the app is stopped');
		assert.ok(await gone(child), 'and what it started');
	}
);

test(
	'what an ended app left is stopped by what was last seen of it',
	{ skip: process.platform === 'win32' },
	async () => {
		const { parent, child } = await parentAndChild();
		process.kill(parent, 'SIGKILL');
		assert.ok(await gone(parent));
		assert.ok(running(child), 'the app is gone and what it started is not');
		await stopFamily(parent, [parent, child]);
		assert.ok(await gone(child));
	}
);

test(
	"a server that the carried Node does not run is not the package's own",
	{ skip: process.platform === 'win32' },
	async () => {
		// What this test starts is run by the Node that runs the tests, as a checkout's server is.
		const { parent, child } = await parentAndChild();
		try {
			assert.equal(carriedRuns(parent), false);
		} finally {
			await stopFamily(parent, [parent, child]);
		}
	}
);
