import { defineConfig } from '@playwright/test';

/*
 * The sharing service in a real browser: the built app in Node (tests/serve.ts), which the run
 * starts itself. The system's Chrome, so no browser download is needed. `pnpm share:build`, then
 * `pnpm share:e2e`. Sharing from Tiles itself is in ../e2e/sharing.e2e.ts.
 */
export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	outputDir: '../test-results/share',
	timeout: 60_000,
	expect: { timeout: 8_000 },
	fullyParallel: false,
	workers: 1,
	reporter: [['list']],
	use: {
		baseURL: 'http://localhost:5211',
		channel: 'chrome',
		headless: true,
		locale: 'en-US',
		viewport: { width: 1280, height: 820 }
	},
	webServer: {
		command: 'node tests/serve.ts 5211',
		cwd: import.meta.dirname,
		url: 'http://localhost:5211/favicon.svg',
		env: { PER_MINUTE: '1000' },
		reuseExistingServer: false
	}
});
