/** The runtime's own module. What is bound to this service stands in server/env.ts. */
declare module 'cloudflare:workers' {
	export const env: unknown;
}
