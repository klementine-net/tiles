/**
 * Every code this service answers with, next to the prose `detail`. The code is the contract:
 * every Tiles that shares branches on it (src/lib/share/service.ts), so never rename one.
 */
export type ShareErrorCode =
	// a copy that is sent
	| 'tile_invalid'
	| 'kind_unknown'
	| 'tile_too_large'
	| 'sharing_paused'
	| 'storage_full'
	| 'rate_limited'
	// a copy that is there
	| 'tile_not_found'
	| 'key_invalid'
	// a report
	| 'report_invalid'
	// either way: the daily limit (limit.ts)
	| 'day_used_up'
	// anything else
	| 'internal';

/** A refusal: thrown on the server, answered as `{ code, detail }`. */
export class ShareError extends Error {
	readonly status: number;
	readonly code: ShareErrorCode;
	constructor(status: number, code: ShareErrorCode, detail: string) {
		super(detail);
		this.status = status;
		this.code = code;
	}
}

/** An answer, or the refusal it ran into: `{ code, detail }`. */
export async function answer(work: () => Promise<Response>): Promise<Response> {
	try {
		return await work();
	} catch (e) {
		if (e instanceof ShareError) {
			return Response.json({ code: e.code, detail: e.message }, { status: e.status });
		}
		console.error('[share]', e);
		return Response.json(
			{ code: 'internal', detail: 'Something went wrong on our side. Try again.' },
			{ status: 500 }
		);
	}
}
