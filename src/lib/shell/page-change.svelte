<script lang="ts">
	import type { Snippet } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { ViewChange, sideOf, type ViewSide } from '#lib/registry/ui/view-change/index.js';

	/**
	 * PageChange: the page arrives from the side its entry sits on. Wraps a layout's
	 * `{@render children()}`: on a navigation to another path the page is re-created and comes in
	 * 8px from the left, the sidebar's side, while it fades in (the registry's ViewChange, base
	 * 220ms on settle). With `order`, the paths from left to right, it comes from the side the new
	 * path lies on relative to the old one. A navigation by `goto` (the `g` chords, a redirect)
	 * switches at once: keyboard-initiated changes are never animated. Reduced motion: a fade.
	 *
	 * @example
	 * <SidebarInset><PageChange class="flex min-w-0 flex-1 flex-col">{@render children()}</PageChange></SidebarInset>
	 */
	let {
		order = [],
		class: className,
		children
	}: {
		/** The paths in the order their entries sit, left to right; empty: always from the left. */
		order?: readonly string[];
		class?: string;
		children: Snippet;
	} = $props();

	// Decided as the navigation starts; ViewChange reads it when the path changes, not before.
	let from = $state<ViewSide | undefined>();
	beforeNavigate(({ from: a, to: b, type }) => {
		if (!a || !b || a.url.pathname === b.url.pathname) return;
		from =
			type === 'link' || type === 'popstate'
				? sideOf(order, a.url.pathname, b.url.pathname)
				: undefined;
	});
</script>

<ViewChange key={page.url.pathname} {from} class={className}>{@render children()}</ViewChange>
