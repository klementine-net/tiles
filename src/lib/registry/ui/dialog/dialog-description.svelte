<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { dialogVariants } from './dialog-variants.js';

	/** DialogDescription: what the dialog is about, under the title (aria-describedby). Body type, ink 2. */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: DialogPrimitive.DescriptionProps = $props();
</script>

<DialogPrimitive.Description
	bind:ref
	data-slot="dialog-description"
	class={cn(dialogVariants().description(), className)}
	{...restProps}
/>
