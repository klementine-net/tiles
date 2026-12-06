import type { RequestHandler } from './$types';
import { env } from '../../../server/env.js';
import { answer, ShareError } from '../../../server/errors.js';
import { report } from '../../../server/report.js';
import { find, slowDown } from '../../../server/store.js';

/**
 * `POST /<token>/report` with `{ reason, note, contact }` as JSON, and as nothing else: another
 * site's form cannot say that type.
 */
export const POST: RequestHandler = ({ request, params, url }) =>
	answer(async () => {
		if (!request.headers.get('content-type')?.startsWith('application/json')) {
			throw new ShareError(415, 'report_invalid', 'Send the report as application/json.');
		}
		await slowDown(env, request);
		const tile = await find(env, params.token);
		await report(env, tile, await request.json().catch(() => null), `${url.origin}/${tile.token}`);
		return new Response(null, { status: 204 });
	});
