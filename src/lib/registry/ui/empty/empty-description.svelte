<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * EmptyDescription: one sentence under the title, body type in ink 2: what will appear here,
	 * or how to clear a filter, or that nothing is lost. Links in it are underlined softly.
	 *
	 * @example
	 * <EmptyDescription>Gelöschtes bleibt hier 30 Tage, dann verschwindet es von selbst.</EmptyDescription>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLParagraphElement>, HTMLParagraphElement> = $props();
</script>

<p
	bind:this={ref}
	data-slot="empty-description"
	class={cn(
		'max-w-76 text-body text-pretty text-cream-ink-2',
		'[&_a]:underline [&_a]:decoration-cream-edge [&_a]:decoration-[1.5px] [&_a]:underline-offset-4 [&_a:hover]:decoration-cream-ink-3',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</p>
