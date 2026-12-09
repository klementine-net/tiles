import { json, type RequestHandler } from '@sveltejs/kit';
import type { ErrorCode } from '#lib/errors.js';
import { answerFor, sendReport } from '#lib/server/report.js';

const refuse = (code: ErrorCode, detail: string, status: number) =>
	json({ code, detail }, { status, headers: { 'cache-control': 'no-store' } });

/**
 * This server's part of a report of a problem (`ReportAnswer`, src/lib/report.ts): its system
 * and the last lines of its log, from a copy the desktop app started; every other answers `off`.
 * A page asks only when the person asks for a report, and shows them every line of it.
 */
export const GET: RequestHandler = async () =>
	json(await answerFor(), { headers: { 'cache-control': 'no-store' } });

/**
 * Sends a report: `{ what, report?, email? }`, asked by the page when the person presses Send
 * (`sendReport`, src/lib/server/report.ts). Which app and which version it is about are said
 * here, never by the page. Answers `{ sent: true }`, or `{ code, detail }`: `unauthenticated`,
 * `body_invalid`, `report_what_empty`, `report_what_too_long`, `report_too_long`,
 * `email_invalid`, `report_busy` or `report_not_sent`.
 *
 * Only someone signed in sends, so a copy on a host forwards for its own people and nobody
 * else; and only JSON is read, so a form on another site's page cannot be one.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (locals.viewer.kind === 'signed-out')
		return refuse('unauthenticated', 'Sign in required.', 401);
	if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
		return refuse('body_invalid', 'The body must be JSON.', 400);
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return refuse('body_invalid', 'The body must be a JSON object.', 400);
	}
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		return refuse('body_invalid', 'The body must be a JSON object.', 400);
	}
	const answer = await sendReport(body, __APP_VERSION__);
	if (answer.sent) return json({ sent: true }, { headers: { 'cache-control': 'no-store' } });
	return refuse(answer.code, answer.detail, answer.status);
};
