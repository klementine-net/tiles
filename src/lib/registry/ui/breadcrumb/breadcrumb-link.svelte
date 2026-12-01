<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * BreadcrumbLink: a step you can go back to. Ink 2; a pointer over it brings full ink and the
	 * soft underline (the quiet Button's, 1.5px in the cream edge). 44px tall to touch without
	 * moving the line. For the router's own link, render it through `child` and spread `props`.
	 *
	 * @example
	 * <BreadcrumbLink href="/konto">Konto</BreadcrumbLink>
	 */
	let {
		ref = $bindable(null),
		class: className,
		href = undefined,
		child,
		children,
		...restProps
	}: HTMLAnchorAttributes & {
		ref?: HTMLAnchorElement | null;
		/** Render your own element with these props (a router link). */
		child?: Snippet<[{ props: HTMLAnchorAttributes }]>;
	} = $props();

	const attrs = $derived({
		'data-slot': 'breadcrumb-link',
		class: cn(
			'relative rounded-xs underline decoration-transparent decoration-[1.5px] underline-offset-4',
			'transition-[color,text-decoration-color] duration-(--dur-quick) ease-settle',
			'hover:text-cream-ink hover:decoration-cream-edge',
			/* Drawn as tall as the text; the ::before reaches 44px without moving the line. */
			"before:absolute before:-inset-x-1 before:top-1/2 before:h-11 before:-translate-y-1/2 before:content-['']",
			className
		),
		href,
		...restProps
	});
</script>

{#if child}
	{@render child({ props: attrs })}
{:else}
	<a bind:this={ref} {...attrs}>
		{@render children?.()}
	</a>
{/if}
