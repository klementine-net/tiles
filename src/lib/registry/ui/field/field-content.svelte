<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * FieldContent: the name block of a horizontal Field: its FieldLabel (or FieldTitle) with the
	 * FieldDescription right under it, taking the row's free width.
	 *
	 * @example
	 * <Field orientation="horizontal">
	 *   <FieldContent>
	 *     <FieldLabel for="ruhe">Ruhezeiten</FieldLabel>
	 *     <FieldDescription>Nachts keine Erinnerungen.</FieldDescription>
	 *   </FieldContent>
	 *   <Switch id="ruhe" />
	 * </Field>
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
	data-slot="field-content"
	class={cn('flex min-w-0 flex-1 flex-col gap-0.5', className)}
	{...restProps}
>
	{@render children?.()}
</div>
