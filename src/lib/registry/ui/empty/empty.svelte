<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * Empty: what a view says when it has nothing to show, centred in the room it would fill.
	 * Parts: EmptyHeader (EmptyMedia, EmptyTitle, EmptyDescription) and EmptyContent for an
	 * action. No frame, no dashed border, no red: an empty list is a good thing, and a failed
	 * load is not the person's fault.
	 *
	 * It knows nothing about why it is empty. Keep the cases apart in the consumer's wrapper,
	 * each with its own words: `empty` (nothing yet: say what will appear here), `no-results`
	 * (a filter or search hides the data: say how to clear it; `role="status"`) and `error` (the
	 * load failed: say nothing is lost and offer a retry; `role="alert"`).
	 *
	 * @example
	 * <Empty>
	 *   <EmptyHeader>
	 *     <EmptyMedia variant="icon" tint="butter"><Coffee /></EmptyMedia>
	 *     <EmptyTitle>Keine Einträge</EmptyTitle>
	 *     <EmptyDescription>Schreib unten einfach eine Zeile, zum Beispiel „Waschen“.</EmptyDescription>
	 *   </EmptyHeader>
	 * </Empty>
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
	data-slot="empty"
	class={cn('flex min-w-0 flex-col items-center justify-center gap-5 px-4 py-12 text-center', className)}
	{...restProps}
>
	{@render children?.()}
</div>
