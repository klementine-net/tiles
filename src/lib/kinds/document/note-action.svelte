<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Tooltip, TooltipContent, TooltipTrigger } from '#lib/registry/ui/tooltip/index.js';

	/**
	 * One of a note's actions (reply, resolve, edit, delete): a quiet icon in a set, named by a
	 * tooltip for the pointer and by its label for everyone.
	 */
	let {
		label,
		disabled = false,
		onclick,
		children
	}: { label: string; disabled?: boolean; onclick: () => void; children: Snippet } = $props();
</script>

<Tooltip>
	<TooltipTrigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="quiet"
				size="icon-sm"
				class="size-7 text-cream-ink-3 hover:text-cream-ink"
				aria-label={label}
				{disabled}
				onclick={(e: MouseEvent) => {
					e.stopPropagation();
					onclick();
				}}>{@render children()}</Button
			>
		{/snippet}
	</TooltipTrigger>
	<TooltipContent>{label}</TooltipContent>
</Tooltip>
