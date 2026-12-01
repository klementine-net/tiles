<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * DropdownMenuShortcut: the keys for an item, at its end, as Kbd caps you put inside. The caps
	 * stand out as keys while the row is highlighted (the recess would swallow them).
	 * Visual only (hidden from assistive tech): name the shortcut on the item with
	 * `aria-keyshortcuts`.
	 *
	 * @example
	 * <DropdownMenuItem aria-keyshortcuts="Meta+D">
	 *   <CopySimple aria-hidden="true" />Duplizieren
	 *   <DropdownMenuShortcut><Kbd>⌘</Kbd><Kbd>D</Kbd></DropdownMenuShortcut>
	 * </DropdownMenuItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLSpanElement>, HTMLSpanElement> = $props();
</script>

<span
	bind:this={ref}
	data-slot="dropdown-menu-shortcut"
	aria-hidden="true"
	class={cn(
		'ms-auto flex shrink-0 items-center gap-1 ps-4',
		'in-data-highlighted:[&_[data-slot=kbd]]:[--kbd-bg:transparent] in-data-highlighted:[&_[data-slot=kbd]]:[--kbd-line:var(--line-strong)]',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</span>
