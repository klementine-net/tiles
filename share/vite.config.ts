import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import cloudflare from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

/*
 * The sharing service (docs/sharing.md): a small app of its own in this repository, so the page
 * behind a link shows a tile with the app's own parts (`#lib`), and none of what the app needs to
 * work on one (the database, sign-in) is in it. Built and run from this folder (package.json).
 */
export default defineConfig({
	resolve: {
		dedupe: ['svelte', 'bits-ui', 'phosphor-svelte', '@fontsource/caveat'],
		// The app's words, compiled once more for here (below): what the app compiles for itself
		// keeps the chosen language in a cookie, and this service sets none.
		alias: [{ find: /^#lib\/paraglide\//, replacement: `${import.meta.dirname}/src/paraglide/` }]
	},
	plugins: [
		paraglideVitePlugin({
			project: '../project.inlang',
			outdir: './src/paraglide',
			strategy: ['preferredLanguage', 'baseLocale']
		}),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: cloudflare(),
			files: { assets: '../static' },
			// Styles may stand in the page: positions and transitions write them. A picture of a board
			// is drawn from data: and blob: addresses; nothing is loaded from anywhere else.
			csp: {
				mode: 'nonce',
				directives: {
					'default-src': ['none'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self', 'data:'],
					'connect-src': ['self'],
					// A shared page runs in a frame of this site (src/routes/frame), and stays in it.
					'frame-src': ['self'],
					'base-uri': ['none'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		})
	]
});
