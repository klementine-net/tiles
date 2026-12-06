/*
 * Why a start stopped, as a code: the server writes it into its log (`[start] stopped: <code>`)
 * before the message, and the desktop app's start page says what to do for each code
 * (src-tauri/fallback/index.html). The code is the contract between the two: never rename one.
 */
import { isAbsolute, relative } from 'node:path';
import { ProgramError, type ProgramErrorCode } from './program.ts';

/** A failure of the start itself; the program's own failures are ProgramError's codes. */
export type StartErrorCode =
	/** The data folder cannot be made, read or written. */
	| 'data_folder'
	/** No room left on the disk. */
	| 'disk_full'
	/** Another server that is still running has this data folder open. */
	| 'data_in_use'
	/** The data folder's secret is not one this server made. */
	| 'secret_invalid'
	/** The app's port is taken. */
	| 'port_taken'
	/** The database stopped while starting, or never answered. */
	| 'database_failed'
	/** Setting up this version's functions in the database failed. */
	| 'setup_failed';

export type StoppedCode = StartErrorCode | ProgramErrorCode | 'unknown';

/** What the log says before the code. */
export const STOPPED = 'stopped:';

export class StartError extends Error {
	code: StartErrorCode;
	constructor(code: StartErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'StartError';
		this.code = code;
	}
}

const inside = (folder: string, path: string) => {
	const rel = relative(folder, path);
	return !rel.startsWith('..') && !isAbsolute(rel);
};

/** The errors of a file system call that mean the folder is missing or not this server's to use. */
const FOLDER = new Set(['EACCES', 'EPERM', 'EROFS', 'ENOENT', 'ENOTDIR', 'EISDIR']);

/** The code for whatever stopped a start whose data is in `dataDir`. */
export function stoppedCode(error: unknown, dataDir: string): StoppedCode {
	if (error instanceof StartError || error instanceof ProgramError) return error.code;
	const failure = error as NodeJS.ErrnoException | null;
	if (failure?.code === 'ENOSPC') return 'disk_full';
	if (failure?.code && FOLDER.has(failure.code) && failure.path && inside(dataDir, failure.path)) {
		return 'data_folder';
	}
	return 'unknown';
}
