import { json, type RequestEvent, type RequestHandler } from '@sveltejs/kit';
import { ConvexHttpClient } from 'convex/browser';
import { ConvexError } from 'convex/values';
import { serverConvexUrl } from '#lib/server/convex-url.js';
import { api } from '#convex/_generated/api.js';
import type { ErrorCode } from '#lib/errors.js';
import { adminConfig } from '#lib/server/kinde.js';
import {
	createInvite,
	KindeAdminError,
	listInvites,
	revokeInvite,
	type AdminConfig
} from '#lib/server/kinde-admin.js';
import { idToken } from '#lib/server/session.js';

/*
 * Invitations into a workspace: list the open ones (GET ?workspaceId=), invite by email (POST
 * { workspaceId, email }), withdraw one (DELETE { workspaceId, code }).
 *
 * This route holds a key that may invite into ANY organisation, so it never takes the
 * organisation from the request or from the session cookie (whose claims are read unverified).
 * It asks Convex, as the caller and with the caller's token, which organisation the workspace
 * belongs to; Convex verifies the token and answers only for a member (members.organisation).
 */

const refuse = (code: ErrorCode, detail: string, status: number) =>
	json({ code, detail }, { status });

/** The organisation to act on and the key to act with, or the answer that says why not. */
async function context(
	event: RequestEvent,
	workspaceId: unknown
): Promise<{ config: AdminConfig; orgCode: string } | Response> {
	const config = adminConfig();
	if (!config) return refuse('invites_unavailable', 'Inviting is not set up on this server.', 501);
	const token = await idToken(event.cookies);
	if (!token) return refuse('unauthenticated', 'Sign in required.', 401);
	if (typeof workspaceId !== 'string' || !workspaceId) {
		return refuse('argument_invalid', '`workspaceId` must be a non-empty string.', 400);
	}
	const convex = new ConvexHttpClient(serverConvexUrl());
	convex.setAuth(token);
	let orgCode: string | null;
	try {
		({ orgCode } = await convex.query(api.members.organisation, { workspaceId }));
	} catch (e) {
		const code =
			e instanceof ConvexError ? (e.data as { code?: ErrorCode } | undefined)?.code : undefined;
		if (code === 'workspace_not_found') return refuse(code, 'No such workspace.', 404);
		if (code === 'unauthenticated' || code === 'user_unknown') {
			return refuse('unauthenticated', 'Sign in required.', 401);
		}
		console.error('[invites] could not read the workspace', e);
		return refuse('internal', 'Something went wrong on our side.', 500);
	}
	if (!orgCode) {
		return refuse(
			'workspace_not_shared',
			'This workspace has no organisation to invite into.',
			409
		);
	}
	return { config, orgCode };
}

/** What Kinde refused, as our answer: its words in `detail`, our code for the page. */
function kindeRefusal(e: unknown, notFound: ErrorCode = 'invite_failed'): Response {
	if (e instanceof KindeAdminError) {
		console.error('[invites] Kinde refused', e.status, e.kindeCode, e.message);
		if (e.status === 404) return refuse(notFound, e.message, 404);
		return refuse('invite_failed', e.message, 502);
	}
	console.error('[invites]', e);
	return refuse('invite_failed', 'The identity provider could not be reached.', 502);
}

/** A JSON body, so a form posted from another site can never be one (it cannot send JSON). */
async function body(event: RequestEvent): Promise<Record<string, unknown> | Response> {
	if (!event.request.headers.get('content-type')?.startsWith('application/json')) {
		return refuse('body_invalid', 'The body must be JSON.', 400);
	}
	try {
		const parsed = (await event.request.json()) as unknown;
		if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
	} catch {
		// falls through
	}
	return refuse('body_invalid', 'The body must be a JSON object.', 400);
}

// Deliberately loose: the identity provider is the judge of an address; this only catches a typo.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const GET: RequestHandler = async (event) => {
	const ctx = await context(event, event.url.searchParams.get('workspaceId'));
	if (ctx instanceof Response) return ctx;
	try {
		return json({ invites: await listInvites(event.fetch, ctx.config, ctx.orgCode) });
	} catch (e) {
		return kindeRefusal(e);
	}
};

export const POST: RequestHandler = async (event) => {
	const args = await body(event);
	if (args instanceof Response) return args;
	const email = typeof args.email === 'string' ? args.email.trim() : '';
	if (email.length > 254 || !EMAIL.test(email)) {
		return refuse('email_invalid', '`email` must be an email address.', 400);
	}
	const ctx = await context(event, args.workspaceId);
	if (ctx instanceof Response) return ctx;
	try {
		return json({ invite: await createInvite(event.fetch, ctx.config, ctx.orgCode, email) });
	} catch (e) {
		return kindeRefusal(e);
	}
};

export const DELETE: RequestHandler = async (event) => {
	const args = await body(event);
	if (args instanceof Response) return args;
	if (typeof args.code !== 'string' || !args.code) {
		return refuse('argument_invalid', '`code` must be a non-empty string.', 400);
	}
	const ctx = await context(event, args.workspaceId);
	if (ctx instanceof Response) return ctx;
	try {
		await revokeInvite(event.fetch, ctx.config, ctx.orgCode, args.code);
		return json({ ok: true });
	} catch (e) {
		return kindeRefusal(e, 'invite_not_found');
	}
};
