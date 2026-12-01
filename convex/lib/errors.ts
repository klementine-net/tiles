import { ConvexError } from 'convex/values';
import type { ErrorCode } from '../../src/lib/errors';

/** The payload of every ConvexError the app throws: the code is the contract, the detail is prose. */
export type ErrorData = {
	code: ErrorCode;
	detail: string;
};

/** A ConvexError carrying `{ code, detail }`. Always `throw fail(…)`. Codes: src/lib/errors.ts. */
export function fail(code: ErrorCode, detail: string): ConvexError<ErrorData> {
	return new ConvexError({ code, detail });
}
