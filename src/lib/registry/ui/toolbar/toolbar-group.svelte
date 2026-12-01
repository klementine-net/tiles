<script lang="ts">
	import { Toolbar as ToolbarPrimitive } from 'bits-ui';
	import type { ToggleSize } from '#lib/registry/ui/toggle/index.js';
	import { cn } from '#lib/utils.js';
	import { setToolbarGroup, type ToolbarGroupVariant } from './context.js';
	import { toolbarSegmentedGroupClass } from './variants.js';

	/**
	 * ToolbarGroup: toggles of the bar that belong together (bits-ui Toolbar.Group).
	 * `type="multiple"` for formats that combine (bold, italic: pressed buttons) or `type="single"`
	 * for one of a few (alignment: radios to assistive tech; pressing the picked one again clears
	 * it). `bind:value` is a string array or a string. `disabled` switches off every item (each
	 * fades itself; the group adds no fade of its own, or it would double). Its items sit 2px
	 * apart, closer than the groups, so a group reads as one; the arrows still cross the whole bar.
	 *
	 * `variant`: `default` (bare toggles that press into the cream recess, for formats that
	 * combine) or `segmented` (for `type="single"`: the group becomes a recessed track and the
	 * picked item the key, as Tabs' segmented control, so „one of these“ reads at a
	 * glance; it fits the bar without growing it). The arrows and the single tab stop are the bar's
	 * as ever.
	 *
	 * `size` reaches every item: `default` (a 36px pill for a word) or `icon` (a 36px circle for a
	 * glyph; give each item an `aria-label`). Name a group with `aria-label` where the glyphs alone
	 * do not tell it („Ausrichtung“).
	 *
	 * @example
	 * <ToolbarGroup type="single" variant="segmented" size="icon" bind:value={ausrichtung} aria-label="Ausrichtung">
	 *   <ToolbarGroupItem value="left" aria-label="Linksbündig"><TextAlignLeft aria-hidden="true" /></ToolbarGroupItem>
	 * </ToolbarGroup>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		size = 'default',
		variant = 'default',
		...restProps
	}: ToolbarPrimitive.GroupProps & { size?: ToggleSize; variant?: ToolbarGroupVariant } = $props();

	setToolbarGroup({
		get size() {
			return size;
		},
		get variant() {
			return variant;
		}
	});
</script>

<ToolbarPrimitive.Group
	bind:ref
	bind:value={value as never}
	data-slot="toolbar-group"
	data-size={size}
	data-variant={variant}
	class={cn(
		'flex items-center gap-0.5 group-data-[orientation=vertical]/toolbar:flex-col',
		variant === 'segmented' && toolbarSegmentedGroupClass,
		className
	)}
	{...restProps}
/>
