<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableFooter: the summary row (`<tfoot>`), a total: semibold, under one quiet 1px rule, and
	 * never tinted on hover.
	 *
	 * @example
	 * <TableFooter><TableRow><TableCell colspan={2}>Summe</TableCell><TableCell class="text-right">59,88 €</TableCell></TableRow></TableFooter>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLTableSectionElement>, HTMLTableSectionElement> = $props();
</script>

<tfoot
	bind:this={ref}
	data-slot="table-footer"
	class={cn('font-semibold [&>tr>td]:rounded-none! [&>tr>td]:bg-transparent! [&>tr>td]:shadow-[inset_0_1px_0_0_var(--cream-edge)]', className)}
	{...restProps}
>
	{@render children?.()}
</tfoot>
