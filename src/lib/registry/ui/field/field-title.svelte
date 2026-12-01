<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * FieldTitle: the name of an option inside a choice card, where the FieldLabel already wraps
	 * the whole card (a label cannot hold a second label). Reads like the label it stands in for.
	 *
	 * @example
	 * <FieldContent><FieldTitle>Glocke</FieldTitle><FieldDescription>Ein heller Ton.</FieldDescription></FieldContent>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div
	bind:this={ref}
	data-slot="field-title"
	class={cn(
		'flex w-fit items-center gap-2 text-label text-cream-ink',
		'group-data-[orientation=horizontal]/field:text-body group-data-[orientation=horizontal]/field:font-medium',
		'group-data-[disabled=true]/field:opacity-45',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
