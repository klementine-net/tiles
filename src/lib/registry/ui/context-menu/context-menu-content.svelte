<script lang="ts">
	import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { menuSurfaceVariants, menuViewportVariants } from '#lib/registry/ui/dropdown-menu/index.js';
	import { floatingSurface } from '#lib/registry/ui/popover/index.js';
	import { scrollFade } from '#lib/registry/ui/scroll-fade/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * ContextMenuContent: the menu, the Popover's floating surface (the surface on the float shadow, no
	 * hairline) at radius lg 16 with 6px padding, so the items inside are md 14 (concentric). Its
	 * top-left corner sits at the pointer, as in the system's menus (`side="bottom"`,
	 * `align="start"`), so where the screen is too narrow on the right (a long press in the middle
	 * of a phone) it slides left to stay 8px inside the edge (`collisionPadding`), and flips up
	 * when there is no room below. It is as wide as its longest item (no minimum, no fixed panel)
	 * and scrolls when the screen is short; then the edge with more items beyond it fades out over
	 * 24px (the theme's `scroll-fade-y`, on a viewport inside the surface: `class` and `ref` stay on
	 * the surface), and the arrow keys keep the highlighted item and its ring clear of the fade.
	 *
	 * Motion: it grows out of the pointer (from 97%, origin at the corner bits-ui places there)
	 * while it fades in, quick 140ms on settle; it leaves as a press-length fade. Reduced motion:
	 * the fade only. Moving between items never animates.
	 *
	 * It renders in a portal on `<body>`. Inside a subtree that forces a theme or a density, pass
	 * `portalProps={{ disabled: true }}` so it keeps that subtree's tokens.
	 */
	let {
		ref = $bindable(null),
		class: className,
		side = 'bottom',
		align = 'start',
		collisionPadding = 8,
		portalProps,
		children,
		...restProps
	}: ContextMenuPrimitive.ContentProps & {
		/** Where the menu renders (bits-ui Portal: `to`, `disabled`). */
		portalProps?: Omit<ComponentProps<typeof ContextMenuPrimitive.Portal>, 'children'>;
	} = $props();
</script>

<ContextMenuPrimitive.Portal {...portalProps}>
	<ContextMenuPrimitive.Content
		bind:ref
		data-slot="context-menu-content"
		{side}
		{align}
		{collisionPadding}
		class={cn(
			floatingSurface,
			'max-w-[calc(100vw-calc(var(--spacing)*8))]',
			menuSurfaceVariants(),
			'max-h-(--bits-context-menu-content-available-height) origin-(--bits-context-menu-content-transform-origin)',
			className
		)}
		{...restProps}
	>
		<div data-slot="context-menu-viewport" class={menuViewportVariants()} {@attach scrollFade()}>
			{@render children?.()}
		</div>
	</ContextMenuPrimitive.Content>
</ContextMenuPrimitive.Portal>
