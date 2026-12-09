/*
 * What this server adds to a report of a problem (src/lib/report.ts): the system it runs on and
 * the last lines of its log. Only a server the desktop app started has a source for them: that
 * copy runs on the person's own machine, for the person alone. A host and a checkout have none
 * and answer `off`, so a failure's message never reaches a browser there. The process that
 * started the app puts the source here (server/report.ts, Node's own business); it is kept on
 * `globalThis` because the built app and the program around it are two bundles.
 */
import { logLines, type ReportAnswer } from '../report.ts';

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
