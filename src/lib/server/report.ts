/*
 * What this server adds to a report of a problem (src/lib/report.ts): the system it runs on and
 * the last lines of its log. Only a server the desktop app started has a source for them: that
 * copy runs on the person's own machine, for the person alone. A host and a checkout have none
 * and answer `off`, so a failure's message never reaches a browser there. The process that
 * started the app puts the source here (server/report.ts, Node's own business); it is kept on
 * `globalThis` because the built app and the program around it are two bundles.
 */
import type { ErrorCode } from '../errors.ts';
import { logLines, REPORT_ADDRESS, REPORT_MAX, WHAT_MAX, type ReportAnswer } from '../report.ts';

/** The system this server runs on, the end of its log as it stands, and the person's folder. */
export type ReportSource = () => Promise<{ system: string; log: string; home: string | null }>;

const KEY = Symbol.for('tiles.report-source');
const place = globalThis as { [KEY]?: ReportSource };

export const reportSource = (): ReportSource | undefined => place[KEY];

export function setReportSource(source: ReportSource | undefined): void {
	place[KEY] = source;
}

/** The server's part of a report. Never rejects: a log that cannot be read is no lines. */
export async function answerFor(
	source: ReportSource | undefined = reportSource()
): Promise<ReportAnswer> {
	if (!source) return { state: 'off' };
	try {
		const { system, log, home } = await source();
		return { state: 'desktop', system, lines: logLines(log, home) };
	} catch {
		return { state: 'desktop', system: '', lines: [] };
	}
}

/*
 * Sending a report. The page asks this server (POST /api/report) and this server asks
 * klementine.net: a page of the app never talks to another host, and what an agent wrote into a
 * page tile cannot ask this server to change anything (server/gate.ts). It happens only when
 * the person presses Send, and what goes is what they were shown and what they wrote.
 *
 * The other side is `POST /api/support` of the site (its worker/support.ts). A copy of this app
 * that somebody installed keeps sending what is written here, so that side only ever accepts
 * more. tests/report.test.ts holds the body, letter for letter; the site's tests hold the same.
 */

/** How long the site may take to answer. */
const WAIT = 15_000;
/** As the site reads an address: something@something.tld, no spaces. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What a send came to: sent, or refused with the code, the words and the status of our answer. */
export type SendAnswer =
	{ sent: true } | { sent: false; code: ErrorCode; detail: string; status: number };

const refused = (code: ErrorCode, detail: string, status: number): SendAnswer => ({
	sent: false,
	code,
	detail,
	status
});
const notSent = () =>
	refused(
		'report_not_sent',
		'The report could not be sent. Send it at klementine.net/support.',
		502
	);

/**
 * The site's codes this app has words of its own for. Every other answer that is not „sent“ (a
 * code added there later, a page that is not there, an answer that is not JSON, none in time) is
 * one case here: not sent. That is what lets the site grow without this app being changed.
 */
const SAID: Readonly<Record<string, () => SendAnswer>> = {
	support_what_empty: () => refused('report_what_empty', 'Say what happened first.', 400),
	support_what_too_long: () =>
		refused('report_what_too_long', `Keep what happened under ${WHAT_MAX} characters.`, 400),
	support_report_too_long: () => refused('report_too_long', 'The report is too long.', 413),
	email_invalid: () => refused('email_invalid', 'Enter an email address, or none.', 400),
	support_rate_limited: () =>
		refused('report_busy', 'Too many reports at once. Wait a minute, then try again.', 429)
};

/**
 * Sends a report: `{ what, report?, email? }` from the page, as this copy's `version`. Checks
 * here what the site checks too, so a report it would refuse never leaves. Never rejects.
 */
export async function sendReport(
	input: unknown,
	version: string,
	fetcher: typeof fetch = fetch
): Promise<SendAnswer> {
	const from = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
	const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
	const what = text(from.what);
	if (!what) return SAID.support_what_empty();
	if (what.length > WHAT_MAX) return SAID.support_what_too_long();
	const report = text(from.report);
	if (report.length > REPORT_MAX) return SAID.support_report_too_long();
	const email = text(from.email);
	if (email && (email.length > 254 || !EMAIL.test(email))) return SAID.email_invalid();

	try {
		const response = await fetcher(REPORT_ADDRESS, {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'user-agent': 'Tiles' },
			// Four fields, and a fifth only with an address to answer: nothing else is ever added.
			body: JSON.stringify({
				product: 'tiles',
				version,
				what,
				report,
				...(email ? { email } : {})
			}),
			signal: AbortSignal.timeout(WAIT)
		});
		const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
		if (response.ok) return body?.sent === true ? { sent: true } : notSent();
		const said = typeof body?.code === 'string' ? SAID[body.code] : undefined;
		return said ? said() : notSent();
	} catch {
		// No network, or no answer in time.
		return notSent();
	}
}
