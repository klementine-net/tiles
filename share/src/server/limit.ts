import type { RequestEvent } from '@sveltejs/kit';
import { ShareError } from './errors.ts';
import type { Env } from './store.ts';
import { isToken } from './token.ts';

/*
 * The daily limit: what keeps misuse from costing money. Cloudflare bills what R2 does beyond a
 * million writes and ten million reads a month, and has no cap of its own for it. So every use of
 * the copies is counted, by everyone together, and at `USES_A_DAY` (wrangler.jsonc) the service
 * rests until midnight, UTC. 30,000 a day stay under a million in any month, were each a write.
 *
 * To take it out: this file, its line in hooks.server.ts, USES_A_DAY and PER_ADDRESS, and the
 * table `days`.
 */

/** Whether a request can reach a copy's file at all. Deleting one costs nothing and always works. */
function uses({ route, request, params }: Asked): boolean {
	if (route.id === '/[token]/file') return isToken(params.token ?? '');
	return !!route.id?.startsWith('/api/') && ['POST', 'PUT'].includes(request.method);
}

type Asked = Pick<RequestEvent, 'route' | 'request' | 'params'>;

/** Counts a use of the copies, or refuses it. */
export async function countUse(env: Env, asked: Asked, now = Date.now()): Promise<void> {
	if (!uses(asked)) return;
	// First each address by itself: else one of them could use up everyone's day in a minute.
	const key = asked.request.headers.get('cf-connecting-ip') ?? 'unknown';
	if (env.PER_ADDRESS && !(await env.PER_ADDRESS.limit({ key })).success) {
		throw new ShareError(429, 'rate_limited', 'Too many at once. Wait a minute, then try again.');
	}
	// One statement, so no two requests can take the last place.
	const counted = await env.DB.prepare(
		`INSERT INTO days (day, uses) VALUES (?, 1)
		ON CONFLICT (day) DO UPDATE SET uses = uses + 1 WHERE uses < ? RETURNING uses`
	)
		.bind(new Date(now).toISOString().slice(0, 10), Number(env.USES_A_DAY))
		.first();
	if (!counted) {
		throw new ShareError(503, 'day_used_up', 'Enough for today. Tomorrow it works again.');
	}
}
