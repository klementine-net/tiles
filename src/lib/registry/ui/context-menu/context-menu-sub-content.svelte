<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuSubContent } from '#lib/registry/ui/dropdown-menu/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * ContextMenuSubContent: the sub-menu, the same floating surface beside its trigger (4px clear,
	 * first item level with the trigger), sized to its words. ← or Escape closes it.
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: ComponentProps<typeof DropdownMenuSubContent> = $props();
</script>

<DropdownMenuSubContent bind:ref data-slot="context-menu-sub-content" class={cn('min-w-0', className)} {...restProps} />
