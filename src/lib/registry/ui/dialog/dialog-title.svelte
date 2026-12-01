<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { dialogVariants } from './dialog-variants.js';

	/** DialogTitle: names the dialog (aria-labelledby). Title type, cream ink. */
	let { ref = $bindable(null), class: className, ...restProps }: DialogPrimitive.TitleProps = $props();
</script>

<DialogPrimitive.Title
	bind:ref
	data-slot="dialog-title"
	class={cn(dialogVariants().title(), className)}
	{...restProps}
/>
