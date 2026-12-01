<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';
	import { setPopover } from './context.js';

	/**
	 * Popover: a small floating surface anchored to its trigger, for a few controls that belong to that
	 * one thing (a quick setting, a short form, a detail). bits-ui Popover: it takes focus, Escape
	 * and a press outside close it; focus returns to the trigger, unless the press landed on
	 * something that takes focus, which keeps it. It is not modal: the page stays usable, and Tab
	 * leaves it (see PopoverContent). Holds `open`; renders nothing.
	 * A list of actions is a DropdownMenu; a short name for an icon, a Tooltip.
	 *
	 * @example
	 * <Popover>
	 *   <PopoverTrigger>{#snippet child({ props })}<Button {...props}>Erinnern</Button>{/snippet}</PopoverTrigger>
	 *   <PopoverContent>…</PopoverContent>
	 * </Popover>
	 */
	let { open = $bindable(false), onOpenChange, children, ...restProps }: PopoverPrimitive.RootProps =
		$props();

	// PopoverContent closes it when Tab leaves it.
	setPopover({
		close() {
			if (!open) return;
			open = false;
			onOpenChange?.(false);
		}
	});
</script>

<PopoverPrimitive.Root bind:open {onOpenChange} {children} {...restProps} />
