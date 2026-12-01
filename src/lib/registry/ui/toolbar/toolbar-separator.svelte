<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { Separator } from '#lib/registry/ui/separator/index.js';
	import { cn } from '#lib/utils.js';
	import { getToolbar } from './context.js';

	/**
	 * ToolbarSeparator: the thin rule between the groups of a bar, our Separator turned across the
	 * bar (vertical in a horizontal bar, horizontal in a vertical one). Short and centred, 20px,
	 * not edge to edge, so it parts the groups without cutting the bar; 4px of air on each side on
	 * top of the bar's gap. Decorative (the groups carry the structure).
	 *
	 * @example
	 * <ToolbarSeparator />
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: Omit<ComponentProps<typeof Separator>, 'orientation' | 'children'> = $props();

	const toolbar = getToolbar('ToolbarSeparator');
</script>

<Separator
	bind:ref
	data-slot="toolbar-separator"
	orientation={toolbar.orientation === 'horizontal' ? 'vertical' : 'horizontal'}
	class={cn(
		'data-[orientation=vertical]:mx-1 data-[orientation=vertical]:h-5 data-[orientation=vertical]:self-center',
		'data-[orientation=horizontal]:my-1 data-[orientation=horizontal]:w-5 data-[orientation=horizontal]:self-center',
		className
	)}
	{...restProps}
/>
