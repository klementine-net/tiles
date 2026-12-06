import type { RequestHandler } from './$types';
import { copyOf } from '../../../server/copy.js';
import { env } from '../../../server/env.js';
import { answer } from '../../../server/errors.js';
import { keep, slowDown } from '../../../server/store.js';

/**
 * `POST /api/tiles` with `{ kind, title, file }` as JSON: keeps the copy. Answers 201 with the
 * link and the key that changes it, which is told only now.
 */
export const POST: RequestHandler = ({ request, url }) =>
	answer(async () => {
		await slowDown(env, request);
		const { tile, key } = await keep(env, await copyOf(request));
		return Response.json({ url: `${url.origin}/${tile.token}`, ...tile, key }, { status: 201 });
	});
