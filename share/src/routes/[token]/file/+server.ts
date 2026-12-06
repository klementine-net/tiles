import type { RequestHandler } from './$types';
import { KIND_SHARED } from '#lib/kinds/shared.js';
import { fileName } from '#lib/live/download.js';
import { env } from '../../../server/env.js';
import { answer } from '../../../server/errors.js';
import { fileOf, find } from '../../../server/store.js';

/**
 * `GET /<token>/file`: the copy itself, for the page that shows it; with `?download`, to save.
 * A stranger wrote it, so it is sent as plain text that may do nothing.
 */
export const GET: RequestHandler = ({ params, url }) =>
	answer(async () => {
		const tile = await find(env, params.token);
		const name = `${fileName(tile.title, 'tile')}${KIND_SHARED[tile.kind]?.ending ?? '.txt'}`;
		return new Response(await fileOf(env, tile), {
			headers: {
				'Content-Type': 'text/plain; charset=utf-8',
				'Content-Security-Policy': "default-src 'none'; sandbox",
				'Cross-Origin-Resource-Policy': 'same-origin',
				...(url.searchParams.has('download')
					? {
							'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
						}
					: {})
			}
		});
	});
