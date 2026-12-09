/*
 * What a server the desktop app started hands to a report of a problem
 * (src/lib/server/report.ts): the system it runs on and the end of its own log. The app writes
 * what this server says into `server.log` in the data folder (src-tauri/src/lib.rs), anew at
 * every start, so the log holds one run. What of it a report may carry is decided in
 * src/lib/report.ts, not here.
 */
import { open } from 'node:fs/promises';
import { arch, homedir, platform, release } from 'node:os';
import { join } from 'node:path';
import type { ReportSource } from '../src/lib/server/report.ts';

/** The log's name in the data folder; the desktop app names the same (tests/report.test.ts). */
export const LOG_NAME = 'server.log';

/** How much of the log's end is read. */
const TAIL = 64 * 1024;

/** The end of a file as text, from the first whole line; empty when it cannot be read. */
export async function endOf(path: string, bytes: number = TAIL): Promise<string> {
	let file;
	try {
		file = await open(path, 'r');
		const { size } = await file.stat();
		const from = Math.max(0, size - bytes);
		const buffer = Buffer.alloc(size - from);
		await file.read(buffer, 0, buffer.length, from);
		const text = buffer.toString('utf8');
		// Cut in the middle of a line: that line is dropped.
		return from > 0 ? text.slice(text.indexOf('\n') + 1) : text;
	} catch {
		return '';
	} finally {
		await file?.close();
	}
}

/** The source of this server's part of a report; undefined where the desktop app did not start it. */
export function reportOf(env: NodeJS.ProcessEnv, dataDir: string): ReportSource | undefined {
	if (!env.TILES_APP) return undefined;
	return async () => ({
		system: `${platform()} ${arch()} ${release()}, Node ${process.version}`,
		log: await endOf(join(dataDir, LOG_NAME)),
		home: homedir()
	});
}
