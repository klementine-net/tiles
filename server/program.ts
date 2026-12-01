/*
 * The database program: Convex's backend as one file (`convex-local-backend`). Where it is on
 * this machine, and fetching it when it is not there yet.
 *
 * It is looked for in this order:
 *   1. the file CONVEX_BIN names
 *   2. the newest one in the folder Convex's own tool keeps them in (`pnpm convex` puts one
 *      there), so a development checkout and the one server share one copy
 *   3. else it is downloaded, once, into that same folder
 *
 * What is downloaded is one fixed version: the one this code was run against, from the
 * backend's releases on GitHub, and it is only kept when its bytes are the ones named here.
 * The address and the folders are the ones Convex's tool uses (its localDeployment/download
 * and filePaths); the fixed version and the check of the bytes are this file's own. To move
 * to a newer program, change PROGRAM_VERSION and take each file's size and SHA-256 from that
 * release's list of assets (GitHub's API gives both), then run the one server once.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
	chmodSync,
	createWriteStream,
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync
} from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough, Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { crc32, createInflateRaw } from 'node:zlib';

/** The backend release that is downloaded when the machine has no program yet. */
export const PROGRAM_VERSION = 'precompiled-2026-11-30-e48d3c8';

/** One file of that release: its name, its size in bytes and the SHA-256 of its bytes. */
export type Asset = { file: string; sha256: string; size: number };

const ASSETS: Record<string, Asset> = {
	'darwin-arm64': {
		file: 'convex-local-backend-aarch64-apple-darwin.zip',
		sha256: '5a6f6d23d8d48b513ce416fdfec18aaea4e249395ef6bc3608c116101ea1252e',
		size: 56_477_564
	},
	'darwin-x64': {
		file: 'convex-local-backend-x86_64-apple-darwin.zip',
		sha256: 'b0e35a6f293dfd3ff8edbc4289a3bca905dd8cc1e0e62b1380d1ffb1b4113a22',
		size: 60_454_823
	},
	'linux-arm64': {
		file: 'convex-local-backend-aarch64-unknown-linux-gnu.zip',
		sha256: '37b7f23aa3b79223e52f30034659b311132c9f48f2d4427725574ef0f95aa0f9',
		size: 63_057_458
	},
	'linux-x64': {
		file: 'convex-local-backend-x86_64-unknown-linux-gnu.zip',
		sha256: 'ebae14bd0ab6a8086f12df77c47a9e66c2e4ab04470c77bc08aa97254a80d24c',
		size: 65_180_107
	},
	'win32-x64': {
		file: 'convex-local-backend-x86_64-pc-windows-msvc.zip',
		sha256: '55d28bcae3331f501cffc9253ec45872bebda4ae9304dc915c583c4a0cb4ec99',
		size: 50_904_347
	}
};

/*
 * What the start says while it downloads, and once the program is there. The desktop shell
 * reads the server's log for these two (src-tauri/src/lib.rs), as it does for the line that
 * says the app is open: change them there too.
 */
export const FETCHING = 'fetching the database program';
export const FETCHED = 'the database program is kept';

/** Why there is no program to start. The code is for callers and tests, the message for a person. */
export type ProgramErrorCode =
	| 'program_missing'
	| 'platform_unsupported'
	| 'fetch_unreachable'
	| 'fetch_refused'
	| 'fetch_stalled'
	| 'fetch_mismatch'
	| 'archive_invalid';

export class ProgramError extends Error {
	code: ProgramErrorCode;
	constructor(code: ProgramErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'ProgramError';
		this.code = code;
	}
}

/** The release file for a system, or null where the backend publishes none. */
export function assetFor(platform: string, arch: string): Asset | null {
	// Windows has one program, for x64; on ARM the system runs it as it runs other x64 programs.
	const key = platform === 'win32' ? 'win32-x64' : `${platform}-${arch}`;
	return ASSETS[key] ?? null;
}

export function programName(platform: string): string {
	return platform === 'win32' ? 'convex-local-backend.exe' : 'convex-local-backend';
}

export function downloadUrl(version: string, file: string): string {
	return `https://github.com/convex/convex-backend/releases/download/${version}/${file}`;
}

/** The folder Convex's own tool keeps its downloads in on this system. */
export function toolCache(env: NodeJS.ProcessEnv, platform: string, home: string): string {
	if (platform === 'win32') {
		if (env.LOCALAPPDATA) return join(env.LOCALAPPDATA, 'convex');
		return join(env.USERPROFILE ?? home, 'AppData', 'Local', 'convex');
	}
	return join(home, '.cache', 'convex');
}

/**
 * Where a program may already be: the tool's folder, then the one under XDG_CACHE_HOME, which
 * this server read before it fetched anything itself. Each holds one folder per version.
 */
export function programFolders(env: NodeJS.ProcessEnv, platform: string, home: string): string[] {
	const folders = [join(toolCache(env, platform, home), 'binaries')];
	if (env.XDG_CACHE_HOME) {
		const other = join(env.XDG_CACHE_HOME, 'convex', 'binaries');
		if (!folders.includes(other)) folders.push(other);
	}
	return folders;
}

/** The newest program in the first of these folders that has one, or null. */
export function findProgram(folders: string[], platform: string): string | null {
	const name = programName(platform);
	for (const folder of folders) {
		if (!existsSync(folder)) continue;
		const found = readdirSync(folder)
			.sort()
			.reverse()
			.map((version) => join(folder, version, name))
			.find((file) => existsSync(file));
		if (found) return found;
	}
	return null;
}

const archive = (why: string, cause?: unknown) =>
	new ProgramError('archive_invalid', `The downloaded archive could not be unpacked: ${why}.`, {
		cause
	});

/**
 * Writes one file of a zip archive to `dest`, reading the archive from disk piece by piece (the
 * program is some 200 MB unpacked). It reads what the backend's releases are: plain zip files,
 * stored or deflated. Anything else (zip64, encryption, another packing) is refused, and so is
 * a file whose bytes do not match the checksum the archive carries for it.
 */
export async function unpack(zip: string, name: string, dest: string): Promise<void> {
	const handle = await open(zip, 'r');
	try {
		const { size } = await handle.stat();
		// The end record is the last 22 bytes, or sits before a comment of at most 65535.
		const tail = Buffer.alloc(Math.min(size, 22 + 0xffff));
		await handle.read(tail, 0, tail.length, size - tail.length);
		let end = tail.length - 22;
		while (end >= 0 && tail.readUInt32LE(end) !== 0x06054b50) end--;
		if (end < 0) throw archive('it is not a zip file');
		const count = tail.readUInt16LE(end + 10);
		const listSize = tail.readUInt32LE(end + 12);
		const listStart = tail.readUInt32LE(end + 16);
		if (count === 0xffff || listSize === 0xffffffff || listStart === 0xffffffff) {
			throw archive('it is a zip64 file');
		}
		if (listStart + listSize > size) throw archive('its list of files is cut off');
		const list = Buffer.alloc(listSize);
		await handle.read(list, 0, listSize, listStart);

		let entry: {
			flags: number;
			method: number;
			crc: number;
			packed: number;
			size: number;
			header: number;
		} | null = null;
		for (let i = 0, at = 0; i < count && !entry; i++) {
			if (at + 46 > list.length || list.readUInt32LE(at) !== 0x02014b50) {
				throw archive('its list of files is damaged');
			}
			const nameLength = list.readUInt16LE(at + 28);
			if (list.toString('utf8', at + 46, at + 46 + nameLength) === name) {
				entry = {
					flags: list.readUInt16LE(at + 8),
					method: list.readUInt16LE(at + 10),
					crc: list.readUInt32LE(at + 16),
					packed: list.readUInt32LE(at + 20),
					size: list.readUInt32LE(at + 24),
					header: list.readUInt32LE(at + 42)
				};
			}
			at += 46 + nameLength + list.readUInt16LE(at + 30) + list.readUInt16LE(at + 32);
		}
		if (!entry) throw archive(`it holds no ${name}`);
		if (entry.flags & 1) throw archive('it is encrypted');
		if (entry.method !== 0 && entry.method !== 8) {
			throw archive(`it is packed in a way this server does not read (method ${entry.method})`);
		}
		if (entry.packed === 0xffffffff || entry.size === 0xffffffff || entry.header === 0xffffffff) {
			throw archive('it is a zip64 file');
		}
		const local = Buffer.alloc(30);
		await handle.read(local, 0, 30, entry.header);
		if (local.readUInt32LE(0) !== 0x04034b50) throw archive('its file is damaged');
		const start = entry.header + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
		if (start + entry.packed > size) throw archive('its file is cut off');

		let sum = 0;
		let written = 0;
		const measure = new Transform({
			transform(chunk: Buffer, _encoding, done) {
				sum = crc32(chunk, sum);
				written += chunk.length;
				done(null, chunk);
			}
		});
		const packed =
			entry.packed === 0
				? Readable.from([])
				: handle.createReadStream({ start, end: start + entry.packed - 1, autoClose: false });
		try {
			await pipeline(
				packed,
				entry.method === 8 ? createInflateRaw() : new PassThrough(),
				measure,
				createWriteStream(dest)
			);
		} catch (e) {
			throw archive('its data is damaged', e);
		}
		if (written !== entry.size || sum !== entry.crc) {
			throw archive('its data does not match its checksum');
		}
	} finally {
		await handle.close();
	}
}

export type FetchOptions = {
	version: string;
	asset: Asset;
	/** The tool's folder (toolCache): the program goes to binaries/<version>/ under it. */
	cache: string;
	platform: string;
	log: (line: string) => void;
	fetch?: typeof fetch;
	/** How long the download may stand still before it is given up (30 seconds). */
	stallMs?: number;
};

// What went wrong underneath a failed fetch: Node says "fetch failed" and keeps the reason in the cause.
function reason(e: unknown): string {
	const cause = (e as { cause?: { code?: string; message?: string } }).cause;
	return cause?.code ?? cause?.message ?? (e instanceof Error ? e.message : String(e));
}

async function download(url: string, file: string, options: FetchOptions): Promise<void> {
	const { asset, log } = options;
	const stallMs = options.stallMs ?? 30_000;
	const todo = `It comes from ${url}, once. Check the connection, or a firewall that holds Node back, and start again; or download that file yourself, unpack it and set CONVEX_BIN to the program in it.`;
	const abort = new AbortController();
	let stalled = false;
	let timer: NodeJS.Timeout | undefined;
	// A slow line is fine, a dead one is not: the limit is on standing still, not on the whole.
	const alive = () => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			stalled = true;
			abort.abort();
		}, stallMs);
	};
	const failed = (e: unknown) =>
		stalled
			? new ProgramError(
					'fetch_stalled',
					`The database program could not be fetched: nothing arrived for ${Math.round(stallMs / 1000)} seconds. ${todo}`,
					{ cause: e }
				)
			: new ProgramError(
					'fetch_unreachable',
					`The database program could not be fetched: ${reason(e)}. ${todo}`,
					{ cause: e }
				);
	alive();
	try {
		let response: Response;
		try {
			response = await (options.fetch ?? fetch)(url, { redirect: 'follow', signal: abort.signal });
		} catch (e) {
			throw failed(e);
		}
		if (response.status !== 200 || !response.body) {
			throw new ProgramError(
				'fetch_refused',
				`The database program could not be fetched: the server answered ${response.status}. ${todo}`
			);
		}
		const hash = createHash('sha256');
		let got = 0;
		let said = 0;
		const count = new Transform({
			transform(chunk: Buffer, _encoding, done) {
				alive();
				hash.update(chunk);
				got += chunk.length;
				// A line for every tenth: the desktop shell reads this log again and again.
				const tenth = Math.min(9, Math.floor((got / asset.size) * 10));
				if (tenth > said) {
					said = tenth;
					log(`${FETCHING}: ${tenth * 10}%`);
				}
				done(null, chunk);
			}
		});
		try {
			await pipeline(
				Readable.fromWeb(response.body as ReadableStream<Uint8Array>),
				count,
				createWriteStream(file)
			);
		} catch (e) {
			throw failed(e);
		}
		if (hash.digest('hex') !== asset.sha256) {
			throw new ProgramError(
				'fetch_mismatch',
				`The file from ${url} is not the one this version of Tiles was run against (its SHA-256 differs), so it was not kept. Start again; if it stays so, set CONVEX_BIN to a convex-local-backend you trust.`
			);
		}
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Downloads the program into the tool's folder and returns where it is. Nothing is left under
 * the program's own name unless all of it arrived, matched and was unpacked: it is written
 * beside the versions and moved into place last, so a start that was stopped half way leaves
 * no file a later start would take for a program.
 */
export async function fetchProgram(options: FetchOptions): Promise<string> {
	const { version, asset, cache, platform, log } = options;
	const name = programName(platform);
	const dest = join(cache, 'binaries', version, name);
	mkdirSync(cache, { recursive: true });
	const mark = randomBytes(6).toString('hex');
	const zip = join(cache, `tiles-fetch-${mark}.zip`);
	const part = join(cache, `tiles-fetch-${mark}.part`);
	log(`${FETCHING}, once: ${Math.round(asset.size / 1e6)} MB from github.com (${version})`);
	try {
		await download(downloadUrl(version, asset.file), zip, options);
		await unpack(zip, name, part);
		if (platform !== 'win32') chmodSync(part, 0o755);
		mkdirSync(dirname(dest), { recursive: true });
		renameSync(part, dest);
	} finally {
		rmSync(zip, { force: true });
		rmSync(part, { force: true });
	}
	log(`${FETCHED} in ${dest}`);
	return dest;
}

export type ProgramOptions = {
	env: NodeJS.ProcessEnv;
	log: (line: string) => void;
	platform?: string;
	arch?: string;
	home?: string;
	fetch?: typeof fetch;
	stallMs?: number;
};

/** The database program to start: the one named, else one already here, else fetched now. */
export async function databaseProgram(options: ProgramOptions): Promise<string> {
	const { env, log } = options;
	const platform = options.platform ?? process.platform;
	const arch = options.arch ?? process.arch;
	const home = options.home ?? homedir();
	if (env.CONVEX_BIN) {
		if (!existsSync(env.CONVEX_BIN)) {
			throw new ProgramError('program_missing', `CONVEX_BIN names no file: ${env.CONVEX_BIN}`);
		}
		return env.CONVEX_BIN;
	}
	const found = findProgram(programFolders(env, platform, home), platform);
	if (found) return found;
	const asset = assetFor(platform, arch);
	if (!asset) {
		throw new ProgramError(
			'platform_unsupported',
			`No database program is published for ${platform} on ${arch}. Build one from github.com/convex/convex-backend and set CONVEX_BIN to it.`
		);
	}
	return fetchProgram({
		version: PROGRAM_VERSION,
		asset,
		cache: toolCache(env, platform, home),
		platform,
		log,
		fetch: options.fetch,
		stallMs: options.stallMs
	});
}
