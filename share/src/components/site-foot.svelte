<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The quiet line at the foot of every screen: what the tile was made with, how sharing works
	 * and who is responsible; then what belongs to the screen (`children`).
	 */
	let { children }: { children?: Snippet } = $props();
</script>

<footer
	class="no-print flex flex-wrap items-center justify-center gap-x-5 px-5 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-caption text-cream-ink-2"
>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- other sites -->
	<a class="foot-link" href="https://klementine.net/tiles">{m.shared_made_with()}</a>
	<a class="foot-link" href={resolve('/how')}>{m.shared_info()}</a>
	<a class="foot-link" href="https://klementine.net/impressum">{m.shared_imprint()}</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{@render children?.()}
</footer>

<style>
	/* 44px to press, drawn as a line of small words. */
	footer :global(.foot-link) {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		color: inherit;
		text-decoration: none;
	}
	footer :global(.foot-link:hover) {
		color: var(--cream-ink);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
</style>
