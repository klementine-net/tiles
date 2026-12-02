import { ConvexError } from 'convex/values';
import type { ErrorCode } from '../../src/lib/errors';
import { ArtifactError } from '../../src/lib/live/error';

/** The payload of every ConvexError the app throws: the code is the contract, the detail is prose. */
export type ErrorData = {
	code: ErrorCode;
	detail: string;
};

/** A ConvexError carrying `{ code, detail }`. Always `throw fail(…)`. Codes: src/lib/errors.ts. */
export function fail(code: ErrorCode, detail: string): ConvexError<ErrorData> {
	return new ConvexError({ code, detail });
}

/**
 * A refusal of the shared code under src/lib (an ArtifactError) as the ConvexError a caller
 * reads; anything else as it was. For a `catch` around that code: `throw convexError(e)`.
 */
export function convexError(e: unknown): unknown {
	return e instanceof ArtifactError ? fail(e.code, e.message) : e;
}
