/** What the adapter writes when the app is built (`pnpm build`). */
declare module '*/_worker.js' {
	import type { ExportedHandler } from '@cloudflare/workers-types';
	import type { Env } from '#lib/server/store.js';
	const app: Required<Pick<ExportedHandler<Env>, 'fetch'>>;
	export default app;
}
