<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { dialogVariants } from './dialog-variants.js';

	/**
	 * DialogOverlay: the veil, the Drawer's: the ground at 72% with a slight 6px blur, so the room
	 * behind stays recognisable but out of reach. Fades in with the dialog (calm 320ms) and out
	 * with it (base 220ms). A press on it closes the dialog. DialogContent renders one for you.
	 */
	let { ref = $bindable(null), class: className, ...restProps }: DialogPrimitive.OverlayProps = $props();
</script>

<DialogPrimitive.Overlay
	bind:ref
	data-slot="dialog-overlay"
	class={cn(dialogVariants().overlay(), className)}
	{...restProps}
/>
