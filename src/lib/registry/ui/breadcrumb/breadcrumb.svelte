<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * Breadcrumb: where this page sits („Konto › Abrechnung“), a `<nav>` landmark. It needs an
	 * `aria-label` naming the trail in the app's language („Pfad“, „Brotkrumen“); there is no
	 * default. Put a BreadcrumbList inside.
	 *
	 * @example
	 * <Breadcrumb aria-label="Pfad">
	 *   <BreadcrumbList>
	 *     <BreadcrumbItem><BreadcrumbLink href="/konto">Konto</BreadcrumbLink></BreadcrumbItem>
	 *     <BreadcrumbSeparator />
	 *     <BreadcrumbItem><BreadcrumbPage>Abrechnung</BreadcrumbPage></BreadcrumbItem>
	 *   </BreadcrumbList>
	 * </Breadcrumb>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: HTMLAttributes<HTMLElement> & {
		ref?: HTMLElement | null;
		/** Names the trail for screen readers. Required: the library carries no copy. */
		'aria-label': string;
	} = $props();
</script>

<nav bind:this={ref} data-slot="breadcrumb" class={cn(className)} {...restProps}>
	{@render children?.()}
</nav>
