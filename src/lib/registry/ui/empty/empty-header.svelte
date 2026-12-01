<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * EmptyHeader: the media, the title and the sentence, stacked and centred, 8px apart, no
	 * wider than a comfortable line (20rem).
	 *
	 * @example
	 * <EmptyHeader><EmptyTitle>Keine Rechnungen</EmptyTitle><EmptyDescription>…</EmptyDescription></EmptyHeader>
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
	data-slot="empty-header"
	class={cn('flex max-w-80 flex-col items-center gap-2', className)}
	{...restProps}
>
	{@render children?.()}
</div>
