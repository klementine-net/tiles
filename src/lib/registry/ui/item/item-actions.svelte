<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemActions: the end of a row: a Switch, a Button, or a count and a caret (label type in ink
	 * 2, the caret 18px in ink 3). Centred on the row; 8px between its members.
	 *
	 * @example
	 * <ItemActions><span>3</span><CaretRight aria-hidden="true" /></ItemActions>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();
</script>

<div
	bind:this={ref}
	data-slot="item-actions"
	class={cn(
		"flex shrink-0 items-center gap-2 text-label text-cream-ink-2 [&>svg]:text-cream-ink-3 [&>svg:not([class*='size-'])]:size-4.5",
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
