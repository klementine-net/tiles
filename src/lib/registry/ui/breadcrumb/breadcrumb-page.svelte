<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * BreadcrumbPage: the page you are on, the last step. Full ink, weight 600, not a link;
	 * `aria-current="page"` says so to screen readers.
	 *
	 * @example
	 * <BreadcrumbPage>Abrechnung</BreadcrumbPage>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: HTMLAttributes<HTMLSpanElement> & { ref?: HTMLSpanElement | null } = $props();
</script>

<span
	bind:this={ref}
	data-slot="breadcrumb-page"
	aria-current="page"
	class={cn('min-w-0 truncate font-semibold text-cream-ink', className)}
	{...restProps}
>
	{@render children?.()}
</span>
