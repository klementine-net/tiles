<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * EmptyContent: what can be done from here, under the header: one Button („Erneut
	 * versuchen“, busy while it runs), or a quiet one beside it. Centred, 12px apart.
	 *
	 * @example
	 * <EmptyContent><Button loading={retrying} onclick={retry}>Erneut versuchen</Button></EmptyContent>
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
	data-slot="empty-content"
	class={cn('flex w-full max-w-80 flex-wrap items-center justify-center gap-3', className)}
	{...restProps}
>
	{@render children?.()}
</div>
