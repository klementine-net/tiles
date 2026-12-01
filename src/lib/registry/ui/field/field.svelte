<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/**
	 * Three layouts, mutually exclusive:
	 * - `vertical`: label above the control, message below (a text field, a select);
	 * - `horizontal`: the name (a FieldContent with label and description) left, the control at
	 *   the end, centred on the row (a Switch, a Checkbox); the label takes body type there,
	 *   because on a settings row it is the row's content, not a caption above a well;
	 * - `responsive`: vertical in a narrow FieldGroup, horizontal from 28rem of group width.
	 */
	export const fieldVariants = tv({
		base: [
			'group/field flex w-full min-w-0 gap-2',
			/*
			 * The required mark (the Label's asterisk, drawn not read) on this Field's own label once
			 * the Field holds a required control (`required` or `aria-required="true"`): a direct
			 * label, or one in a direct FieldContent. Never on a choice card, and never where the
			 * label says `required={false}`.
			 */
			"[&:has(:required,[aria-required=true])>:is([data-slot=field-label],[data-slot=date-field-label],[data-slot=date-range-field-label]):not([data-required=false],:has(>[data-slot=field]))]:after:content-['*'_/_'']",
			"[&:has(:required,[aria-required=true])>[data-slot=field-content]>[data-slot=field-label]:not([data-required=false])]:after:content-['*'_/_'']"
		],
		variants: {
			orientation: {
				vertical: 'flex-col',
				horizontal: [
					'flex-row items-center gap-4',
					'[&>[data-slot=field-label]]:flex-1',
					'[&_[data-slot=field-label]]:text-body [&_[data-slot=field-label]]:font-medium'
				],
				responsive: [
					'flex-col',
					'@md/field-group:flex-row @md/field-group:items-center @md/field-group:gap-4',
					'@md/field-group:[&>[data-slot=field-content]]:flex-1'
				]
			}
		},
		defaultVariants: { orientation: 'vertical' }
	});

	export type FieldOrientation = VariantProps<typeof fieldVariants>['orientation'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * Field: one question of a form: a FieldLabel, the control, and a FieldDescription or a
	 * FieldError (`role="group"`). The parts are wired by the consumer: the label's `for` names
	 * the control's `id`, and the control's `aria-describedby` names the description or error.
	 *
	 * `data-invalid` and `data-disabled` on the Field are for its parts: a disabled field dims its
	 * label and description; an invalid one changes nothing by itself (put `aria-invalid` on the
	 * control, which rings it in ink, and show a FieldError). Never red.
	 *
	 * Required: a Field that holds a required control marks its label with the Label's quiet
	 * asterisk before anyone types (drawn, not read; say what it means once, in the form). Opt a
	 * label out with `required={false}`.
	 *
	 * Orientations: `vertical` (default), `horizontal` (a settings row: name left, control right),
	 * `responsive` (follows the FieldGroup's width).
	 *
	 * @example
	 * <Field data-invalid={!!error}>
	 *   <FieldLabel for="email">E-Mail</FieldLabel>
	 *   <Input id="email" type="email" aria-invalid={!!error} aria-describedby="email-msg" />
	 *   {#if error}<FieldError id="email-msg">{error}</FieldError>
	 *   {:else}<FieldDescription id="email-msg">Für die Anmeldung.</FieldDescription>{/if}
	 * </Field>
	 */
	let {
		ref = $bindable(null),
		class: className,
		orientation = 'vertical',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> & { orientation?: FieldOrientation } = $props();
</script>

<div
	bind:this={ref}
	role="group"
	data-slot="field"
	data-orientation={orientation}
	class={cn(fieldVariants({ orientation }), className)}
	{...restProps}
>
	{@render children?.()}
</div>
