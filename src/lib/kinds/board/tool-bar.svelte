<script lang="ts">
	import ArrowUUpLeft from 'phosphor-svelte/lib/ArrowUUpLeft';
	import ArrowUUpRight from 'phosphor-svelte/lib/ArrowUUpRight';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import {
		DEFAULT_STYLE,
		type DrawSveltePlugin,
		type Editor,
		type ToolbarItem
	} from '@klementine/svelte-draw';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuShortcut,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { Kbd } from '#lib/registry/ui/kbd/index.js';
	import { Popover, PopoverContent, PopoverTrigger } from '#lib/registry/ui/popover/index.js';
	import {
		Toolbar,
		ToolbarButton,
		ToolbarGroup,
		ToolbarGroupItem,
		ToolbarSeparator
	} from '#lib/registry/ui/toolbar/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import ToolHint from '../../components/tool-hint.svelte';
	import type { BoardLabels } from './labels.js';
	import StylePanel from './style-panel.svelte';
	import Swatch from './swatch.svelte';
	import ZoomControl from './zoom-control.svelte';

	/**
	 * A board's tools, flat in the tile's head and always there (tools belong
	 * in a flat header, never in bars that float over the canvas): the tools of every plugin,
	 * undo and redo, the look of what is selected (or of the next shape) behind one key, and at
	 * the end the zoom. The picked tool is the editor's; picking here and pressing a tool's key
	 * are the same thing.
	 *
	 * It is given to the Canvas as its child: the keys pressed while one of these has the focus
	 * still reach the canvas (undo, delete, a tool's letter), and the look's panel finds the
	 * engine's colours, which the canvas's root names. The engine brings a canvas and no
	 * controls: this row, the style panel, the zoom and the right-click menu are the board's own
	 * (this folder), on this app's parts.
	 */
	let {
		editor,
		plugins,
		labels,
		oncomment,
		placing = false
	}: {
		editor: Editor;
		plugins: DrawSveltePlugin[];
		labels: BoardLabels;
		/**
		 * A comment is asked for: on the picked shape, else the board; the next press on the
		 * canvas says where it goes instead (the key again: no longer).
		 */
		oncomment: () => void;
		/** A place for a comment is being chosen on the canvas. */
		placing?: boolean;
	} = $props();

	const FLAT = 'rounded-none bg-transparent p-0 shadow-none';

	const items = $derived(plugins.flatMap((plugin) => plugin.toolbar ?? []));
	const actions = $derived(plugins.flatMap((plugin) => plugin.actions ?? []));

	// One place in the row per tool, or per group of tools (at the group's first tool).
	const places = $derived.by(() => {
		const out: { key: string; group?: string; items: ToolbarItem[] }[] = [];
		for (const item of items) {
			const place = item.group ? out.find((p) => p.group === item.group) : undefined;
			if (place) place.items.push(item);
			else out.push({ key: item.group ?? item.tool, group: item.group, items: [item] });
		}
		return out;
	});

	// The tool a group shows: the one picked from it last (its first, until one is picked).
	// Worked out with the picked tool, in the same render, so a key that picks a tool of a group
	// shows it in the row at once. `memory` only records what was picked; it shows nothing itself.
	const memory: Record<string, string> = {};
	const lastPicked = $derived.by(() => {
		const active = items.find((item) => item.tool === editor.tool);
		if (active?.group) memory[active.group] = active.tool;
		return { ...memory };
	});
	const shown = (place: { group?: string; items: ToolbarItem[] }) =>
		place.items.find((item) => item.tool === lastPicked[place.group ?? '']) ?? place.items[0];

	// The look: what is in a selected group speaks for the group, the first selected shape for
	// the selection; with nothing selected, the next shape's look.
	const selected = $derived(editor.getLeaves(editor.getSelectedShapes()));
	const look = $derived({ ...DEFAULT_STYLE, ...(selected[0]?.style ?? editor.style.get()) });
	// A selection of kinds without a look (a frame) has nothing to set: the key rests.
	const styleable = $derived(
		selected.length === 0 || selected.some((shape) => editor.util(shape.kind).styles.length > 0)
	);
	let styling = $state(false);
</script>

<TooltipProvider>
	<Popover bind:open={() => styling && styleable, (open) => (styling = open)}>
		<div class="tools">
			<Toolbar aria-label={labels.tools} class={FLAT}>
				<ToolbarGroup
					type="single"
					size="icon"
					aria-label={labels.tools}
					bind:value={
						() => editor.tool,
						(tool) => {
							// Pressing the picked tool again keeps it: there is always a tool.
							if (tool) editor.setTool(tool);
						}
					}
				>
					{#each places as place (place.key)}
						{@const item = shown(place)}
						<ToolHint label={item.label} shortcut={item.shortcut}>
							{#snippet control(props)}
								<ToolbarGroupItem
									{...props}
									value={item.tool}
									aria-label={item.label}
									aria-keyshortcuts={item.shortcut}
								>
									<item.icon aria-hidden="true" />
								</ToolbarGroupItem>
							{/snippet}
						</ToolHint>
						{#if place.items.length > 1}
							<!-- the group's other tools, under its key -->
							<DropdownMenu>
								<DropdownMenuTrigger>
									{#snippet child({ props })}
										<ToolbarButton
											{...props}
											size="icon"
											class="-ms-1.5 w-5"
											aria-label={labels.groups[place.group ?? ''] ?? place.group}
										>
											<CaretDown aria-hidden="true" class="size-3" />
										</ToolbarButton>
									{/snippet}
								</DropdownMenuTrigger>
								<DropdownMenuContent side="bottom" align="center">
									<DropdownMenuRadioGroup
										value={editor.tool}
										onValueChange={(tool) => editor.setTool(tool)}
									>
										{#each place.items as option (option.tool)}
											<DropdownMenuRadioItem
												value={option.tool}
												aria-keyshortcuts={option.shortcut}
											>
												<option.icon aria-hidden="true" />{option.label}
												{#if option.shortcut}
													<DropdownMenuShortcut><Kbd>{option.shortcut}</Kbd></DropdownMenuShortcut>
												{/if}
											</DropdownMenuRadioItem>
										{/each}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						{/if}
					{/each}
				</ToolbarGroup>
				{#each actions as action (action.id)}
					<ToolHint label={action.label}>
						{#snippet control(props)}
							<ToolbarButton
								{...props}
								size="icon"
								aria-label={action.label}
								onclick={() => action.run(editor)}
							>
								<action.icon aria-hidden="true" />
							</ToolbarButton>
						{/snippet}
					</ToolHint>
				{/each}
				<ToolbarSeparator />
				<ToolHint label={labels.undo}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={labels.undo}
							disabled={!editor.history.canUndo.get()}
							onclick={() => editor.undo()}
						>
							<ArrowUUpLeft aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				<ToolHint label={labels.redo}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={labels.redo}
							disabled={!editor.history.canRedo.get()}
							onclick={() => editor.redo()}
						>
							<ArrowUUpRight aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				<ToolbarSeparator />
				<!-- the look: one key that shows the colour in use and opens its panel under it -->
				<PopoverTrigger>
					{#snippet child({ props })}
						<ToolbarButton {...props} disabled={!styleable}>
							<Swatch color={look.color} />
							{labels.style}
							<CaretDown aria-hidden="true" class="size-3" />
						</ToolbarButton>
					{/snippet}
				</PopoverTrigger>
				<ToolbarSeparator />
				<!-- a comment: on the picked shape or the board, or where the canvas is pressed next -->
				<ToolHint label={m.action_add_note()}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={m.action_add_note()}
							aria-pressed={placing}
							data-state={placing ? 'on' : 'off'}
							onclick={oncomment}
						>
							<ChatCircleText aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
			</Toolbar>
			<ZoomControl {editor} {labels} class="ms-auto" />
		</div>
		<!-- The panel stays inside the canvas's root (no portal): the engine's colours are named
		     there, and the keys pressed in it still reach the canvas. It brings its own surface,
		     so the popover around it has none (its padding is a token the class merge does not
		     know as padding, hence the `!`). -->
		<PopoverContent
			side="bottom"
			align="start"
			aria-label={labels.style}
			portalProps={{ disabled: true }}
			class="w-auto bg-transparent p-0! shadow-none"
		>
			<StylePanel {editor} {labels} />
		</PopoverContent>
	</Popover>
</TooltipProvider>

<style>
	/* The tile's head: its tools, flat on the view's ground, the first row of the canvas's root
	   (view.svelte lays the root out in rows), with room at its start for the key that shows a
	   hidden rail. */
	.tools {
		grid-row: 1;
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		padding: 4px 12px 4px calc(12px + var(--screen-lead, 0px));
		overflow-x: auto;
	}
</style>
