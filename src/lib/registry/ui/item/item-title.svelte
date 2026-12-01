<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemTitle: what the row is, in title type (17px, 500) and full ink, as an entry's title. Give
	 * it an `id` and point the row's control at it (`aria-labelledby`) where the row is not
	 * itself the control's label.
	 *
	 * @example
	 * <ItemTitle id="push-title">Mitteilungen</ItemTitle>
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
	data-slot="item-title"
	class={cn(
		'min-w-0 text-title text-pretty text-cream-ink [overflow-wrap:break-word] group-data-disabled/item:opacity-45',
		/* in a compact row: body type on one line, cut with an ellipsis */
		'group-data-[size=compact]/item:truncate group-data-[size=compact]/item:text-body group-data-[size=compact]/item:font-normal',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
