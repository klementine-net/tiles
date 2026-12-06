import { env as bound } from 'cloudflare:workers';
import type { Env } from './store.js';

/** What Cloudflare binds to the service (wrangler.jsonc): its stores, its limit, its settings. */
export const env = bound as unknown as Env;
