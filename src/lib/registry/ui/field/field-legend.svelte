<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/**
	 * A rendered legend sits outside the fieldset's flex layout (the gap never reaches it), so it
	 * keeps its own distance below: 16px under a section name, 12px under a question.
	 * Two weights, mutually exclusive: `legend` names a section of the form (title type, the
	 * „Erinnerungen“ above its fields); `label` names one question answered by a group of
	 * controls (label type, the „Erinnerung“ above a set of radios or toggles), so it reads exactly
	 * like a FieldLabel.
	 */
	export const fieldLegendVariants = tv({
		base: 'p-0 text-cream-ink',
		variants: {
			variant: {
				legend: 'mb-4 text-title font-semibold',
				label: 'mb-3 text-label'
			}
		},
		defaultVariants: { variant: 'legend' }
	});

	export type FieldLegendVariant = VariantProps<typeof fieldLegendVariants>['variant'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * FieldLegend: the name of a FieldSet (`<legend>`). `legend` (default) for a section,
	 * `label` for a question answered by a group of controls (radio group, toggle group).
	 *
	 * @example
	 * <FieldLegend>Profil</FieldLegend>
	 * <FieldLegend variant="label">Erinnerung</FieldLegend>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'legend',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLLegendElement>, HTMLLegendElement> & {
		variant?: FieldLegendVariant;
	} = $props();
</script>

<legend
	bind:this={ref}
	data-slot="field-legend"
	data-variant={variant}
	class={cn(fieldLegendVariants({ variant }), className)}
	{...restProps}
>
	{@render children?.()}
</legend>
