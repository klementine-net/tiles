import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import {
	FETCHED,
	FETCHING,
	PROGRAM_VERSION,
	ProgramError,
	assetFor,
	databaseProgram,
	downloadUrl,
	fetchProgram,
	findProgram,
	programFolders,
	programName,
	toolCache,
	unpack,
	type Asset
} from '../server/program.ts';

/*
 * The database program of the one server: which release file belongs to which system, where a
 * program is looked for, and the download that brings one when there is none. Nothing here
 * touches the network: the download is handed a stand-in for fetch.
 */

const scratch = () => mkdtempSync(join(tmpdir(), 'tiles-program-'));

/** A zip file as the format has it: each file stored or deflated, then the list, then the end. */
function zipOf(files: { name: string; data: Buffer; deflate?: boolean }[]): Buffer {
	const parts: Buffer[] = [];
	const list: Buffer[] = [];
	let at = 0;
	for (const file of files) {
		const name = Buffer.from(file.name);
		const packed = file.deflate ? deflateRawSync(file.data) : file.data;
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(file.deflate ? 8 : 0, 8);
		local.writeUInt32LE(crc32(file.data), 14);
		local.writeUInt32LE(packed.length, 18);
		local.writeUInt32LE(file.data.length, 22);
		local.writeUInt16LE(name.length, 26);
		const entry = Buffer.alloc(46);
		entry.writeUInt32LE(0x02014b50, 0);
		entry.writeUInt16LE(20, 4);
		entry.writeUInt16LE(20, 6);
		entry.writeUInt16LE(file.deflate ? 8 : 0, 10);
		entry.writeUInt32LE(crc32(file.data), 16);
		entry.writeUInt32LE(packed.length, 20);
		entry.writeUInt32LE(file.data.length, 24);
		entry.writeUInt16LE(name.length, 28);
		entry.writeUInt32LE(at, 42);
		parts.push(local, name, packed);
		list.push(entry, name);
		at += 30 + name.length + packed.length;
	}
	const listBytes = Buffer.concat(list);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(files.length, 8);
	end.writeUInt16LE(files.length, 10);
	end.writeUInt32LE(listBytes.length, 12);
	end.writeUInt32LE(at, 16);
	return Buffer.concat([...parts, listBytes, end]);
}

/** Where the list of files begins in a zip made by zipOf (its end record is the last 22 bytes). */
const listStart = (zip: Buffer) => zip.readUInt32LE(zip.length - 22 + 16);

const refused = async (work: () => Promise<unknown>, code: string, says?: RegExp) => {
	await assert.rejects(work, (e) => {
		assert.ok(e instanceof ProgramError, `a ProgramError, not ${e}`);
		assert.equal(e.code, code);
		if (says) assert.match(e.message, says);
		return true;
	});
};

test('each system has its release file, as the backend names them', () => {
	const file = (platform: string, arch: string) => assetFor(platform, arch)?.file ?? null;
	assert.equal(file('linux', 'x64'), 'convex-local-backend-x86_64-unknown-linux-gnu.zip');
	assert.equal(file('linux', 'arm64'), 'convex-local-backend-aarch64-unknown-linux-gnu.zip');
	assert.equal(file('darwin', 'arm64'), 'convex-local-backend-aarch64-apple-darwin.zip');
	assert.equal(file('darwin', 'x64'), 'convex-local-backend-x86_64-apple-darwin.zip');
	assert.equal(file('win32', 'x64'), 'convex-local-backend-x86_64-pc-windows-msvc.zip');
	// Windows has one program; on ARM the system runs the x64 one.
	assert.equal(file('win32', 'arm64'), 'convex-local-backend-x86_64-pc-windows-msvc.zip');
	assert.equal(file('freebsd', 'x64'), null);
	assert.equal(file('linux', 'riscv64'), null);
});

test('every release file is named with its size and a whole SHA-256', () => {
	const seen = new Set<string>();
	for (const [platform, arch] of [
		['linux', 'x64'],
		['linux', 'arm64'],
		['darwin', 'arm64'],
		['darwin', 'x64'],
		['win32', 'x64']
	]) {
		const asset = assetFor(platform, arch)!;
		assert.match(asset.sha256, /^[0-9a-f]{64}$/, asset.file);
		assert.ok(asset.size > 10_000_000, asset.file);
		seen.add(asset.sha256);
	}
	assert.equal(seen.size, 5);
	assert.match(PROGRAM_VERSION, /^precompiled-\d{4}-\d{2}-\d{2}-[0-9a-f]+$/);
	assert.equal(
		downloadUrl(PROGRAM_VERSION, 'a.zip'),
		`https://github.com/convex/convex-backend/releases/download/${PROGRAM_VERSION}/a.zip`
	);
});

test('the program is looked for where Convex’s tool keeps it, then under XDG_CACHE_HOME', () => {
	assert.equal(toolCache({}, 'linux', '/u/a'), join('/u/a', '.cache', 'convex'));
	assert.equal(toolCache({}, 'darwin', '/Users/a'), join('/Users/a', '.cache', 'convex'));
	assert.equal(toolCache({ LOCALAPPDATA: 'L' }, 'win32', 'H'), join('L', 'convex'));
	assert.equal(
		toolCache({ USERPROFILE: 'U' }, 'win32', 'H'),
		join('U', 'AppData', 'Local', 'convex')
	);
	assert.equal(toolCache({}, 'win32', 'H'), join('H', 'AppData', 'Local', 'convex'));

	const tool = join('/u/a', '.cache', 'convex', 'binaries');
	assert.deepEqual(programFolders({}, 'linux', '/u/a'), [tool]);
	assert.deepEqual(programFolders({ XDG_CACHE_HOME: '/x' }, 'linux', '/u/a'), [
		tool,
		join('/x', 'convex', 'binaries')
	]);
	// The same folder named twice is one folder.
	assert.deepEqual(programFolders({ XDG_CACHE_HOME: '/u/a/.cache' }, 'linux', '/u/a'), [tool]);
	assert.equal(programName('win32'), 'convex-local-backend.exe');
	assert.equal(programName('linux'), 'convex-local-backend');
});

test('the newest version that holds a program is the one found', () => {
	const dir = scratch();
	try {
		const first = join(dir, 'first');
		const second = join(dir, 'second');
		assert.equal(findProgram([first, second], 'linux'), null);
		for (const version of ['precompiled-2026-01-15-aaa', 'precompiled-2026-11-21-bbb']) {
			mkdirSync(join(first, version), { recursive: true });
			writeFileSync(join(first, version, 'convex-local-backend'), 'x');
		}
		// A version's folder without the program (a download that never finished) is passed over.
		mkdirSync(join(first, 'precompiled-2026-12-01-ccc'), { recursive: true });
		assert.equal(
			findProgram([first, second], 'linux'),
			join(first, 'precompiled-2026-11-21-bbb', 'convex-local-backend')
		);
		// The second folder is asked only when the first has none.
		mkdirSync(join(second, 'precompiled-2026-12-24-ddd'), { recursive: true });
		writeFileSync(join(second, 'precompiled-2026-12-24-ddd', 'convex-local-backend'), 'x');
		assert.equal(
			findProgram([join(dir, 'none'), second], 'linux'),
			join(second, 'precompiled-2026-12-24-ddd', 'convex-local-backend')
		);
		assert.equal(findProgram([first, second], 'win32'), null);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

/*
 * A zip that Python's zipfile wrote, so the reader is checked against a writer that is not
 * this file's: note.txt stored, convex-local-backend deflated ("the database program\n", 40
 * times). Made with zipfile.ZipFile.writestr and printed as base64.
 */
const FOREIGN_ZIP =
	'UEsDBBQAAAAAAAAAIVw8QlUPEAAAABAAAAAIAAAAbm90ZS50eHRzdG9yZWQgYXMgaXQgaXMKUEsDBBQAAAAIAAAAIVwlG2JoIAAAAEgDAAAUAAAAY29udmV4LWxvY2FsLWJhY2tlbmQryUhVSEksSUxKLE5VKCjKTy9KzOUqGRUcFRwVJEUQAFBLAQIUAxQAAAAAAAAAIVw8QlUPEAAAABAAAAAIAAAAAAAAAAAAAACAAQAAAABub3RlLnR4dFBLAQIUAxQAAAAIAAAAIVwlG2JoIAAAAEgDAAAUAAAAAAAAAAAAAACAATYAAABjb252ZXgtbG9jYWwtYmFja2VuZFBLBQYAAAAAAgACAHgAAACIAAAAAAA=';

test('a file is unpacked from a zip another tool wrote, deflated or stored', async () => {
	const dir = scratch();
	try {
		const zip = join(dir, 'a.zip');
		writeFileSync(zip, Buffer.from(FOREIGN_ZIP, 'base64'));
		await unpack(zip, 'convex-local-backend', join(dir, 'program'));
		assert.equal(readFileSync(join(dir, 'program'), 'utf8'), 'the database program\n'.repeat(40));
		await unpack(zip, 'note.txt', join(dir, 'note'));
		assert.equal(readFileSync(join(dir, 'note'), 'utf8'), 'stored as it is\n');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a large file comes out byte for byte, and an empty one comes out empty', async () => {
	const dir = scratch();
	try {
		// Larger than one read of the file, with bytes that do not repeat.
		const big = Buffer.alloc(3_000_000);
		for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 9)) & 0xff;
		const zip = join(dir, 'a.zip');
		writeFileSync(
			zip,
			zipOf([
				{ name: 'empty', data: Buffer.alloc(0) },
				{ name: 'big', data: big, deflate: true },
				{ name: 'plain', data: big.subarray(0, 100_000) }
			])
		);
		await unpack(zip, 'big', join(dir, 'big'));
		assert.ok(readFileSync(join(dir, 'big')).equals(big));
		await unpack(zip, 'plain', join(dir, 'plain'));
		assert.ok(readFileSync(join(dir, 'plain')).equals(big.subarray(0, 100_000)));
		await unpack(zip, 'empty', join(dir, 'empty'));
		assert.equal(statSync(join(dir, 'empty')).size, 0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('an archive that is not a plain, whole zip is refused, and says why', async () => {
	const dir = scratch();
	try {
		const data = Buffer.from('the database program\n'.repeat(200));
		const good = zipOf([{ name: 'program', data, deflate: true }]);
		const write = (bytes: Buffer) => {
			writeFileSync(join(dir, 'a.zip'), bytes);
			return () => unpack(join(dir, 'a.zip'), 'program', join(dir, 'out'));
		};
		const changed = (change: (zip: Buffer) => void) => {
			const zip = Buffer.from(good);
			change(zip);
			return write(zip);
		};

		await refused(
			write(Buffer.from('not a zip at all, only words')),
			'archive_invalid',
			/not a zip/
		);
		await refused(
			() => unpack(join(dir, 'a.zip'), 'other', join(dir, 'out')),
			'archive_invalid',
			/not a zip/
		);
		writeFileSync(join(dir, 'a.zip'), good);
		await refused(
			() => unpack(join(dir, 'a.zip'), 'other', join(dir, 'out')),
			'archive_invalid',
			/holds no other/
		);
		// encrypted: the first flag bit of the file's line in the list
		await refused(
			changed((zip) => zip.writeUInt16LE(1, listStart(zip) + 8)),
			'archive_invalid',
			/encrypted/
		);
		// packed another way (12 is bzip2)
		await refused(
			changed((zip) => zip.writeUInt16LE(12, listStart(zip) + 10)),
			'archive_invalid',
			/method 12/
		);
		// zip64: the end record says "look elsewhere" for the number of files
		await refused(
			changed((zip) => zip.writeUInt16LE(0xffff, zip.length - 22 + 10)),
			'archive_invalid',
			/zip64/
		);
		// the list says the file is longer than the archive
		await refused(
			changed((zip) => zip.writeUInt32LE(zip.length * 2, listStart(zip) + 20)),
			'archive_invalid',
			/cut off/
		);
		// one byte of the packed data is another
		await refused(
			changed((zip) => {
				zip[30 + 'program'.length + 6] ^= 0xff;
			}),
			'archive_invalid',
			/damaged|checksum/
		);
		// stored bytes that are not the ones the checksum was made of
		const stored = zipOf([{ name: 'program', data }]);
		stored[30 + 'program'.length + 6] ^= 0xff;
		await refused(write(stored), 'archive_invalid', /does not match its checksum/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

/** A release file made here, with the size and SHA-256 that go with it. */
function release(content: string, name = 'convex-local-backend') {
	const zip = zipOf([{ name, data: Buffer.from(content), deflate: true }]);
	const asset: Asset = {
		file: 'convex-local-backend-test.zip',
		sha256: createHash('sha256').update(zip).digest('hex'),
		size: zip.length
	};
	return { zip, asset };
}

/** A stand-in for fetch: answers with these bytes, in pieces, and notes what was asked. */
function serving(body: Buffer, status = 200) {
	const asked: string[] = [];
	const fetch = (async (url: string | URL | Request) => {
		asked.push(String(url));
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				for (let at = 0; at < body.length; at += 97) {
					controller.enqueue(body.subarray(at, at + 97));
				}
				controller.close();
			}
		});
		return new Response(stream, { status });
	}) as typeof globalThis.fetch;
	return { fetch, asked };
}

/** What a fetch into `cache` left behind beside the versions: nothing, when it cleans up. */
const leftovers = (cache: string) =>
	existsSync(cache) ? readdirSync(cache).filter((name) => name !== 'binaries') : [];

test('a download is kept under its version, can be run, and says what it does', async () => {
	const cache = scratch();
	try {
		// Long enough, and mixed enough, that it arrives in many pieces: a line for every tenth.
		let seed = 7;
		const filler = Array.from({ length: 4000 }, () =>
			String.fromCharCode(33 + ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 90))
		).join('');
		const program = `#!/bin/sh\necho the program\n# ${filler}\n`;
		const { zip, asset } = release(program);
		const { fetch, asked } = serving(zip);
		const lines: string[] = [];
		const file = await fetchProgram({
			version: 'precompiled-2026-11-30-test',
			asset,
			cache,
			platform: 'linux',
			log: (line) => lines.push(line),
			fetch
		});
		assert.equal(
			file,
			join(cache, 'binaries', 'precompiled-2026-11-30-test', 'convex-local-backend')
		);
		assert.equal(readFileSync(file, 'utf8'), program);
		assert.equal(statSync(file).mode & 0o111, 0o111);
		assert.deepEqual(asked, [
			'https://github.com/convex/convex-backend/releases/download/precompiled-2026-11-30-test/convex-local-backend-test.zip'
		]);
		assert.deepEqual(leftovers(cache), []);
		// What the desktop shell waits for: the first line while it runs, the last once it is there.
		assert.ok(lines[0].startsWith(`${FETCHING}, once:`), lines[0]);
		assert.ok(lines.at(-1)!.startsWith(`${FETCHED} in `), lines.at(-1));
		const steps = lines.filter((line) => /^fetching the database program: \d0%$/.test(line));
		assert.deepEqual(
			steps.map((line) => line.split(': ')[1]),
			['10%', '20%', '30%', '40%', '50%', '60%', '70%', '80%', '90%']
		);
		// and it is found by the next start
		assert.equal(findProgram([join(cache, 'binaries')], 'linux'), file);
	} finally {
		rmSync(cache, { recursive: true, force: true });
	}
});

test('on Windows the program keeps its .exe name', async () => {
	const cache = scratch();
	try {
		const { zip, asset } = release('MZ', 'convex-local-backend.exe');
		const file = await fetchProgram({
			version: 'v',
			asset,
			cache,
			platform: 'win32',
			log: () => {},
			fetch: serving(zip).fetch
		});
		assert.equal(file, join(cache, 'binaries', 'v', 'convex-local-backend.exe'));
		assert.equal(readFileSync(file, 'utf8'), 'MZ');
	} finally {
		rmSync(cache, { recursive: true, force: true });
	}
});

test('a download whose bytes are not the ones named is not kept', async () => {
	const cache = scratch();
	try {
		const { zip, asset } = release('the program');
		const other = release('another program').zip;
		await refused(
			() =>
				fetchProgram({
					version: 'v',
					asset,
					cache,
					platform: 'linux',
					log: () => {},
					fetch: serving(other).fetch
				}),
			'fetch_mismatch',
			/SHA-256 differs.*CONVEX_BIN/s
		);
		assert.deepEqual(leftovers(cache), []);
		assert.equal(findProgram([join(cache, 'binaries')], 'linux'), null);
		// Cut short, it is as wrong as changed.
		await refused(
			() =>
				fetchProgram({
					version: 'v',
					asset,
					cache,
					platform: 'linux',
					log: () => {},
					fetch: serving(zip.subarray(0, zip.length - 40)).fetch
				}),
			'fetch_mismatch'
		);
		assert.deepEqual(leftovers(cache), []);
	} finally {
		rmSync(cache, { recursive: true, force: true });
	}
});

test('a download that fails says what happened and what to do, and leaves nothing', async () => {
	const cache = scratch();
	try {
		const { zip, asset } = release('the program');
		const attempt = (fetch: typeof globalThis.fetch, stallMs?: number) => () =>
			fetchProgram({
				version: 'v',
				asset,
				cache,
				platform: 'linux',
				log: () => {},
				fetch,
				stallMs
			});

		// no connection: Node says "fetch failed" and keeps the reason underneath
		const offline = (async () => {
			throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
		}) as typeof globalThis.fetch;
		await refused(
			attempt(offline),
			'fetch_unreachable',
			/could not be fetched: ENOTFOUND\. It comes from https:\/\/github\.com\/convex\/convex-backend\/releases\/download\/v\/convex-local-backend-test\.zip, once\..*firewall.*CONVEX_BIN/s
		);
		// the address answers, but not with the file
		await refused(attempt(serving(zip, 404).fetch), 'fetch_refused', /answered 404.*CONVEX_BIN/s);
		// the line goes quiet half way: given up after the time it may stand still
		const quiet = (async (_url: string | URL | Request, init?: RequestInit) => {
			const stream = new ReadableStream<Uint8Array>({
				start(controller) {
					controller.enqueue(zip.subarray(0, 20));
					init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
				}
			});
			return new Response(stream, { status: 200 });
		}) as typeof globalThis.fetch;
		await refused(attempt(quiet, 60), 'fetch_stalled', /nothing arrived.*CONVEX_BIN/s);
		// it never answers at all
		const silent = ((_url: string | URL | Request, init?: RequestInit) =>
			new Promise((_resolve, reject) => {
				init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
			})) as typeof globalThis.fetch;
		await refused(attempt(silent, 60), 'fetch_stalled');
		// what arrived is no archive of the program
		const wrong = release('the program', 'something-else');
		await refused(
			() =>
				fetchProgram({
					version: 'v',
					asset: wrong.asset,
					cache,
					platform: 'linux',
					log: () => {},
					fetch: serving(wrong.zip).fetch
				}),
			'archive_invalid',
			/holds no convex-local-backend/
		);

		assert.deepEqual(leftovers(cache), []);
		assert.equal(findProgram([join(cache, 'binaries')], 'linux'), null);
	} finally {
		rmSync(cache, { recursive: true, force: true });
	}
});

test('a program that is already here is used, and nothing is downloaded', async () => {
	const home = scratch();
	try {
		const never = (async () => {
			throw new Error('the network was asked');
		}) as typeof globalThis.fetch;
		const log = () => assert.fail('nothing to say when the program is here');

		// the one CONVEX_BIN names
		const named = join(home, 'my-backend');
		writeFileSync(named, 'x');
		assert.equal(
			await databaseProgram({
				env: { CONVEX_BIN: named },
				home,
				platform: 'linux',
				fetch: never,
				log
			}),
			named
		);
		await refused(
			() =>
				databaseProgram({
					env: { CONVEX_BIN: join(home, 'gone') },
					home,
					platform: 'linux',
					fetch: never,
					log
				}),
			'program_missing',
			/CONVEX_BIN names no file/
		);

		// the one Convex's tool downloaded, whatever its version
		const kept = join(home, '.cache', 'convex', 'binaries', 'precompiled-2026-01-15-aaa');
		mkdirSync(kept, { recursive: true });
		writeFileSync(join(kept, 'convex-local-backend'), 'x');
		assert.equal(
			await databaseProgram({ env: {}, home, platform: 'linux', arch: 'x64', fetch: never, log }),
			join(kept, 'convex-local-backend')
		);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test('with no program on the machine, the pinned one is asked for once; a system without one is told', async () => {
	const home = scratch();
	try {
		const asked: string[] = [];
		const refuses = (async (url: string | URL | Request) => {
			asked.push(String(url));
			return new Response('no', { status: 503 });
		}) as typeof globalThis.fetch;
		await refused(
			() =>
				databaseProgram({
					env: {},
					home,
					platform: 'linux',
					arch: 'x64',
					fetch: refuses,
					log: () => {}
				}),
			'fetch_refused'
		);
		assert.deepEqual(asked, [
			downloadUrl(PROGRAM_VERSION, 'convex-local-backend-x86_64-unknown-linux-gnu.zip')
		]);
		await refused(
			() =>
				databaseProgram({
					env: {},
					home,
					platform: 'freebsd',
					arch: 'x64',
					fetch: refuses,
					log: () => {}
				}),
			'platform_unsupported',
			/No database program is published for freebsd on x64.*CONVEX_BIN/s
		);
		assert.equal(asked.length, 1);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test('the lines the desktop shell waits for are the ones the start writes', () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
	const shell = read('../src-tauri/src/lib.rs');
	const start = read('../server/start.ts');
	// start.ts puts "[start] " before every line of the program's.
	assert.ok(start.includes('console.log(`[start] ${line}`)'));
	assert.ok(shell.includes(`"[start] ${FETCHING}"`), 'the shell knows the line of a download');
	assert.ok(shell.includes(`"[start] ${FETCHED}"`), 'and the line that ends it');
	assert.ok(shell.includes('"[start] open http"') && start.includes('[start] open http'));
	// and the bundled page shows it as a step (the next test)
});

test("the start page's steps begin and end at lines the start writes", () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
	const page = read('../src-tauri/fallback/index.html');
	const backend = read('../server/backend.ts');
	// The page reads each line without the "[start] " the server puts before it.
	assert.ok(page.includes(`line.startsWith('${FETCHING}')`), 'a download begins');
	assert.ok(page.includes(`line.startsWith('${FETCHED}')`), 'and ends');
	for (const line of [
		'starting the database',
		'setting up the functions',
		'functions pushed',
		'functions are up to date'
	]) {
		assert.ok(backend.includes(`log('${line}')`), `the start writes "${line}"`);
		assert.ok(page.includes(`line === '${line}'`), `the page reads "${line}"`);
	}
	assert.ok(backend.includes('log(`database up on'));
	assert.ok(page.includes("line.startsWith('database up')"));
	// the shell hands the page those lines
	const shell = read('../src-tauri/src/lib.rs');
	assert.ok(shell.includes('strip_prefix("[start] ")'));
	// and every step has words in both languages
	for (const step of ['server', 'fetch', 'database', 'functions', 'open']) {
		assert.equal(page.split(`\t${step}: '`).length - 1, 2, step);
	}
});
