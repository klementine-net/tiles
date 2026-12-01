<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';

	/**
	 * DialogTrigger: opens the dialog and gets focus back when it closes. Unstyled: render your own
	 * control through `child`.
	 *
	 * @example
	 * <DialogTrigger>
	 *   {#snippet child({ props })}<Button {...props}>Umbenennen</Button>{/snippet}
	 * </DialogTrigger>
	 */
	let { ref = $bindable(null), ...restProps }: DialogPrimitive.TriggerProps = $props();
</script>

<DialogPrimitive.Trigger bind:ref data-slot="dialog-trigger" {...restProps} />
