<script lang="ts">
	import type { HTMLLiAttributes } from 'svelte/elements';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import { cn } from '#lib/utils.js';

	/**
	 * BreadcrumbSeparator: the „›“ between two steps, a drawn caret in ink 3, hidden from screen
	 * readers (the list already says there are steps). Children replace the caret.
	 *
	 * @example
	 * <BreadcrumbSeparator />
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: HTMLLiAttributes & { ref?: HTMLLIElement | null } = $props();
</script>

<li
	bind:this={ref}
	data-slot="breadcrumb-separator"
	role="presentation"
	aria-hidden="true"
	class={cn(
		"inline-flex items-center text-cream-ink-3 [&_svg:not([class*='size-'])]:size-3.5",
		className
	)}
	{...restProps}
>
	{#if children}
		{@render children()}
	{:else}
		<CaretRight weight="bold" />
	{/if}
</li>
