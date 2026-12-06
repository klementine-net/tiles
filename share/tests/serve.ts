/*
 * The built service in Node, for looking at it and for the browser tests: the very entry that runs
 * on Cloudflare, with SQLite for D1 and memory for R2 (fakes.ts) where the runtime's own module
 * gives them there. What it does not show is Cloudflare's runtime itself.
 *
 *   pnpm share:build && node share/tests/serve.ts [port]
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { registerHooks } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequest, setResponse } from '@sveltejs/kit/node';
import { fakeEnv } from './fakes.ts';

const port = Number(process.argv[2] ?? 5210);
const built = fileURLToPath(new URL('../.svelte-kit/', import.meta.url));
// Thirty a minute, as wrangler.jsonc has it, unless a test sends much more than a person.
const perMinute = Number(process.env.PER_MINUTE ?? 30);
let counted: number[] = [];
const { env } = fakeEnv({
	STORAGE_GB: '1',
	USES_A_DAY: process.env.USES_A_DAY ?? '30000',
	LIMIT: {
		limit: async () => {
			counted = counted.filter((at) => at > Date.now() - 60_000);
			counted.push(Date.now());
			return { success: counted.length <= perMinute };
		}
	}
});

// `cloudflare:workers` is there only on Cloudflare: here it is a module that gives the stand-ins.
Object.assign(globalThis, { shareEnv: env });
registerHooks({
	resolve: (specifier, context, next) =>
		specifier === 'cloudflare:workers'
			? { url: 'data:text/javascript,export const env = globalThis.shareEnv', shortCircuit: true }
			: next(specifier, context)
});
const { default: worker } = await import(join(built, 'cloudflare', '_worker.js'));

const TYPES: Record<string, string> = {
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.svg': 'image/svg+xml',
	'.woff2': 'font/woff2',
	'.woff': 'font/woff',
	'.json': 'application/json'
};

http
	.createServer(async (req, res) => {
		const base = `http://${req.headers.host}`;
		const path = normalize(new URL(req.url ?? '/', base).pathname);
		const file = join(built, 'cloudflare', path);
		if (/^\/(_app\/|favicon)/.test(path) && existsSync(file) && statSync(file).isFile()) {
			res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
			createReadStream(file).pipe(res);
			return;
		}
		const request = await getRequest({ request: req, base });
		await setResponse(res, await worker.fetch(request, env));
	})
	.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
