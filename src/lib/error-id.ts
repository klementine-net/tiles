/**
 * A short reference for one failure: shown on the error page and written to the log with the
 * details, so a person can quote it and it can be found. Eight hex characters; not a secret.
 */
export const errorId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 8);

/** The log line for an unexpected failure: one JSON object, the reference first. */
export function logFailure(id: string, where: 'server' | 'browser', path: string, error: unknown) {
	const e = error instanceof Error ? error : undefined;
	console.error(
		JSON.stringify({
			ref: id,
			where,
			path,
			error: e ? `${e.name}: ${e.message}` : String(error),
			stack: e?.stack?.split('\n').slice(0, 8).join('\n')
		})
	);
}
