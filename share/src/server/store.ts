import type { D1Database, Fetcher, R2Bucket, RateLimit } from '@cloudflare/workers-types';
import type { Kind } from '../../../src/lib/kinds/records.ts';
import { SHARE_DAYS } from '../../../src/lib/share/service.ts';
import type { Copy } from './copy.ts';
import { ShareError } from './errors.ts';
import { isToken, newToken, sha256 } from './token.ts';

/*
 * The shared copies: each one's file in R2 under the link's secret, and a row in D1. A copy is
 * there as long as its row says so: every read asks for a row that has not run out, so a copy is
 * gone on time even where the clean-up has not been yet.
 */

export interface Env {
	ASSETS: Fetcher;
	COPIES: R2Bucket;
	DB: D1Database;
	LIMIT?: RateLimit;
	PER_ADDRESS?: RateLimit;
	EMAIL?: { send(mail: Record<string, unknown>): Promise<unknown> };
	STORAGE_GB?: string;
	USES_A_DAY?: string;
	REPORTS_TO?: string;
	REPORTS_FROM?: string;
}

export type SharedTile = {
	token: string;
	kind: Kind;
	title: string;
	size: number;
	madeAt: number;
	expiresAt: number;
};

type Row = {
	token: string;
	kind: string;
	title: string;
	size: number;
	made_at: number;
	expires_at: number;
};

export const DAY = 24 * 60 * 60 * 1000;

const tileOf = (row: Row): SharedTile => ({
	token: row.token,
	kind: row.kind as Kind,
	title: row.title,
	size: row.size,
	madeAt: row.made_at,
	expiresAt: row.expires_at
});

/** Counts one address; nothing about it is kept. */
export async function slowDown(env: Env, request: Request): Promise<void> {
	if (!env.LIMIT) return;
	const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
	if (!(await env.LIMIT.limit({ key })).success) {
		throw new ShareError(429, 'rate_limited', 'Too many at once. Wait a minute, then try again.');
	}
}

/**
 * Pages run script a stranger wrote, so they have a switch of their own (scripts/shared.mjs): off,
 * none is taken and the ones there open for nobody.
 */
const pagesOff = async (env: Env): Promise<boolean> =>
	(
		await env.DB.prepare("SELECT value FROM settings WHERE key = 'pages'").first<{
			value: string;
		}>()
	)?.value === 'off';

/** Refuses when sharing is paused, or when `more` bytes would be more than is kept here. */
async function roomFor(env: Env, kind: Kind, more: number): Promise<void> {
	const paused = await env.DB.prepare("SELECT value FROM settings WHERE key = 'sharing'").first<{
		value: string;
	}>();
	if (paused?.value === 'off' || (kind === 'page' && (await pagesOff(env)))) {
		throw new ShareError(503, 'sharing_paused', 'No new links for now. The ones there still open.');
	}
	// Also what ran out today: its file is there until the clean-up.
	const row = await env.DB.prepare('SELECT SUM(size) AS bytes FROM tiles').first<{
		bytes: number | null;
	}>();
	if (!((row?.bytes ?? 0) + more <= Number(env.STORAGE_GB) * 1e9)) {
		throw new ShareError(507, 'storage_full', 'There is no room right now. Try again tomorrow.');
	}
}

/** Keeps a copy. Answers its row and the key that updates and deletes it, which is told only now. */
export async function keep(
	env: Env,
	copy: Copy,
	now = Date.now()
): Promise<{ tile: SharedTile; key: string }> {
	await roomFor(env, copy.kind, copy.size);
	const token = newToken();
	const key = newToken(40);
	const expiresAt = now + SHARE_DAYS * DAY;
	await env.COPIES.put(token, copy.file);
	try {
		await env.DB.prepare(
			'INSERT INTO tiles (token, kind, title, size, made_at, expires_at, key_hash) VALUES (?, ?, ?, ?, ?, ?, ?)'
		)
			.bind(token, copy.kind, copy.title, copy.size, now, expiresAt, await sha256(key))
			.run();
	} catch (e) {
		// Without a row nobody could ever open it: the file does not stay behind.
		await env.COPIES.delete(token).catch(() => undefined);
		throw e;
	}
	const { kind, title, size } = copy;
	return { tile: { token, kind, title, size, madeAt: now, expiresAt }, key };
}

const gone = () =>
	new ShareError(404, 'tile_not_found', 'There is nothing behind this link (any more).');

/** The copy behind a link, while it is there. */
export async function find(env: Env, token: string, now = Date.now()): Promise<SharedTile> {
	if (!isToken(token)) throw gone();
	const row = await env.DB.prepare(
		'SELECT token, kind, title, size, made_at, expires_at FROM tiles WHERE token = ? AND expires_at > ?'
	)
		.bind(token, now)
		.first<Row>();
	if (!row || (row.kind === 'page' && (await pagesOff(env)))) throw gone();
	return tileOf(row);
}

async function owned(env: Env, token: string, key: string): Promise<void> {
	if (!isToken(token)) throw gone();
	const row = await env.DB.prepare('SELECT key_hash FROM tiles WHERE token = ?')
		.bind(token)
		.first<{ key_hash: string }>();
	if (!row) throw gone();
	if (row.key_hash !== (await sha256(key))) {
		throw new ShareError(403, 'key_invalid', 'This key does not belong to this link.');
	}
}

/** Puts a new copy behind the same link, for whoever holds its key; its days count anew. */
export async function change(
	env: Env,
	token: string,
	key: string,
	copy: Copy,
	now = Date.now()
): Promise<SharedTile> {
	await owned(env, token, key);
	const before = await find(env, token, now);
	await roomFor(env, copy.kind, copy.size - before.size);
	await env.COPIES.put(token, copy.file);
	const expiresAt = now + SHARE_DAYS * DAY;
	await env.DB.prepare(
		'UPDATE tiles SET kind = ?, title = ?, size = ?, made_at = ?, expires_at = ? WHERE token = ?'
	)
		.bind(copy.kind, copy.title, copy.size, now, expiresAt, token)
		.run();
	const { kind, title, size } = copy;
	return { token, kind, title, size, madeAt: now, expiresAt };
}

/** The copy's file, as its kind wrote it. */
export async function fileOf(env: Env, tile: SharedTile): Promise<ReadableStream> {
	const object = await env.COPIES.get(tile.token);
	if (!object) throw gone();
	return object.body as unknown as ReadableStream;
}

/** Deletes a copy for whoever holds its key. Deleted already counts as done. */
export async function remove(env: Env, token: string, key: string): Promise<void> {
	try {
		await owned(env, token, key);
	} catch (e) {
		if (e instanceof ShareError && e.code === 'tile_not_found') return;
		throw e;
	}
	// The row first: without it the copy is gone for everyone, whatever happens to the file.
	await env.DB.prepare('DELETE FROM tiles WHERE token = ?').bind(token).run();
	await env.COPIES.delete(token);
}

/** The daily clean-up: whatever has run out, file and row, and reports about copies long gone. */
export async function sweep(env: Env, now = Date.now()): Promise<number> {
	let count = 0;
	for (;;) {
		const { results } = await env.DB.prepare(
			'SELECT token FROM tiles WHERE expires_at <= ? LIMIT 100'
		)
			.bind(now)
			.all<{ token: string }>();
		if (results.length === 0) break;
		const tokens = results.map((row) => row.token);
		// The files first here: the row is what finds them again if this stops halfway.
		await env.COPIES.delete(tokens);
		await env.DB.prepare(`DELETE FROM tiles WHERE token IN (${tokens.map(() => '?').join(', ')})`)
			.bind(...tokens)
			.run();
		count += tokens.length;
	}
	await env.DB.prepare('DELETE FROM reports WHERE created_at <= ?')
		.bind(now - 180 * DAY)
		.run();
	return count;
}
