<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuSub } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuSub: a sub-menu, a ContextMenuSubTrigger and its ContextMenuSubContent. Keep it to
	 * one level.
	 *
	 * @example
	 * <ContextMenuSub>
	 *   <ContextMenuSubTrigger><ArrowBendUpRight aria-hidden="true" />Verschieben
	 * nach</ContextMenuSubTrigger>
	 *   <ContextMenuSubContent>…</ContextMenuSubContent>
	 * </ContextMenuSub>
	 */
	let {
		open = $bindable(false),
		...restProps
	}: ComponentProps<typeof DropdownMenuSub> = $props();
</script>

<DropdownMenuSub bind:open {...restProps} />
