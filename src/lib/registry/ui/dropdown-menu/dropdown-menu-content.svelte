<script lang="ts" module>
	import { tv } from '#lib/utils.js';

	/*
	 * The menu's padding and corner per size on a surface that scrolls itself (MenubarContent), so
	 * the items inside stay concentric: default radius lg 16 with 6px padding around sm 10 items;
	 * sm radius md 14 with 4px padding around sm 10 items.
	 */
	export const menuContentVariants = tv({
		variants: {
			size: {
				default: 'p-1.5 scroll-py-1.5',
				sm: 'rounded-md p-1 scroll-py-1'
			}
		},
		defaultVariants: { size: 'default' }
	});

	/*
	 * The same split in two, for a menu that fades its scrolling edges (DropdownMenuContent and
	 * SubContent, ContextMenuContent): the surface keeps the corner and the float shadow and clips,
	 * the viewport inside scrolls, with the padding and the theme's scroll fade. The fade is a mask,
	 * and a mask on the surface would fade its background and cut off its shadow.
	 */
	export const menuSurfaceVariants = tv({
		base: 'flex flex-col overflow-hidden',
		variants: {
			size: {
				default: '',
				sm: 'rounded-md'
			}
		},
		defaultVariants: { size: 'default' }
	});
	export const menuViewportVariants = tv({
		base: 'scroll-fade-y min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain',
		variants: {
			size: {
				default: 'p-1.5',
				sm: 'p-1'
			}
		},
		defaultVariants: { size: 'default' }
	});
</script>

<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { floatingSurface } from '#lib/registry/ui/popover/index.js';
	import { scrollFade } from '#lib/registry/ui/scroll-fade/index.js';
	import { cn } from '#lib/utils.js';
	import { setMenuSize, type MenuSize } from './context.js';

	/**
	 * DropdownMenuContent: the menu, the Popover's floating surface (the card on the float shadow)
	 * at radius lg 16 with 6px padding, so the items inside are sm 10 (concentric). At
	 * least 160px wide, 6px from the trigger, start-aligned below it; it scrolls when the screen is
	 * short, and then the edge with more items beyond it fades out over 24px (the theme's
	 * `scroll-fade-y`, on a viewport inside the surface: `class` and `ref` stay on the surface); the
	 * arrow keys keep the highlighted item and its ring clear of the fade.
	 *
	 * `size`: `default` (tight 32px rows in body type; 44px on a coarse pointer) or `sm`, the
	 * compact menu of a desktop app or a small trigger (a breadcrumb's hidden steps): radius md 14
	 * with 4px padding, 4px from the trigger, 28px rows in tab type at regular weight with 16px
	 * glyphs; every part inside
	 * (items, marks, headings, labels, separators, a sub-menu) follows it. The Menubar's `sm` is
	 * this one.
	 *
	 * Motion: it grows out of the trigger (from 97%, origin at the trigger) while it fades in, quick
	 * 140ms on settle; it leaves as a press-length fade. Reduced motion: the fade only. Moving
	 * between items never animates: the highlight is where the key or pointer is, at once.
	 *
	 * It renders in a portal on `<body>`. Inside a subtree that forces a theme or a density, pass
	 * `portalProps={{ disabled: true }}` so it keeps that subtree's tokens.
	 */
	let {
		ref = $bindable(null),
		class: className,
		size = 'default',
		sideOffset,
		align = 'start',
		portalProps,
		children,
		...restProps
	}: DropdownMenuPrimitive.ContentProps & {
		/** `default`, or `sm` for the compact menu (smaller rows, padding and corner). */
		size?: MenuSize;
		/** Where the menu renders (bits-ui Portal: `to`, `disabled`). */
		portalProps?: Omit<ComponentProps<typeof DropdownMenuPrimitive.Portal>, 'children'>;
	} = $props();

	setMenuSize({
		get size() {
			return size;
		}
	});
</script>

<DropdownMenuPrimitive.Portal {...portalProps}>
	<DropdownMenuPrimitive.Content
		bind:ref
		data-slot="dropdown-menu-content"
		data-size={size}
		sideOffset={sideOffset ?? (size === 'sm' ? 4 : 6)}
		{align}
		class={cn(
			floatingSurface,
			'min-w-40 max-w-[calc(100vw-calc(var(--spacing)*8))]',
			menuSurfaceVariants({ size }),
			'max-h-(--bits-dropdown-menu-content-available-height) origin-(--bits-dropdown-menu-content-transform-origin)',
			className
		)}
		{...restProps}
	>
		<div data-slot="dropdown-menu-viewport" class={menuViewportVariants({ size })} {@attach scrollFade()}>
			{@render children?.()}
		</div>
	</DropdownMenuPrimitive.Content>
</DropdownMenuPrimitive.Portal>
