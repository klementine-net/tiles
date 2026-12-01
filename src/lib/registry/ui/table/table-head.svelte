<script lang="ts">
	import type { HTMLThAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableHead: one column head (`<th>`), label type in ink 2, never wrapping. Pass `scope="col"`
	 * (or `row`) as the table needs; `text-right` above amounts. `sticky` with the column's
	 * sticky TableCells (see Table).
	 *
	 * @example
	 * <TableHead scope="col" class="text-right">Betrag</TableHead>
	 */
	let {
		ref = $bindable(null),
		class: className,
		sticky = false,
		children,
		...restProps
	}: WithElementRef<HTMLThAttributes, HTMLTableCellElement> & {
		/** Stays at the left edge while the table scrolls sideways (the row-header column). */
		sticky?: boolean;
	} = $props();

	// Opt-in: the row-header column stays at the left edge while the rest scrolls under it. The
	// fill is a single class, so a row's hover / selected tint (more specific) still shows on it.
	const STICKY = [
		'sticky left-0 z-1 bg-(--table-surface)',
		'[@container_scroll-state(scrollable:inline-start)]:shadow-[inset_-1px_0_0_0_var(--cream-edge)]'
	];

</script>

<th
	bind:this={ref}
	data-slot="table-head"
	data-sticky={sticky || undefined}
	class={cn(
		'h-10 px-3 pb-2 text-left align-bottom text-label whitespace-nowrap text-cream-ink-2 [&:has([role=checkbox])]:pr-0',
		sticky && STICKY,
		className
	)}
	{...restProps}
>
	{@render children?.()}
</th>
