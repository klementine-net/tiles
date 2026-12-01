<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CommandShortcut: the keys for a result, at its end, as Kbd caps you put inside; they stand
	 * out as keys while the row is highlighted. Visual only (hidden from assistive tech):
	 * name the shortcut on the item with `aria-keyshortcuts`.
	 *
	 * @example
	 * <CommandItem aria-keyshortcuts="C"><Plus aria-hidden="true" />Neuer Eintrag<CommandShortcut><Kbd>C</Kbd></CommandShortcut></CommandItem>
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
	data-slot="command-shortcut"
	aria-hidden="true"
	class={cn(
		'ms-auto flex shrink-0 items-center gap-1 ps-4',
		'in-data-selected:[&_[data-slot=kbd]]:[--kbd-bg:transparent] in-data-selected:[&_[data-slot=kbd]]:[--kbd-line:var(--line-strong)]',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</span>
