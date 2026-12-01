import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import cloudflare from '@sveltejs/adapter-cloudflare';
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// What Settings › General says under About: the package's version and the commit it was built from.
const version = JSON.parse(
	readFileSync(new URL('./package.json', import.meta.url), 'utf8')
).version;
let commit = 'dev';
try {
	commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
		.toString()
		.trim();
} catch {
	// Not a git checkout (a tarball): the commit stays unknown.
}

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(version),
		__APP_COMMIT__: JSON.stringify(commit)
	},
	// The fixed dev port.
	server: {
		port: 5180,
		strictPort: true
	},
	// One copy of each in the bundle, whichever package asks for it.
	resolve: {
		dedupe: [
			'svelte',
			'bits-ui',
			'phosphor-svelte',
			'clsx',
			'tailwind-merge',
			'tailwind-variants',
			'@fontsource/caveat'
		]
	},
	preview: { port: 5180, strictPort: true },
	plugins: [
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			// No language in the URL: a shared link must work for everyone. A chosen language is kept
			// in a cookie; otherwise the browser's preference, else English.
			strategy: ['cookie', 'preferredLanguage', 'baseLocale']
		}),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Two builds of the same app: for Node by default (`pnpm start`, the Docker image), and
			// with ADAPTER=cloudflare for a Cloudflare Worker (`pnpm build:worker`).
			adapter: process.env.ADAPTER === 'cloudflare' ? cloudflare() : node()
		})
	]
});
