<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';

	/**
	 * PopoverClose: closes the popover. Unstyled: render your own control through `child`
	 * („Fertig“).
	 *
	 * @example
	 * <PopoverClose>{#snippet child({ props })}<Button size="sm" {...props}>Fertig</Button>{/snippet}</PopoverClose>
	 */
	let { ref = $bindable(null), ...restProps }: PopoverPrimitive.CloseProps = $props();
</script>

<PopoverPrimitive.Close bind:ref data-slot="popover-close" {...restProps} />
