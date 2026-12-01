import { defineConfig } from '@playwright/test';

/*
 * End-to-end tests of the frame (e2e/): the paths a person takes through the rail, ⌘K, a
 * tile's page, the Trash and Settings, in a real browser against the local app. They need the
 * app and its backend running first (`pnpm convex`, `pnpm dev`), signed in as the local dev
 * user, and they work in that user's own workspace, cleaning up what they make. The system's
 * Chrome runs them, so no browser download is needed. `pnpm e2e`.
 */
export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	timeout: 30_000,
	expect: { timeout: 8_000 },
	fullyParallel: false,
	workers: 1,
	reporter: [['list']],
	use: {
		baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5180',
		channel: 'chrome',
		headless: true,
		locale: 'en-US',
		viewport: { width: 1280, height: 820 },
		trace: 'retain-on-failure'
	}
});
