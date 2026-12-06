import type { ExportedHandler } from '@cloudflare/workers-types';
import app from '../.svelte-kit/cloudflare/_worker.js';
import { sweep, type Env } from '../src/server/store.ts';

/** The app as the adapter builds it, and the daily clean-up beside it. */
export default {
	fetch: app.fetch,
	async scheduled(_event, env, ctx) {
		ctx.waitUntil(
			sweep(env).then((count) => console.log(`[share] clean-up: ${count} copies had run out`))
		);
	}
} satisfies ExportedHandler<Env>;
