import { SheetError, type SheetErrorCode } from '@klementine/svelte-sheet/core';
import type { ErrorCode } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';

/**
 * The sheet's engine is a library (`@klementine/svelte-sheet`) with an error class of its own,
 * `SheetError`. Everything outside this kind knows `ArtifactError`: the agent's door, a file
 * being opened, a card that reads a table. So every way into the kind runs its work through
 * this, and what the engine refuses leaves as this app's error, with the same words.
 *
 * Most of the engine's codes are this app's codes as they are (`sheet_full` among them: rows or
 * columns were to be put in, and the sheet's last ones hold something). The three about a cell's kind
 * (a checkbox, a dropdown, a small graph) say `cell_` here, because in this app a kind is what
 * an artifact is (`kind_mismatch`). The map lists every code of the engine: it stops compiling
 * when the library adds one, so a new code is decided here and never reaches an agent as
 * `internal`.
 */
const CODES: Record<SheetErrorCode, ErrorCode> = {
	cell_invalid: 'cell_invalid',
	range_invalid: 'range_invalid',
	file_invalid: 'file_invalid',
	kind_invalid: 'cell_kind_invalid',
	kind_unknown: 'cell_kind_unknown',
	value_invalid: 'cell_value_invalid',
	sheet_full: 'sheet_full'
};

/** This app's code for one of the engine's: how a key the grid refused is said to a person. */
export const appCode = (code: SheetErrorCode): ErrorCode => CODES[code];

/** Runs work of the sheet's engine; what the engine refuses leaves as this app's error. */
export function asArtifactErrors<T>(work: () => T): T {
	try {
		const result = work();
		if (result instanceof Promise) {
			return result.catch((e: unknown) => {
				throw translated(e);
			}) as T;
		}
		return result;
	} catch (e) {
		throw translated(e);
	}
}

const translated = (e: unknown) =>
	e instanceof SheetError ? new ArtifactError(CODES[e.code], e.message) : e;
