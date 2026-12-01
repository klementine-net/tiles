<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';

	/**
	 * TooltipProvider: shares the delays between the tooltips inside it. Hover one, and its
	 * neighbours open without the wait (`skipDelayDuration`), so moving along a row of icon buttons
	 * reads each name at once. Every Tooltip needs one above it; one per group of related buttons
	 * is enough.
	 *
	 * Defaults: 500ms before the first opens (a pointer passing by never flashes one), 300ms of
	 * skip after the last closed.
	 *
	 * @example
	 * <TooltipProvider><Tooltip>…</Tooltip><Tooltip>…</Tooltip></TooltipProvider>
	 */
	let {
		delayDuration = 500,
		skipDelayDuration = 300,
		children,
		...restProps
	}: TooltipPrimitive.ProviderProps = $props();
</script>

<TooltipPrimitive.Provider {delayDuration} {skipDelayDuration} {...restProps}>
	{@render children?.()}
</TooltipPrimitive.Provider>
