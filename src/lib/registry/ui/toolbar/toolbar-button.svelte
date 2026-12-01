<script lang="ts">
	import { Toolbar as ToolbarPrimitive } from 'bits-ui';
	import type { ToggleSize } from '#lib/registry/ui/toggle/index.js';
	import { cn } from '#lib/utils.js';
	import { toolbarButtonClass } from './variants.js';

	/**
	 * ToolbarButton: an action in the bar (bits-ui Toolbar.Button), a quiet button in the bar's one
	 * geometry: bare until hovered, a light recess on hover, dipping to 97% when pressed.
	 * `size` `default` (a 36px pill: a glyph and a word, in full ink) or `icon` (a 36px circle, ink
	 * 2; give it an `aria-label`). Both 44px to touch. It takes part in the bar's arrow keys.
	 *
	 * @example
	 * <ToolbarButton><Sparkle aria-hidden="true" />Klementine fragen</ToolbarButton>
	 * <ToolbarButton size="icon" aria-label="Klementine fragen"><Sparkle aria-hidden="true" /></ToolbarButton>
	 */
	let {
		ref = $bindable(null),
		class: className,
		size = 'default',
		...restProps
	}: ToolbarPrimitive.ButtonProps & { size?: ToggleSize } = $props();
</script>

<ToolbarPrimitive.Button
	bind:ref
	data-slot="toolbar-button"
	data-size={size}
	class={cn(toolbarButtonClass(size), className)}
	{...restProps}
/>
