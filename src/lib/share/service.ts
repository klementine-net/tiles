import { ArtifactError } from '../live/error.ts';
import type { Kind } from '../kinds/records.ts';

/*
 * The sharing service (share/) as Tiles asks it: make a copy, put a newer one behind the same
 * link, take it away. The data layer does the asking (convex/sharing.ts), so a link's key stays
 * there. The service's own codes are turned into this app's here, in one place.
 */

/** How many days a copy stays, counted from when it was made or last updated. */
export const SHARE_DAYS = 30;

const TIMEOUT_MS = 30_000;

/** What is sent: the tile's kind, its title, and its copy as that kind writes it (kinds/shared.ts). */
export type CopyToSend = { kind: Kind; title: string; file: string };

/** A link that was made: its address, the key that changes it, and until when it is there. */
export type MadeLink = {
	url: string;
	token: string;
	key: string;
	madeAt: number;
	expiresAt: number;
};

/** A link this Tiles made earlier, as it was kept. */
export type KnownLink = { token: string; key: string };

type Answer = {
	url?: unknown;
	token?: unknown;
	key?: unknown;
	madeAt?: unknown;
	expiresAt?: unknown;
};

const unreachable = (detail: string) => new ArtifactError('share_unreachable', detail);

async function ask(
	base: string,
	path: string,
	init: { method: string; key?: string; copy?: CopyToSend }
): Promise<Response> {
	try {
		return await fetch(new URL(path, base), {
			method: init.method,
			headers: {
				// Also where nothing is sent: without a type a request counts as a form of another site.
				'Content-Type': 'application/json',
				...(init.key ? { Authorization: `Bearer ${init.key}` } : {})
			},
			body: init.copy ? JSON.stringify(init.copy) : undefined,
			redirect: 'error',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (e) {
		throw unreachable(e instanceof Error ? e.message : 'No answer.');
	}
}

/** Why the service refused, in this app's codes. Anything not listed is the service's own trouble. */
async function refusal(response: Response): Promise<ArtifactError> {
	const said = (await response.json().catch(() => null)) as { code?: string } | null;
	const detail = `The sharing service answered ${response.status} (${said?.code ?? 'no code'}).`;
	switch (said?.code) {
		case 'rate_limited':
		case 'sharing_paused':
		case 'storage_full':
		case 'day_used_up':
			return new ArtifactError('share_busy', detail);
		case 'tile_too_large':
			return new ArtifactError('share_too_large', detail);
		case 'tile_invalid':
		case 'kind_unknown':
			return new ArtifactError('share_refused', detail);
		case 'tile_not_found':
		case 'key_invalid':
			return new ArtifactError('share_gone', detail);
		default:
			return unreachable(detail);
	}
}

/** An address the service names: its own, or it is not taken. */
function linkOf(base: string, url: unknown): string | null {
	try {
		const link = new URL(String(url));
		return link.origin === new URL(base).origin ? link.href : null;
	} catch {
		return null;
	}
}

/**
 * Makes a copy, or with `known` puts this one behind that link (its days count anew). Throws
 * `share_gone` when that link is not there any more, and `share_unreachable`, `share_busy`,
 * `share_too_large` or `share_refused`.
 */
export async function sendCopy(
	base: string,
	copy: CopyToSend,
	known?: KnownLink
): Promise<MadeLink> {
	const response = known
		? await ask(base, `/api/tiles/${known.token}`, { method: 'PUT', key: known.key, copy })
		: await ask(base, '/api/tiles', { method: 'POST', copy });
	if (!response.ok) throw await refusal(response);
	const made = (await response.json().catch(() => null)) as Answer | null;
	const url = linkOf(base, made?.url);
	const key = known?.key ?? made?.key;
	if (
		!url ||
		typeof made?.token !== 'string' ||
		typeof key !== 'string' ||
		typeof made.madeAt !== 'number' ||
		typeof made.expiresAt !== 'number'
	) {
		throw unreachable('The answer is not the sharing service’s.');
	}
	return { url, token: made.token, key, madeAt: made.madeAt, expiresAt: made.expiresAt };
}

/** Takes a copy away for everyone. One that is gone already counts as done. */
export async function endCopy(base: string, known: KnownLink): Promise<void> {
	const response = await ask(base, `/api/tiles/${known.token}`, {
		method: 'DELETE',
		key: known.key
	});
	if (response.ok) return;
	const why = await refusal(response);
	if (why.code !== 'share_gone') throw why;
}
