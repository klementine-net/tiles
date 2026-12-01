<script lang="ts">
	import { Label as LabelPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * Label: the name of a control, in label type (13/16, 600) and the surface's full ink
	 * (bits-ui Label). Point `for` at the control's `id`; pressing it focuses or toggles the control.
	 *
	 * It dims with what it names: beside a disabled `peer` control, inside a disabled Field
	 * (`data-disabled`) or a disabled fieldset. An invalid field keeps its label in ink: the ring
	 * and the error line say what is wrong, never a red label.
	 *
	 * Required: a quiet asterisk after the name, in ink 2, so a reader knows before typing. It is
	 * drawn, not read (empty alternative text): the control's own `required` is what assistive
	 * technology announces. Its meaning is the form's own sentence („Mit * markierte Felder …“);
	 * the component has no words for it. `required`: `true` draws it, `false` never does, unset
	 * leaves it to the Field (a FieldLabel marks itself when its Field holds a required control).
	 * Where a browser lacks alternative text for generated content, no mark is drawn.
	 *
	 * @example
	 * <Label for="name">Name</Label>
	 * <Input id="name" autocomplete="name" />
	 *
	 * <Label for="mail" required>E-Mail</Label>
	 * <Input id="mail" type="email" required />
	 */
	let {
		ref = $bindable(null),
		class: className,
		required,
		...restProps
	}: LabelPrimitive.RootProps & {
		/** Draw the required mark (`true`), never draw it (`false`), or leave it to the Field (unset). */
		required?: boolean;
	} = $props();
</script>

<LabelPrimitive.Root
	bind:ref
	data-slot="label"
	class={cn(
		'inline-flex items-center gap-2 text-label text-cream-ink select-none',
		'peer-disabled:cursor-not-allowed peer-disabled:opacity-45',
		'group-data-[disabled=true]/field:cursor-not-allowed group-data-[disabled=true]/field:opacity-45',
		/* the required mark: 2px after the name (the gap less 6px), ink 2; drawn, never read. Plain
		   [&::after] styles add no content, so an unmarked label has no ::after box at all. */
		'[&::after]:-ms-1.5 [&::after]:font-normal [&::after]:text-cream-ink-2',
		"data-[required=true]:after:content-['*'_/_'']",
		className
	)}
	data-required={required === undefined ? undefined : String(required)}
	{...restProps}
/>
