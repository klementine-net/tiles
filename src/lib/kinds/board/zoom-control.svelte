<script lang="ts">
	import CornersOut from 'phosphor-svelte/lib/CornersOut';
	import Minus from 'phosphor-svelte/lib/Minus';
	import Plus from 'phosphor-svelte/lib/Plus';
	import type { Editor } from '@klementine/svelte-draw';
	import { Toolbar, ToolbarButton } from '#lib/registry/ui/toolbar/index.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import { cn } from '#lib/utils.js';
	import ToolHint from '../../components/tool-hint.svelte';
	import type { BoardLabels } from './labels.js';

	/**
	 * The board's zoom, at the end of its tool row: out, the zoom in percent (press it to go
	 * back to 100%), in, and show everything.
	 *
	 * @example
	 * <ZoomControl {editor} {labels} class="ms-auto" />
	 */
	let {
		editor,
		labels,
		class: className
	}: { editor: Editor; labels: BoardLabels; class?: string } = $props();

	const percent = $derived(Math.round(editor.camera.get().z * 100));
</script>

<TooltipProvider>
	<!-- flat, as every tool of a tile stands on its ground -->
	<Toolbar
		aria-label={labels.zoom}
		class={cn('rounded-none bg-transparent p-0 shadow-none', className)}
	>
		<ToolHint label={labels.zoomOut}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={labels.zoomOut}
					onclick={() => editor.zoomOut()}
				>
					<Minus aria-hidden="true" />
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolHint label={labels.zoomReset}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					aria-label="{percent}%, {labels.zoomReset}"
					class="w-16 justify-center tabular-nums"
					onclick={() => editor.resetZoom()}
				>
					{percent}%
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolHint label={labels.zoomIn}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={labels.zoomIn}
					onclick={() => editor.zoomIn()}
				>
					<Plus aria-hidden="true" />
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolHint label={labels.zoomFit}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={labels.zoomFit}
					onclick={() => editor.zoomToFit()}
				>
					<CornersOut aria-hidden="true" />
				</ToolbarButton>
			{/snippet}
		</ToolHint>
	</Toolbar>
</TooltipProvider>
