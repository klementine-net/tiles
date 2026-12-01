<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';

	/**
	 * DialogClose: closes the dialog. Unstyled: render your own control through `child`, e.g. the
	 * „Abbrechen“ Button in the footer. For the round × in the corner, DialogCloseButton.
	 *
	 * @example
	 * <DialogClose>
	 *   {#snippet child({ props })}<Button {...props}>Abbrechen</Button>{/snippet}
	 * </DialogClose>
	 */
	let { ref = $bindable(null), ...restProps }: DialogPrimitive.CloseProps = $props();
</script>

<DialogPrimitive.Close bind:ref data-slot="dialog-close" {...restProps} />
