<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';
	import { setTooltipPress } from './context.js';

	/**
	 * Tooltip: a short name for a control that shows only an icon, on hover and on keyboard focus
	 * (bits-ui Tooltip: Escape closes it, it never takes focus). On a touch screen a tap still just
	 * presses the control; a long press (500ms, see TooltipTrigger) shows the name instead, and the
	 * next press anywhere hides it.
	 * Compose TooltipTrigger around the control and TooltipContent with the words. Put it inside a
	 * TooltipProvider. The control still needs its own accessible name (`aria-label`); the tooltip
	 * is the sighted pointer's label, not the only one.
	 *
	 * @example
	 * <TooltipProvider>
	 *   <Tooltip>
	 *     <TooltipTrigger>
	 *       {#snippet child({ props })}<Button {...props} variant="quiet" size="icon" aria-label="Waschen auf morgen verschieben"><CalendarPlus /></Button>{/snippet}
	 *     </TooltipTrigger>
	 *     <TooltipContent>Morgen</TooltipContent>
	 *   </Tooltip>
	 * </TooltipProvider>
	 */
	let {
		open = $bindable(false),
		triggerId = $bindable(null),
		onOpenChange,
		children,
		...restProps
	}: TooltipPrimitive.RootProps = $props();

	setTooltipPress({
		get open() {
			return open;
		},
		openFor(id) {
			triggerId = id;
			if (open) return;
			open = true;
			onOpenChange?.(true);
		},
		close() {
			if (!open) return;
			open = false;
			onOpenChange?.(false);
		}
	});
</script>

<TooltipPrimitive.Root bind:open bind:triggerId {onOpenChange} {children} {...restProps} />
