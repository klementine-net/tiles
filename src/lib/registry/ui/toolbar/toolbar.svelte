<script lang="ts">
	import { Toolbar as ToolbarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { setToolbar } from './context.js';

	/**
	 * Toolbar: a set of mixed controls (toggles, buttons, links) in one bar with one tab stop
	 * (bits-ui Toolbar, role=toolbar). Tab enters the bar on one item; the arrow keys move across
	 * every item, groups and buttons alike (`loop`, on by default); Home and End jump to the ends.
	 *
	 * The bar is the flat surface with its fine line (a set of tools, so nothing in it stands up
	 * but the picked segment's key in a segmented group). It is a capsule because its items are pills: 36px items in
	 * 4px of padding make a 44px bar, so its radius (22) is the items' (18) plus the padding.
	 * `orientation` horizontal (default) or vertical (a column; the arrows go up and down and the
	 * separators turn), also set as `aria-orientation`, so a screen reader names the right keys. Compact on a desktop by the fine density, no prop needed.
	 *
	 * Name the bar with `aria-label` (or `aria-labelledby`). Parts: ToolbarGroup (toggles, one or
	 * several), ToolbarGroupItem, ToolbarButton, ToolbarLink, ToolbarSeparator.
	 *
	 * Not for: keys of one action family joined into one bar (ButtonGroup), or a standalone choice
	 * among a few options (ToggleGroup, Tabs mode=radio).
	 *
	 * @example
	 * <Toolbar aria-label="Textformat">
	 *   <ToolbarGroup type="multiple" size="icon" bind:value={format}>
	 *     <ToolbarGroupItem value="bold" aria-label="Fett"><TextB aria-hidden="true" /></ToolbarGroupItem>
	 *   </ToolbarGroup>
	 *   <ToolbarSeparator />
	 *   <ToolbarButton><Sparkle aria-hidden="true" />Klementine fragen</ToolbarButton>
	 * </Toolbar>
	 */
	let {
		ref = $bindable(null),
		class: className,
		orientation = 'horizontal',
		...restProps
	}: ToolbarPrimitive.RootProps = $props();

	setToolbar({
		get orientation() {
			return orientation;
		}
	});
</script>

<ToolbarPrimitive.Root
	bind:ref
	data-slot="toolbar"
	{orientation}
	aria-orientation={orientation}
	class={cn(
		'group/toolbar inline-flex w-fit items-center gap-1 rounded-full bg-card p-1 text-cream-ink shadow-line',
		'data-[orientation=vertical]:flex-col',
		className
	)}
	{...restProps}
/>
