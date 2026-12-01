<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CommandFooter: one tiny line under the results for the keys that work here, as Kbd caps with
	 * a word each („↑↓ wählen“, „↵ öffnen“, „esc schließen“). Caption type in ink 3, no rule and no
	 * fill: it whispers, the results speak. Optional; leave it out where the keys are obvious.
	 * Visual help only (aria-hidden): the keys themselves are announced by the list.
	 *
	 * @example
	 * <CommandFooter>
	 *   <span><Kbd>↑</Kbd><Kbd>↓</Kbd> wählen</span>
	 *   <span><Kbd>↵</Kbd> öffnen</span>
	 *   <span><Kbd>esc</Kbd> schließen</span>
	 * </CommandFooter>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();
</script>

<div
	bind:this={ref}
	data-slot="command-footer"
	aria-hidden="true"
	class={cn(
		'flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 pt-1 pb-2.5 text-caption text-cream-ink-3',
		'[&>*]:inline-flex [&>*]:items-center [&>*]:gap-1',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
