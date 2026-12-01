<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import X from 'phosphor-svelte/lib/X';
	import { buttonVariants } from '#lib/registry/ui/button/index.js';
	import { cn } from '#lib/utils.js';
	import { dialogVariants } from './dialog-variants.js';

	/**
	 * DialogCloseButton: the round × in the dialog's top corner, a quiet 44px icon button (ink 2, a
	 * sunk disc on hover). Put it first inside DialogContent; the header keeps clear of it.
	 *
	 * It has no words of its own: `aria-label` is required („Schließen“). Children replace the ×.
	 *
	 * @example
	 * <DialogContent>
	 *   <DialogCloseButton aria-label="Schließen" />
	 *   <DialogHeader>…</DialogHeader>
	 * </DialogContent>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: Omit<DialogPrimitive.CloseProps, 'aria-label'> & {
		/** The accessible name, e.g. „Schließen“. */
		'aria-label': string;
	} = $props();
</script>

<DialogPrimitive.Close
	bind:ref
	data-slot="dialog-close-button"
	class={cn(buttonVariants({ variant: 'quiet', size: 'icon' }), dialogVariants().close(), className)}
	{...restProps}
>
	{#if children}
		{@render children()}
	{:else}
		<X aria-hidden="true" />
	{/if}
</DialogPrimitive.Close>
