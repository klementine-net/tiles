import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { env } from '../../server/env.js';
import { ShareError } from '../../server/errors.js';
import { find } from '../../server/store.js';

/** What the link stands for. The copy itself follows (tile-stage.svelte). */
export const load: PageServerLoad = async ({ params, url }) => {
	try {
		return { tile: await find(env, params.token), origin: url.origin };
	} catch (e) {
		if (e instanceof ShareError) error(e.status, { message: e.message, code: e.code });
		throw e;
	}
};
