/**
 * A short reference for one failure: shown on the error page and written to the log with the
 * details, so a person can quote it and it can be found. Eight hex characters; not a secret.
 */
export const errorId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 8);

/** How many of a window's own failures are kept for a report. */
const KEPT = 5;
const kept: string[] = [];

/**
 * The failures this window logged itself, the newest last, as their log lines. They stand in
 * the browser's console and in no server's log, so a report of a problem takes them from here
 * (src/lib/report.ts). Kept until the page is left.
 */
export const windowFailures = (): readonly string[] => kept;

/** The log line for an unexpected failure: one JSON object, the reference first. */
export function logFailure(id: string, where: 'server' | 'browser', path: string, error: unknown) {
	const e = error instanceof Error ? error : undefined;
	const line = JSON.stringify({
		ref: id,
		where,
		path,
		error: e ? `${e.name}: ${e.message}` : String(error),
		stack: e?.stack?.split('\n').slice(0, 8).join('\n')
	});
	console.error(line);
	if (where === 'browser') {
		kept.push(line);
		if (kept.length > KEPT) kept.shift();
	}
}
