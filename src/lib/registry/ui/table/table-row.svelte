<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableRow: one record (`<tr>`). Under the pointer it tints to the cream recess, rounded at
	 * its two ends (the tint lives on the cells: a row cannot have corners), quick 140ms; a row
	 * with `data-state="selected"` keeps the tint. Hover only helps the eye along a line; the row
	 * itself is not a control. Put the action in a cell (a link or a quiet Button).
	 *
	 * @example
	 * <TableRow data-state={selected ? 'selected' : undefined}>…</TableRow>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLTableRowElement>, HTMLTableRowElement> = $props();
</script>

<tr
	bind:this={ref}
	data-slot="table-row"
	class={cn(
		'[&>td]:transition-[background-color] [&>td]:duration-(--dur-quick) [&>td]:ease-settle',
		'[&>td:first-child]:rounded-l-md [&>td:last-child]:rounded-r-md',
		'hover:[&>td]:bg-cream-recess data-[state=selected]:[&>td]:bg-cream-recess',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</tr>
