<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';

	/**
	 * DropdownMenuSub: a sub-menu, a DropdownMenuSubTrigger and its DropdownMenuSubContent. Keep
	 * it to one level: a second one is a sign the menu wants to be a Drawer or a Dialog.
	 *
	 * @example
	 * <DropdownMenuSub>
	 *   <DropdownMenuSubTrigger><ArrowBendUpRight aria-hidden="true" />Verschieben nach</DropdownMenuSubTrigger>
	 *   <DropdownMenuSubContent>…</DropdownMenuSubContent>
	 * </DropdownMenuSub>
	 */
	let { open = $bindable(false), children, ...restProps }: DropdownMenuPrimitive.SubProps = $props();
</script>

<DropdownMenuPrimitive.Sub bind:open {children} {...restProps} />
