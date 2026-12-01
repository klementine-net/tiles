import { defineConfig } from 'vitest/config';

// The Convex functions' own tests (convex/*.test.ts), run in the runtime Convex runs them in.
// The app's other tests are plain node tests under tests/.
export default defineConfig({
	test: {
		environment: 'edge-runtime',
		include: ['convex/**/*.test.ts'],
		server: { deps: { inline: ['convex-test'] } }
	}
});
