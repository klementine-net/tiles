import { BoardError, type BoardErrorCode } from '@klementine/svelte-board/core';
import type { ErrorCode } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';

/**
 * The kanban's engine is a library (`@klementine/svelte-board`) with an error class of its own,
 * `BoardError`. Everything outside this kind knows `ArtifactError`: the agent's door, a file
 * being opened, a copy being read. So every way into the kind runs its work through this, and
 * what the engine refuses leaves as this app's error, with the same words.
 *
 * The engine's codes are this app's codes as they are, except `bad_file`: a file that cannot be
 * read is `file_invalid` here for every kind, and a kanban's is no other thing. The map lists
 * every code of the engine: it stops compiling when the library adds one, so a new code is
 * decided here and never reaches an agent as `internal`.
 */
const CODES: Record<BoardErrorCode, ErrorCode> = {
	unknown_column: 'unknown_column',
	unknown_card: 'unknown_card',
	duplicate_id: 'duplicate_id',
	bad_text: 'bad_text',
	bad_props: 'bad_props',
	bad_file: 'file_invalid'
};

/**
 * Runs work of the kanban's engine; what the engine refuses leaves as this app's error. With
 * `where` (one step of several, an agent's `update[2]`), the refusal says which step it was.
 */
export function asArtifactErrors<T>(work: () => T, where?: string): T {
	try {
		const result = work();
		if (result instanceof Promise) {
			return result.catch((e: unknown) => {
				throw translated(e, where);
			}) as T;
		}
		return result;
	} catch (e) {
		throw translated(e, where);
	}
}

/**
 * Runs a change a person asked for on the screen. A column or a card that someone else took
 * away in the meantime is no failure there: nothing is left to change, and the board already
 * shows it gone. Anything else the engine refuses is thrown on.
 */
export function unlessGone(work: () => void): void {
	try {
		work();
	} catch (e) {
		const gone =
			e instanceof BoardError && (e.code === 'unknown_card' || e.code === 'unknown_column');
		if (!gone) throw e;
	}
}

const translated = (e: unknown, where?: string) =>
	e instanceof BoardError
		? new ArtifactError(CODES[e.code], where ? `${where}: ${e.message}` : e.message)
		: e;
