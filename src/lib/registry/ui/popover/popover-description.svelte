<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/** PopoverDescription: a quiet line or two under the title. Label size at regular weight (it is prose, not a label), ink 2. */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLParagraphElement>, HTMLParagraphElement> = $props();
</script>

<p
	bind:this={ref}
	data-slot="popover-description"
	class={cn('text-label font-normal text-pretty hyphens-auto [overflow-wrap:break-word] text-cream-ink-2', className)}
	{...restProps}
>
	{@render children?.()}
</p>
