<script lang="ts">
	import { onMount } from 'svelte';
	import ArrowUUpLeft from 'phosphor-svelte/lib/ArrowUUpLeft';
	import ArrowUUpRight from 'phosphor-svelte/lib/ArrowUUpRight';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import TextAlignCenter from 'phosphor-svelte/lib/TextAlignCenter';
	import TextAlignLeft from 'phosphor-svelte/lib/TextAlignLeft';
	import TextAlignRight from 'phosphor-svelte/lib/TextAlignRight';
	import TextB from 'phosphor-svelte/lib/TextB';
	import TextItalic from 'phosphor-svelte/lib/TextItalic';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		Toolbar,
		ToolbarButton,
		ToolbarGroup,
		ToolbarGroupItem,
		ToolbarSeparator
	} from '#lib/registry/ui/toolbar/index.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import { isMac } from '#lib/shell/shortcuts.svelte.js';
	import {
		ALIGNS,
		NUMBER_FORMATS,
		type Align,
		type Editor,
		type NumberFormat
	} from '@klementine/svelte-sheet';
	import ToolHint from '../../components/tool-hint.svelte';
	import KindTools from './kind-tools.svelte';
	import RowsTools from './rows-tools.svelte';

	/**
	 * The sheet's tools: undo and redo, then how the selected cells are shown (bold, italic,
	 * alignment, number format, decimal places), then which kind of cell they are
	 * (`kind-tools.svelte`), then the menu that puts rows and columns in and takes them out
	 * (`rows-tools.svelte`). Each acts on the whole selection and reads its state from the
	 * selected cell. A press on a tool leaves the keys with the grid (the view around this keeps
	 * the press from taking the focus); after a menu closes or a field is left, `onleave` hands
	 * them back.
	 */
	let {
		editor,
		onleave,
		oncomment
	}: {
		editor: Editor;
		onleave: () => void;
		/** Opens the comments on the field for a new one, about the selected cells. */
		oncomment: () => void;
	} = $props();

	let mod = $state('Ctrl');
	onMount(() => {
		if (isMac()) mod = '⌘';
	});

	const anchor = $derived(editor.anchor.get());
	const style = $derived(editor.styleOf(anchor.row, anchor.col));
	const marks = $derived([...(style?.bold ? ['bold'] : []), ...(style?.italic ? ['italic'] : [])]);
	const format = $derived<NumberFormat>(style?.format ?? 'auto');

	const FORMAT_NAMES: Record<NumberFormat, () => string> = {
		auto: m.sheet_format_auto,
		number: m.sheet_format_number,
		percent: m.sheet_format_percent,
		eur: m.sheet_format_eur,
		usd: m.sheet_format_usd
	};
	const ALIGN_NAMES: Record<Align, () => string> = {
		left: m.sheet_align_left,
		center: m.sheet_align_center,
		right: m.sheet_align_right
	};

	/** The marks group says which marks are on; whatever differs from before is switched. */
	function setMarks(next: string[]) {
		for (const key of ['bold', 'italic'] as const) {
			if (next.includes(key) !== marks.includes(key)) editor.toggle(key);
		}
	}
</script>

<TooltipProvider>
	<!-- Flat in the tile's head: the set of tools on the view's own ground, no capsule around it. -->
	<Toolbar aria-label={m.sheet_toolbar_label()} class="rounded-none bg-transparent p-0 shadow-none">
		<ToolHint label={m.action_undo()} shortcut="{mod} Z">
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={m.action_undo()}
					disabled={!editor.history.canUndo.get()}
					onclick={() => editor.undo()}
				>
					<ArrowUUpLeft aria-hidden="true" />
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolHint label={m.action_redo()} shortcut="{mod} Y">
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={m.action_redo()}
					disabled={!editor.history.canRedo.get()}
					onclick={() => editor.redo()}
				>
					<ArrowUUpRight aria-hidden="true" />
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolbarSeparator />
		<ToolbarGroup
			type="multiple"
			size="icon"
			aria-label={m.sheet_marks_label()}
			bind:value={() => marks, setMarks}
		>
			<ToolHint label={m.sheet_bold()} shortcut="{mod} B">
				{#snippet control(props)}
					<ToolbarGroupItem {...props} value="bold" aria-label={m.sheet_bold()}>
						<TextB aria-hidden="true" />
					</ToolbarGroupItem>
				{/snippet}
			</ToolHint>
			<ToolHint label={m.sheet_italic()} shortcut="{mod} I">
				{#snippet control(props)}
					<ToolbarGroupItem {...props} value="italic" aria-label={m.sheet_italic()}>
						<TextItalic aria-hidden="true" />
					</ToolbarGroupItem>
				{/snippet}
			</ToolHint>
		</ToolbarGroup>
		<ToolbarSeparator />
		<ToolbarGroup
			type="single"
			size="icon"
			aria-label={m.sheet_align_label()}
			bind:value={
				() => style?.align ?? '',
				(next) => editor.setStyle({ align: next ? (next as Align) : null })
			}
		>
			{#each ALIGNS as align (align)}
				<ToolHint label={ALIGN_NAMES[align]()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value={align} aria-label={ALIGN_NAMES[align]()}>
							{#if align === 'left'}<TextAlignLeft aria-hidden="true" />
							{:else if align === 'center'}<TextAlignCenter aria-hidden="true" />
							{:else}<TextAlignRight aria-hidden="true" />{/if}
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
			{/each}
		</ToolbarGroup>
		<ToolbarSeparator />
		<DropdownMenu>
			<DropdownMenuTrigger>
				{#snippet child({ props })}
					<ToolbarButton {...props} aria-label="{m.sheet_format_label()}: {FORMAT_NAMES[format]()}">
						{FORMAT_NAMES[format]()}
						<CaretDown aria-hidden="true" class="size-3" />
					</ToolbarButton>
				{/snippet}
			</DropdownMenuTrigger>
			<DropdownMenuContent
				side="bottom"
				align="start"
				onCloseAutoFocus={(event: Event) => {
					// The keys go back to the grid, not to the menu's button.
					event.preventDefault();
					onleave();
				}}
			>
				<DropdownMenuRadioGroup
					value={format}
					onValueChange={(next) =>
						editor.setStyle({
							format: next === 'auto' ? null : (next as NumberFormat),
							decimals: null
						})}
				>
					{#each NUMBER_FORMATS as name (name)}
						<DropdownMenuRadioItem value={name}>{FORMAT_NAMES[name]()}</DropdownMenuRadioItem>
					{/each}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
		<ToolHint label={m.sheet_decimals_less()}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={m.sheet_decimals_less()}
					onclick={() => editor.changeDecimals(-1)}
				>
					<span class="digits" aria-hidden="true">.0</span>
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolHint label={m.sheet_decimals_more()}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={m.sheet_decimals_more()}
					onclick={() => editor.changeDecimals(1)}
				>
					<span class="digits" aria-hidden="true">.00</span>
				</ToolbarButton>
			{/snippet}
		</ToolHint>
		<ToolbarSeparator />
		<KindTools {editor} {onleave} />
		<ToolbarSeparator />
		<RowsTools {editor} {onleave} />
		<ToolbarSeparator />
		<!-- a comment on the selected cells -->
		<ToolHint label={m.action_add_note()}>
			{#snippet control(props)}
				<ToolbarButton
					{...props}
					size="icon"
					aria-label={m.action_add_note()}
					aria-haspopup="dialog"
					onclick={oncomment}
				>
					<ChatCircleText aria-hidden="true" />
				</ToolbarButton>
			{/snippet}
		</ToolHint>
	</Toolbar>
</TooltipProvider>

<style>
	.digits {
		font-size: 12px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
	}
</style>
