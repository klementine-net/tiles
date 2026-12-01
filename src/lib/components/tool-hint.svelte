<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Kbd } from '#lib/registry/ui/kbd/index.js';
	import { Tooltip, TooltipContent, TooltipTrigger } from '#lib/registry/ui/tooltip/index.js';

	/**
	 * The name of an icon-only control, with the key that does the same, as the design system's
	 * Tooltip. The control is the `control` snippet; spread its props on it. The name shows under
	 * the control unless `side` says otherwise. Needs a TooltipProvider above.
	 *
	 * @example
	 * <ToolHint label="Bold" shortcut="Ctrl B">
	 *   {#snippet control(props)}<ToolbarButton {...props} size="icon" aria-label="Bold">…</ToolbarButton>{/snippet}
	 * </ToolHint>
	 */
	let {
		label,
		shortcut,
		side = 'bottom',
		control
	}: {
		label: string;
		shortcut?: string;
		side?: 'top' | 'right' | 'bottom' | 'left';
		control: Snippet<[Record<string, unknown>]>;
	} = $props();
</script>

<Tooltip>
	<TooltipTrigger>
		{#snippet child({ props })}{@render control(props)}{/snippet}
	</TooltipTrigger>
	<TooltipContent {side} class="flex items-center gap-2">
		{label}
		{#if shortcut}<Kbd>{shortcut}</Kbd>{/if}
	</TooltipContent>
</Tooltip>
