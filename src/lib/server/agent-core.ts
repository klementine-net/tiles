import { ConvexHttpClient } from 'convex/browser';
import { ConvexError } from 'convex/values';
import { serverConvexUrl } from './convex-url.js';
import type { ErrorCode } from '#lib/errors.js';
import { ArtifactError } from '#lib/live/error.js';

/*
 * What every agent tool shares: the error an agent gets back, the Convex client, and the small
 * argument checks. Each kind brings its own tools (src/lib/kinds/<kind>/tools.server.ts); the
 * frame's own are in agent.ts.
 */

/** A request an agent got wrong (or a token that does not fit), with the HTTP status for it. */
export class AgentError extends Error {
	constructor(
		public code: ErrorCode,
		message: string,
		public status = 400
	) {
		super(message);
	}
}

/** One tool as the MCP endpoint lists it. */
export type Tool = { name: string; description: string; inputSchema: Record<string, unknown> };

/** What `comments_read` says a comment is on, as far as a kind may change it. */
export type CommentRead = { on: { kind: string; detail?: string } };

/**
 * What an agent can do with one kind of artifact: the tools it lists, and the call that runs
 * one of them (undefined for a name that is not this kind's).
 */
export type KindTools = {
	tools: Tool[];
	/**
	 * The kind shows pictures: those an agent writes into what it sends (as `data:` addresses) are
	 * kept first, and the call gets their references.
	 */
	pictures?: true;
	/**
	 * The kind's comments as an agent reads them (`comments_read`), where the kind has something
	 * to say that the comment itself does not hold: a sheet's cells move when rows are put in,
	 * so the sheet says where each comment's cells stand now. `kind` is the artifact's.
	 */
	comments?: {
		kind: string;
		standing: <T extends CommentRead>(
			comments: T[],
			token: string,
			artifactId: string
		) => Promise<T[]>;
	};
	call: (
		name: string,
		args: Record<string, unknown>,
		token: string,
		origin: string
	) => Promise<unknown> | undefined;
};

const statusOf = (code: string) =>
	code === 'token_invalid'
		? 401
		: code.endsWith('_not_found')
			? 404
			: code === 'changed_while_writing' ||
				  code === 'changed_since_read' ||
				  code === 'version_conflict'
				? 409
				: 400;

/** Any error as `{ code, detail, status }`: the code is stable, the detail is prose. */
export function describeError(e: unknown): { code: string; detail: string; status: number } {
	if (e instanceof AgentError) return { code: e.code, detail: e.message, status: e.status };
	if (e instanceof ArtifactError) {
		return { code: e.code, detail: e.message, status: statusOf(e.code) };
	}
	if (e instanceof ConvexError) {
		const d = e.data as { code?: string; detail?: string } | string;
		const code = typeof d === 'object' && d?.code ? d.code : 'internal';
		const detail = typeof d === 'object' && d?.detail ? d.detail : String(d);
		return { code, detail, status: statusOf(code) };
	}
	console.error('[agent]', e);
	return { code: 'internal', detail: 'Something went wrong on our side.', status: 500 };
}

export const convex = () => new ConvexHttpClient(serverConvexUrl());

/** A required text argument. */
export function str(v: unknown, name: string): string {
	if (typeof v !== 'string' || !v.trim()) {
		throw new AgentError('argument_invalid', `\`${name}\` must be a non-empty string.`);
	}
	return v;
}

/** The token of a request, from `Authorization: Bearer <token>`. */
export function bearer(req: Request): string | null {
	const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
	return m ? m[1].trim() : null;
}
