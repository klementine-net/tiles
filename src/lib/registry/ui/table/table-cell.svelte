<script lang="ts">
	import type { HTMLTdAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableCell: one value (`<td>`), body type, 12px around, vertically centred: a 48px row on one
	 * line (it never wraps, so a narrow room scrolls the table sideways; pass `whitespace-normal`
	 * for a cell of prose, with a `min-w-*`). `sticky`: stays at the left edge while the table
	 * scrolls sideways (the row-header column, see Table). Numerals are tabular; right-align amounts with `text-right`. A Badge or a quiet icon
	 * Button fits; give an icon-only button an `aria-label` that names the row.
	 *
	 * @example
	 * <TableCell class="text-right">4,99 €</TableCell>
	 */
	let {
		ref = $bindable(null),
		class: className,
		sticky = false,
		children,
		...restProps
	}: WithElementRef<HTMLTdAttributes, HTMLTableCellElement> & {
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

<td
	bind:this={ref}
	data-slot="table-cell"
	data-sticky={sticky || undefined}
	class={cn(
		'px-3 py-3 align-middle whitespace-nowrap tabular-nums [&:has([role=checkbox])]:pr-0',
		sticky && STICKY,
		className
	)}
	{...restProps}
>
	{@render children?.()}
</td>
