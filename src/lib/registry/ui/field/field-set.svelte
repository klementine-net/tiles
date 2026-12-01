<script lang="ts">
	import type { HTMLFieldsetAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * FieldSet: a section of a form with a name (`<fieldset>`): a FieldLegend, an optional
	 * FieldDescription, then a FieldGroup of fields. `disabled` disables every control inside at
	 * once (the browser does that), and the labels dim with them.
	 *
	 * @example
	 * <FieldSet>
	 *   <FieldLegend>Erinnerungen</FieldLegend>
	 *   <FieldDescription>Wann Planner sich meldet.</FieldDescription>
	 *   <FieldGroup>…</FieldGroup>
	 * </FieldSet>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLFieldsetAttributes, HTMLFieldSetElement> = $props();
</script>

<fieldset
	bind:this={ref}
	data-slot="field-set"
	class={cn(
		'group/field-set flex min-w-0 flex-col gap-6',
		/* A legend followed by its description sits close to it; the group keeps its distance. */
		'[&>[data-slot=field-legend]+[data-slot=field-description]]:-mt-2.5',
		'disabled:[&_[data-slot=label]]:opacity-45 disabled:[&_[data-slot=field-description]]:opacity-45',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</fieldset>
