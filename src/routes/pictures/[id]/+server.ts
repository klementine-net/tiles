import type { RequestHandler } from './$types';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '#convex/_generated/api.js';
import { describeError } from '#lib/server/agent-core.js';
import { serverConvexUrl } from '#lib/server/convex-url.js';
import { idToken } from '#lib/server/session.js';

/**
 * `GET /pictures/<id>`: a picture's file, for a member of its workspace. A picture never changes
 * under its id, so this browser keeps it. An SVG is a document when someone opens it by itself:
 * its policy lets it load and run nothing then.
 */
export const GET: RequestHandler = async ({ params, cookies }) => {
	const convex = new ConvexHttpClient(serverConvexUrl());
	const token = await idToken(cookies);
	if (token) convex.setAuth(token);
	try {
		const { url, type } = await convex.query(api.pictures.open, { id: params.id });
		const file = await fetch(url);
		if (!file.ok || !file.body) throw new Error(`The file storage answered ${file.status}.`);
		return new Response(file.body, {
			headers: {
				'Content-Type': type,
				'Cache-Control': 'private, max-age=31536000, immutable',
				'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
				'X-Content-Type-Options': 'nosniff',
				'Cross-Origin-Resource-Policy': 'same-origin'
			}
		});
	} catch (e) {
		const { code, detail, status } = describeError(e);
		return Response.json({ code, detail }, { status, headers: { 'Cache-Control': 'no-store' } });
	}
};
