import { json, type RequestHandler } from '@sveltejs/kit';
import { answerFor } from '#lib/server/report.js';

/**
 * This server's part of a report of a problem (`ReportAnswer`, src/lib/report.ts): its system
 * and the last lines of its log, from a copy the desktop app started; every other answers `off`.
 * A page asks only when the person asks for a report, and shows them every line of it.
 */
export const GET: RequestHandler = async () =>
	json(await answerFor(), { headers: { 'cache-control': 'no-store' } });
