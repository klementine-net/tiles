import { json } from '@sveltejs/kit';
import { api } from '#convex/_generated/api.js';
import { LIMITS } from '#lib/errors.js';
import { AgentError, convex, describeError } from '#lib/server/agent-core.js';
import type { RequestHandler } from './$types';

/**
 * `PUT /api/pictures/<secret>` with a picture's file as the body, at an address `picture_add` gave
 * an agent, with any type that is not a form's (the bytes say what it is). Answers `{ picture }`, its reference. The address is the
 * permission: for one file, for ten minutes.
 */
export const PUT: RequestHandler = async ({ params, request }) => {
	try {
		const tooLarge = () =>
			new AgentError(
				'picture_too_large',
				`A picture has ${LIMITS.pictureBytes} bytes at most.`,
				413
			);
		if (Number(request.headers.get('content-length') ?? 0) > LIMITS.pictureBytes) throw tooLarge();
		const data = await request.arrayBuffer();
		if (data.byteLength > LIMITS.pictureBytes) throw tooLarge();
		const picture = await convex().action(api.pictures.addThroughDoor, {
			secret: params.secret,
			data
		});
		return json({ picture });
	} catch (e) {
		const { code, detail, status } = describeError(e);
		return json({ code, detail }, { status });
	}
};
