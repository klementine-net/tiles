<script lang="ts">
	import { Label } from '#lib/registry/ui/label/index.js';
	import type { ComponentProps } from 'svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * FieldLabel: the Label of a Field. Label type above a well; body type on a horizontal row.
	 * When its Field holds a required control it shows the Label's quiet required mark by itself
	 * (`required={false}` opts out, `required` forces it); a choice card never does.
	 *
	 * Wrapped around a whole Field it becomes a choice card: a flat option with a fine line that
	 * takes the accent's wash once the control inside is checked (a radio or checkbox with
	 * `data-state="checked"`). The entire card is the hit area; the control inside keeps its own
	 * semantics. Use it for options that need a sentence each; short options are a ToggleGroup.
	 *
	 * @example
	 * <FieldLabel for="name">Name</FieldLabel>
	 *
	 * <FieldLabel for="ton-glocke">
	 *   <Field orientation="horizontal">
	 *     <FieldContent><FieldTitle>Glocke</FieldTitle><FieldDescription>Ein heller Ton.</FieldDescription></FieldContent>
	 *     <RadioGroupItem id="ton-glocke" value="glocke" />
	 *   </Field>
	 * </FieldLabel>
	 */
	let { ref = $bindable(null), class: className, ...restProps }: ComponentProps<typeof Label> = $props();
</script>

<Label
	bind:ref
	data-slot="field-label"
	class={cn(
		'w-fit',
		/* The choice card: one of a set, so flat: a fine line, a tint on hover, the accent's wash once checked. */
		'has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:cursor-pointer has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:items-stretch',
		'has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:py-2 has-[>[data-slot=field]]:pr-2 has-[>[data-slot=field]]:pl-4',
		'has-[>[data-slot=field]]:shadow-[inset_0_0_0_1px_var(--line-strong)] has-[>[data-slot=field]]:hover:bg-cream-strong',
		'has-[>[data-slot=field]]:transition-[background-color,box-shadow] has-[>[data-slot=field]]:duration-(--dur-quick) has-[>[data-slot=field]]:ease-settle',
		'has-[>[data-slot=field]]:has-data-[state=checked]:bg-sky-surface has-[>[data-slot=field]]:has-data-[state=checked]:shadow-[inset_0_0_0_1px_var(--sky-ink2)]',
		className
	)}
	{...restProps}
/>
