import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

/** Pages for members only: signed out, sign in first and come back to the same page. */
export const load: LayoutServerLoad = ({ locals, url }) => {
	if (locals.viewer.kind === 'signed-out') {
		redirect(303, `/auth/login?returnTo=${encodeURIComponent(url.pathname + url.search)}`);
	}
};
