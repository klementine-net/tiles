<script lang="ts">
	import type { HTMLLiAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * BreadcrumbItem: one step of the trail, holding a BreadcrumbLink, the BreadcrumbPage or a
	 * BreadcrumbEllipsis.
	 *
	 * @example
	 * <BreadcrumbItem><BreadcrumbLink href="/konto">Konto</BreadcrumbLink></BreadcrumbItem>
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
	data-slot="breadcrumb-item"
	class={cn('inline-flex min-w-0 items-center gap-1.5', className)}
	{...restProps}
>
	{@render children?.()}
</li>
