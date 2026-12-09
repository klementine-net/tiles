/*
 * A report of a problem, as a person posts it (docs/frame.md, Reporting a problem). The app sends
 * nothing: it puts the report together, shows it whole, and the person copies it into the form on
 * GitHub. Plain code: the server, the page and a node test use it. The report is in English
 * whatever language the app speaks, because it is read by whoever answers the issue.
 */

/**
 * The form a problem is reported in. It is written here and nowhere else in the app's pages
 * (the desktop app's start page carries a copy: tests/report.test.ts holds the two together).
 */
export const REPORT_PAGE = 'https://github.com/klementine-net/tiles/issues/new?template=bug.yml';

/**
 * What the server answers, one of two:
 *
 *   off      this copy is not one the desktop app started (a host, a checkout): it says nothing
 *            about its system and hands out no line of its log
 *   desktop  the desktop app started it: the system it runs on and the last lines of its log
 */
export type ReportAnswer = { state: 'off' } | { state: 'desktop'; system: string; lines: string[] };

/** A failure nobody expected, as `logFailure` writes it (src/lib/error-id.ts). */
export type Failure = { ref: string; where: string; path: string; error: string; stack?: string };

/** How many log entries a report carries at most, counted from the newest. */
const ENTRIES = 40;
/** How long one line of a report may be. */
const LINE = 400;
/** How many lines of a failure's stack are kept. */
const STACK = 8;

/** The lines the server writes about its start (server/start.ts). */
const START = '[start] ';
/** What may name something that opens a door: such an entry is left out whole. */
const GUARDED = /secret|token|passw|bearer|authori[sz]ation|api[-_ ]?key|cookie/i;

/**
 * A person's folder in a path, whichever system wrote it: the folder's name is the account's
 * name, which a public issue has no use for. The name runs to the path's next step (it may hold
 * a space), so a path that ends at the folder takes the rest of its line with it: too much is
 * left out then, never too little.
 */
const HOMES = [/(\/(?:Users|home)\/)[^/"'\n]+/g, /([A-Za-z]:[\\/]+Users[\\/]+)[^\\/"'\n]+/gi];

/** Text without the account's name in its paths. `home` is the person's folder, if known. */
export function withoutHome(text: string, home: string | null): string {
	let out = text;
	if (home && home.length > 1) {
		// The same folder as a file address writes it (forward slashes) too.
		for (const place of new Set([home, home.replaceAll('\\', '/')])) {
			out = out.replaceAll(place, '~');
		}
	}
	for (const pattern of HOMES) out = out.replace(pattern, '$1~');
	return out;
}

const cut = (line: string) => (line.length > LINE ? `${line.slice(0, LINE - 1)}…` : line);

/** A log line that `logFailure` wrote; null for every other line. */
export function failureOf(line: string): Failure | null {
	if (!line.startsWith('{')) return null;
	let data: unknown;
	try {
		data = JSON.parse(line);
	} catch {
		return null;
	}
	const d = data as Record<string, unknown> | null;
	if (!d || typeof d.ref !== 'string' || !/^[0-9a-f]{8}$/.test(d.ref)) return null;
	const text = (value: unknown) => (typeof value === 'string' ? value : '');
	return {
		ref: d.ref,
		where: text(d.where),
		path: text(d.path),
		error: text(d.error),
		stack: typeof d.stack === 'string' ? d.stack : undefined
	};
}

/** A failure as a report shows it: one line that says it, then its stack, indented. */
function failureLines(failure: Failure): string[] {
	// The message's first line: the stack repeats it, and a second line may quote what failed.
	const said = failure.error.split('\n')[0];
	const head = `failure ${failure.ref} (${failure.where || 'unknown'}) at ${failure.path || '?'}: ${said}`;
	const stack = (failure.stack ?? '')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith('at '))
		.slice(0, STACK)
		.map((line) => `    ${line}`);
	return [head, ...stack];
}

/**
 * The lines of a log that a report may carry: what the server said about its start and the
 * failures nobody expected, the newest last. Everything else a log holds is left out (it is an
 * allowlist), and so is any entry that could name a secret. Paths lose the account's name, and
 * lines and their number are capped.
 */
export function logLines(log: string, home: string | null): string[] {
	const entries: string[][] = [];
	for (const raw of log.split(/\r?\n/)) {
		const line = raw.trimEnd();
		const failure = failureOf(line);
		const entry = failure ? failureLines(failure) : line.startsWith(START) ? [line] : null;
		if (!entry || entry.some((part) => GUARDED.test(part))) continue;
		entries.push(entry.map((part) => cut(withoutHome(part, home))));
	}
	return entries.slice(-ENTRIES).flat();
}

/** What a page takes for the server's answer: one of the two, or null. */
export function reportAnswer(data: unknown): ReportAnswer | null {
	const d = data as Record<string, unknown> | null;
	if (!d || typeof d !== 'object') return null;
	if (d.state === 'off') return { state: 'off' };
	if (d.state !== 'desktop' || typeof d.system !== 'string' || !Array.isArray(d.lines)) return null;
	const lines = d.lines.filter((line): line is string => typeof line === 'string');
	return {
		state: 'desktop',
		system: cut(d.system),
		lines: lines.slice(-ENTRIES * (STACK + 1)).map(cut)
	};
}

/** What a report is put together from. */
export type ReportParts = {
	version: string;
	commit: string;
	/** What the server answered; null when it did not answer. */
	server: ReportAnswer | null;
	/** What the window says it is (the browser's own name for itself). */
	window: string;
	/** The kind of screen it was made on: a route's pattern, never an address with an id. */
	screen: string | null;
	/** The reference the error page shows, when the report is made there. */
	reference?: string;
	/** Failures this page logged itself, as `logFailure` wrote them (they are in no server's log). */
	failures: readonly string[];
};

/** The report, whole: every line of it is shown to the person before anything is copied. */
export function reportText(parts: ReportParts): string {
	const { server } = parts;
	const runs =
		server === null
			? 'its server did not answer'
			: server.state === 'desktop'
				? 'the desktop app'
				: 'not the desktop app (a checkout or a host)';
	const out = [`Tiles ${parts.version} (${parts.commit}), ${runs}`];
	if (server?.state === 'desktop' && server.system) out.push(`System: ${server.system}`);
	out.push(`Window: ${cut(parts.window)}`);
	if (parts.screen) out.push(`Screen: ${parts.screen}`);
	if (parts.reference) out.push(`Reference: ${parts.reference}`);

	const page = logLines(parts.failures.join('\n'), null);
	if (page.length) out.push('', 'Failures in this window:', ...page);

	if (server?.state === 'desktop') {
		out.push('', "The app's last lines:", ...(server.lines.length ? server.lines : ['(none)']));
	} else {
		// MECE with the branch above: no server, or one that hands out no line of its log.
		out.push('', 'No log lines: only the desktop app hands them to its own window.');
	}
	return out.join('\n');
}
