<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * FieldGroup: stacks Fields (or FieldSets) with the form's rhythm: 24px between fields, 16px
	 * when nested. It is a size container (`@container/field-group`), so a Field with
	 * `orientation="responsive"` lays itself out by the group's width, never the viewport.
	 *
	 * @example
	 * <FieldGroup>
	 *   <Field>…</Field>
	 *   <Field>…</Field>
	 * </FieldGroup>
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
	data-slot="field-group"
	class={cn(
		'group/field-group @container/field-group flex w-full min-w-0 flex-col gap-6',
		'[&>[data-slot=field-group]]:gap-4',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
