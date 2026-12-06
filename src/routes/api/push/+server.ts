import { json, type RequestHandler } from '@sveltejs/kit';
import { bearer, describeError, push } from '#lib/server/agent.js';
import { keepInline } from '#lib/server/pictures.js';

/**
 * Plain HTTP twin of the `document_write` MCP tool, for scripts and CI:
 *   curl -H "Authorization: Bearer <token>" -d '{"title":…,"markdown":…}' https://<host>/api/push
 */
export const POST: RequestHandler = async (event) => {
	const token = bearer(event.request);
	if (!token) {
		return json(
			{ code: 'token_missing', detail: 'Send Authorization: Bearer <token>.' },
			{ status: 401 }
		);
	}
	let args: Record<string, unknown>;
	try {
		args = (await event.request.json()) as Record<string, unknown>;
	} catch {
		return json({ code: 'body_invalid', detail: 'The body must be JSON.' }, { status: 400 });
	}
	try {
		// Pictures written into the Markdown (as `data:` addresses) are kept as pictures.
		return json(await push(await keepInline(args, token), token, event.url.origin));
	} catch (e) {
		const { code, detail, status } = describeError(e);
		return json({ code, detail }, { status });
	}
};
