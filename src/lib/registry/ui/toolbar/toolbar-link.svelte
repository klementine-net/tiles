<script lang="ts">
	import { Toolbar as ToolbarPrimitive } from 'bits-ui';
	import type { ToggleSize } from '#lib/registry/ui/toggle/index.js';
	import { cn } from '#lib/utils.js';
	import { toolbarLinkClass } from './variants.js';

	/**
	 * ToolbarLink: a link in the bar (bits-ui Toolbar.Link), drawn as a ToolbarButton is, for a
	 * place rather than an action („Hilfe“, „Verlauf“). `size` `default` (a word, optionally with
	 * a glyph) or `icon` (give it an `aria-label`). To switch it off, pass `aria-disabled="true"`
	 * and leave out `href`.
	 *
	 * @example
	 * <ToolbarLink href="/hilfe/format"><Question aria-hidden="true" />Hilfe</ToolbarLink>
	 */
	let {
		ref = $bindable(null),
		class: className,
		size = 'default',
		...restProps
	}: ToolbarPrimitive.LinkProps & { size?: ToggleSize } = $props();
</script>

<ToolbarPrimitive.Link
	bind:ref
	data-slot="toolbar-link"
	data-size={size}
	class={cn(toolbarLinkClass(size), className)}
	{...restProps}
/>
