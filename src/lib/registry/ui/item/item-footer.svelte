<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemFooter: a full-width line under the row's media and words (meta, a second action), its
	 * ends pushed apart.
	 *
	 * @example
	 * <ItemFooter><span>Zuletzt geändert gestern</span></ItemFooter>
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
	data-slot="item-footer"
	class={cn(
		'flex basis-full items-center justify-between gap-2',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
