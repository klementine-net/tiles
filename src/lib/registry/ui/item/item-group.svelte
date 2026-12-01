<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { setItemGroup } from './context.js';

	/**
	 * ItemGroup: rows that belong together, as a list (`role="list"`; each Item becomes a
	 * listitem). Default rows sit flush, one under the next; `card` rows keep the card gap (8px)
	 * between them, as Cards do. No lines between rows.
	 *
	 * @example
	 * <ItemGroup aria-label="Benachrichtigungen"><Item>…</Item><Item>…</Item></ItemGroup>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();

	setItemGroup();
</script>

<div
	bind:this={ref}
	role="list"
	data-slot="item-group"
	class={cn('flex flex-col has-[[data-slot=item][data-variant=card]]:gap-card-gap', className)}
	{...restProps}
>
	{@render children?.()}
</div>
