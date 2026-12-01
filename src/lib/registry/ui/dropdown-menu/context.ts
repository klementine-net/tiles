import { getContext, setContext } from 'svelte';

/**
 * A menu's size, set by the surface that holds the items (DropdownMenuContent, MenubarContent)
 * and read by every item part, heading, label, separator and sub-menu inside it, so the look has
 * one owner. `default`: 44px rows in body type. `sm`: 32px rows in tab type at regular weight,
 * 16px glyphs, radius md 14 with 4px padding (items sm 10: concentric); the words start 34px in.
 * Outside such a surface (a ContextMenu, a part rendered on its own) it is `default`.
 */
export type MenuSize = 'default' | 'sm';
type MenuContext = { readonly size: MenuSize };

const KEY = Symbol('menu-size');

export function setMenuSize(ctx: MenuContext) {
	setContext(KEY, ctx);
}

export function getMenuSize(): MenuContext {
	return getContext<MenuContext | undefined>(KEY) ?? { size: 'default' };
}
