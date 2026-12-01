<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * FieldDescription: the quiet sentence that explains a field (label type, ink 2): under the
	 * control in a vertical Field, under the name in a FieldContent, under the legend of a
	 * FieldSet. Give it an `id` and name it in the control's `aria-describedby`.
	 *
	 * When the field turns invalid, render a FieldError in its place (same spot, same type), so
	 * the form never moves.
	 *
	 * @example
	 * <FieldDescription id="name-msg">So nennt Planner dich.</FieldDescription>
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
	data-slot="field-description"
	class={cn(
		'text-label font-medium text-pretty text-cream-ink-2',
		'group-data-[disabled=true]/field:opacity-45',
		'[&_a]:underline [&_a]:decoration-cream-edge [&_a]:decoration-[1.5px] [&_a]:underline-offset-4 [&_a:hover]:decoration-cream-ink-3',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</p>
