<script lang="ts">
	import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';

	/**
	 * ContextMenu: the actions for one thing, opened where the pointer is: a right-click (or a
	 * two-finger click) on the ContextMenuTrigger, a long press (700ms) on touch. bits-ui
	 * ContextMenu: ↑ / ↓ move, Enter or Space choose, → / ← open and close a sub-menu, typing jumps
	 * to an item, Escape closes. Holds `open`; renders nothing itself.
	 *
	 * The items are the DropdownMenu's own (one owner of the row, the marks, the shortcut caps), so
	 * a context menu and the entry's „…“ menu look the same. A context menu is a shortcut, never the
	 * only way: every action in it must also be reachable from a visible control (the „…“
	 * DropdownMenu, a button): the trigger takes no focus of its own, and nobody discovers a long
	 * press.
	 *
	 * @example
	 * <ContextMenu>
	 *   <ContextMenuTrigger>{#snippet child({ props })}<Card
	 * {...props}>…</Card>{/snippet}</ContextMenuTrigger>
	 *   <ContextMenuContent>
	 *     <ContextMenuItem><ArrowSquareOut aria-hidden="true" />Eintrag öffnen</ContextMenuItem>
	 *   </ContextMenuContent>
	 * </ContextMenu>
	 */
	let { open = $bindable(false), children, ...restProps }: ContextMenuPrimitive.RootProps = $props();
</script>

<ContextMenuPrimitive.Root bind:open {children} {...restProps} />
