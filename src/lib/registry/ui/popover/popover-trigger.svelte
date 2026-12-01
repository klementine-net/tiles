<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';

	/**
	 * PopoverTrigger: opens and closes the popover; the popover grows out of it. Unstyled: render
	 * your own control through `child`.
	 *
	 * @example
	 * <PopoverTrigger>
	 *   {#snippet child({ props })}<Button size="sm" {...props}>Erinnern</Button>{/snippet}
	 * </PopoverTrigger>
	 */
	let { ref = $bindable(null), ...restProps }: PopoverPrimitive.TriggerProps = $props();
</script>

<PopoverPrimitive.Trigger bind:ref data-slot="popover-trigger" {...restProps} />
