<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';

	/**
	 * DropdownMenu: a list of actions for one thing, opened from a trigger (an entry's „…“, the
	 * account avatar). bits-ui DropdownMenu: ↑ / ↓ move, Enter or Space choose, → / ← open and close
	 * a sub-menu, typing jumps to an item, Escape closes and focus returns to the trigger. Holds
	 * `open`; renders nothing itself.
	 *
	 * Destructive actions are ordinary items with clear words („In den Papierkorb“, „Konto
	 * löschen“) that ask once (AlertDialog) or offer an undo; no red. On a phone, a list of actions
	 * for an entry is the Drawer.
	 *
	 * @example
	 * <DropdownMenu>
	 *   <DropdownMenuTrigger>
	 *     {#snippet child({ props })}<Button size="icon" variant="quiet" aria-label="Mehr" {...props}><DotsThree /></Button>{/snippet}
	 *   </DropdownMenuTrigger>
	 *   <DropdownMenuContent>
	 *     <DropdownMenuItem><PencilSimple aria-hidden="true" />Umbenennen</DropdownMenuItem>
	 *   </DropdownMenuContent>
	 * </DropdownMenu>
	 */
	let { open = $bindable(false), children, ...restProps }: DropdownMenuPrimitive.RootProps = $props();
</script>

<DropdownMenuPrimitive.Root bind:open {children} {...restProps} />
