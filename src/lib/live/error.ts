import type { ErrorCode } from '../errors.ts';

/**
 * An artifact could not be read or changed as asked. The `code` is the contract (errors.ts);
 * the message is prose for whoever asked (an agent, a log).
 */
export class ArtifactError extends Error {
	code: ErrorCode;
	constructor(code: ErrorCode, message: string) {
		super(message);
		this.code = code;
	}
}
