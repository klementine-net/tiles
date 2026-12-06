import type { RequestHandler } from './$types';
import { copyOf } from '../../../../server/copy.js';
import { env } from '../../../../server/env.js';
import { answer } from '../../../../server/errors.js';
import { change, remove, slowDown } from '../../../../server/store.js';

const keyOf = (request: Request) =>
	/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';

/** `PUT /api/tiles/<token>` with the link's key and a new copy: the same link shows that one. */
export const PUT: RequestHandler = ({ request, params, url }) =>
	answer(async () => {
		await slowDown(env, request);
		const tile = await change(env, params.token, keyOf(request), await copyOf(request));
		return Response.json({ url: `${url.origin}/${tile.token}`, ...tile });
	});

/** `DELETE /api/tiles/<token>` with the link's key: the copy is gone for everyone. */
export const DELETE: RequestHandler = ({ request, params }) =>
	answer(async () => {
		await remove(env, params.token, keyOf(request));
		return new Response(null, { status: 204 });
	});
