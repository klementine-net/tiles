import { json, type RequestHandler } from '@sveltejs/kit';
import { answerFor } from '#lib/server/update.js';

/**
 * Whether a newer version of Tiles is out (`UpdateAnswer`, src/lib/update.ts). Only a copy the
 * desktop app started asks GitHub, at most once a day; every other answers `off` and asks
 * nobody. A page asks this only while the person lets it (Settings › General).
 */
export const GET: RequestHandler = async () =>
	json(await answerFor(__APP_VERSION__), { headers: { 'cache-control': 'no-store' } });
