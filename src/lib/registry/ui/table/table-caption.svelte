<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableCaption: what the table holds, under it in label type and ink 2, starting with its
	 * first column. It is also the table's accessible name.
	 *
	 * @example
	 * <TableCaption>Rechnungen der letzten zwölf Monate</TableCaption>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>, HTMLElement> = $props();
</script>

<caption
	bind:this={ref}
	data-slot="table-caption"
	class={cn('mt-4 px-3 text-left text-label font-medium text-cream-ink-2', className)}
	{...restProps}
>
	{@render children?.()}
</caption>
