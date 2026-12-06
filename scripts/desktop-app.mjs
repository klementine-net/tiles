/*
 * What the desktop app's package carries beside its window, so that it runs on a computer
 * with nothing installed (src-tauri/tauri.bundle.conf.json names both):
 *
 *   src-tauri/target/tiles-app/              the built app, its server, the database's
 *                                            functions and the packages they need at run time,
 *                                            in a plain node_modules (no links); Node's licence
 *   src-tauri/binaries/tiles-node-<target>   the Node that runs it
 *
 * Run after `pnpm build`, on the system the package is for: the Node copied is the one running
 * this script, and the packages that carry a program of their own (esbuild, which the push of
 * the functions uses) are installed for this system. `pnpm tauri build --config
 * src-tauri/tauri.bundle.conf.json` runs both.
 *
 *   node scripts/desktop-app.mjs
 */
import { execFileSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	rmSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'src-tauri', 'target', 'tiles-app');
const binaries = join(root, 'src-tauri', 'binaries');
const windows = process.platform === 'win32';

/** The system the package is for: the Tauri tool says, else this machine's Rust. */
function targetTriple() {
	const told = process.env.TAURI_ENV_TARGET_TRIPLE;
	if (told) return told;
	const rustc = execFileSync('rustc', ['-vV'], { encoding: 'utf8' });
	const host = /^host: (\S+)$/m.exec(rustc)?.[1];
	if (!host) throw new Error('rustc -vV did not say which system this is.');
	return host;
}

/** The Node running this must be one that runs on the package's system. */
function checkNodeFits(triple) {
	const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
	const os = { linux: 'linux', darwin: 'apple-darwin', win32: 'windows' }[process.platform];
	if (!arch || !os || !triple.startsWith(arch) || !triple.includes(os)) {
		throw new Error(
			`This Node is for ${process.platform} ${process.arch}, the package for ${triple}. ` +
				'Build the package on the system it is for.'
		);
	}
}

/** Removes every `.bin` folder under a folder: links to programs, which the app never runs. */
function dropBins(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const path = join(dir, entry.name);
		if (entry.name === '.bin') rmSync(path, { recursive: true, force: true });
		else dropBins(path);
	}
}

/** Every link left under a folder: a package carries files only. */
function links(dir, found = []) {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		const stat = lstatSync(path);
		if (stat.isSymbolicLink()) found.push(path);
		else if (stat.isDirectory()) links(path, found);
	}
	return found;
}

const triple = targetTriple();
checkNodeFits(triple);
if (!existsSync(join(root, 'build', 'handler.js'))) {
	throw new Error('No built app: run `pnpm build` first.');
}

// The app, as `node server/start.ts` finds it: the build, the server, the functions and what
// they import from src/lib, and the files that say which packages to install.
rmSync(app, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
for (const path of ['build', 'server', 'convex', 'src/lib']) {
	cpSync(join(root, path), join(app, path), {
		recursive: true,
		filter: (source) => !source.endsWith('.test.ts')
	});
}
for (const file of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc', 'LICENSE']) {
	copyFileSync(join(root, file), join(app, file));
}
// What pnpm-workspace.yaml says is patched: the install below asks for the files.
if (existsSync(join(root, 'patches'))) {
	cpSync(join(root, 'patches'), join(app, 'patches'), { recursive: true });
}

// The packages the app needs at run time, as plain folders: no development tools, no install
// scripts (esbuild's own program comes as a package of its own for this system), no links.
const pnpm = windows ? 'pnpm.cmd' : 'pnpm';
execFileSync(
	pnpm,
	['install', '--prod', '--frozen-lockfile', '--ignore-scripts', '--config.node-linker=hoisted'],
	{ cwd: app, stdio: 'inherit', shell: windows }
);
dropBins(join(app, 'node_modules'));
const left = links(app);
if (left.length > 0) throw new Error(`Links left in the app's packages:\n${left.join('\n')}`);

// Node itself, named for the package's system as Tauri expects, with its licence beside the app.
mkdirSync(binaries, { recursive: true });
const node = join(binaries, `tiles-node-${triple}${windows ? '.exe' : ''}`);
copyFileSync(process.execPath, node);
const licence = [
	join(dirname(process.execPath), 'LICENSE'),
	join(dirname(process.execPath), '..', 'LICENSE')
].find((path) => existsSync(path));
if (!licence) throw new Error(`Node's LICENSE was not found beside ${process.execPath}.`);
copyFileSync(licence, join(app, 'NODE-LICENSE'));

console.log(`desktop app staged for ${triple}: ${app}, ${node}`);
