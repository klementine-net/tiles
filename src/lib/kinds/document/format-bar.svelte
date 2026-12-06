<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import Code from 'phosphor-svelte/lib/Code';
	import Image from 'phosphor-svelte/lib/Image';
	import ListBullets from 'phosphor-svelte/lib/ListBullets';
	import ListChecks from 'phosphor-svelte/lib/ListChecks';
	import ListNumbers from 'phosphor-svelte/lib/ListNumbers';
	import TextB from 'phosphor-svelte/lib/TextB';
	import TextItalic from 'phosphor-svelte/lib/TextItalic';
	import TextStrikethrough from 'phosphor-svelte/lib/TextStrikethrough';
	import { m } from '#lib/paraglide/messages.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import {
		formatActive,
		setBlock,
		toggleFormat,
		type EditorFormat,
		type EditorTextBlock
	} from '#lib/registry/ui/editor/blocks.js';
	import {
		Toolbar,
		ToolbarButton,
		ToolbarGroup,
		ToolbarGroupItem,
		ToolbarSeparator
	} from '#lib/registry/ui/toolbar/index.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import LinkTool from '../../components/link-tool.svelte';
	import ToolHint from '../../components/tool-hint.svelte';

	/**
	 * A document's tools, flat in the tile's head and always there (tools
	 * belong in a flat header, not in a bar that floats over the words): what kind of block the
	 * line is, the marks on the selected words (bold, italic, strikethrough, code), a link, the
	 * three lists, pictures, and a note on the selected words. Each acts on the selection in the paper and
	 * reads its state from it. A press on a tool leaves the selection where it is.
	 */
	let {
		editor,
		canNote,
		onnote,
		onpicture
	}: {
		/** The paper's editor; null until it is there (the keys rest meanwhile). */
		editor: Editor | null;
		/** Words are selected that a note can be put on. */
		canNote: boolean;
		onnote: () => void;
		/** Opens the chooser for pictures. */
		onpicture: () => void;
	} = $props();

	type Mark = Exclude<EditorFormat, 'link' | 'bullet-list' | 'ordered-list' | 'task-list'>;
	const MARKS = ['bold', 'italic', 'strike', 'code'] as const satisfies readonly Mark[];
	const LISTS = ['bullet-list', 'ordered-list', 'task-list'] as const;
	const KINDS = [
		'paragraph',
		'heading-1',
		'heading-2',
		'heading-3',
		'code-block'
	] as const satisfies readonly EditorTextBlock[];
	const KIND_NAMES: Record<EditorTextBlock, () => string> = {
		paragraph: m.editor_text,
		'heading-1': m.editor_heading_1,
		'heading-2': m.editor_heading_2,
		'heading-3': m.editor_heading_3,
		'code-block': m.editor_code
	};

	// The selection's state is the editor's, not Svelte's: every change in it counts one up, and
	// what is derived below reads the count.
	let seen = $state(0);
	$effect(() => {
		const e = editor;
		if (!e) return;
		const changed = () => seen++;
		e.on('transaction', changed);
		return () => void e.off('transaction', changed);
	});
	const on = (format: EditorFormat) => {
		void seen;
		return !!editor && formatActive(editor, format);
	};
	const marks = $derived(MARKS.filter(on));
	const lists = $derived(LISTS.filter(on));
	// The kind of the block the selection begins in: with several blocks selected, the first
	// one's is named (asking whether all of them are headings would say „Text“ for a heading
	// and the empty line after it).
	const kind = $derived.by<EditorTextBlock>(() => {
		void seen;
		if (!editor) return 'paragraph';
		const from = editor.state.selection.$from;
		const block = from.depth === 0 ? from.nodeAfter : from.parent;
		if (block?.type.name === 'codeBlock') return 'code-block';
		const level = block?.type.name === 'heading' ? Number(block.attrs.level) : 0;
		return level === 1 || level === 2 || level === 3 ? `heading-${level}` : 'paragraph';
	});

	/**
	 * A group says which of its keys are on; whatever differs from what is on now is switched.
	 * What is on is asked when a key is pressed: a second press takes off what the first put on.
	 */
	function switched<T extends Exclude<EditorFormat, 'link'>>(all: readonly T[], on: () => T[]) {
		return (next: string[]) => {
			const before = on();
			for (const format of all) {
				if (next.includes(format) !== before.includes(format)) {
					if (editor) toggleFormat(editor.chain().focus(), format).run();
				}
			}
		};
	}
</script>

<TooltipProvider>
	<!-- A press on a tool does not take the selection from the paper. A key that opens something
	     (the menu, the link's field) is left alone: that takes the focus and hands it back. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="format"
		onmousedown={(event) => {
			if (!(event.target as Element).closest('[aria-haspopup], input, form'))
				event.preventDefault();
		}}
	>
		<Toolbar aria-label={m.editor_format()} class="rounded-none bg-transparent p-0 shadow-none">
			<DropdownMenu>
				<DropdownMenuTrigger>
					{#snippet child({ props })}
						<ToolbarButton
							{...props}
							disabled={!editor}
							aria-label="{m.editor_block_kind()}: {KIND_NAMES[kind]()}"
						>
							{KIND_NAMES[kind]()}
							<CaretDown aria-hidden="true" class="size-3" />
						</ToolbarButton>
					{/snippet}
				</DropdownMenuTrigger>
				<DropdownMenuContent
					side="bottom"
					align="start"
					onCloseAutoFocus={(event: Event) => {
						// The keys go back to the paper, not to the menu's button.
						event.preventDefault();
						editor?.commands.focus();
					}}
				>
					<DropdownMenuRadioGroup
						value={kind}
						onValueChange={(next) => {
							if (editor) setBlock(editor.chain().focus(), next as EditorTextBlock).run();
						}}
					>
						{#each KINDS as name (name)}
							<DropdownMenuRadioItem value={name}>{KIND_NAMES[name]()}</DropdownMenuRadioItem>
						{/each}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
			<ToolbarSeparator />
			<ToolbarGroup
				type="multiple"
				size="icon"
				aria-label={m.editor_marks()}
				disabled={!editor}
				bind:value={() => marks, switched(MARKS, () => marks)}
			>
				<ToolHint label={m.editor_bold()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="bold" aria-label={m.editor_bold()}>
							<TextB aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.editor_italic()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="italic" aria-label={m.editor_italic()}>
							<TextItalic aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.editor_strike()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="strike" aria-label={m.editor_strike()}>
							<TextStrikethrough aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.editor_code()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="code" aria-label={m.editor_code()}>
							<Code aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
			</ToolbarGroup>
			<LinkTool {editor} />
			<ToolbarSeparator />
			<ToolbarGroup
				type="multiple"
				size="icon"
				aria-label={m.editor_lists()}
				disabled={!editor}
				bind:value={() => lists, switched(LISTS, () => lists)}
			>
				<ToolHint label={m.editor_bullet_list()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="bullet-list" aria-label={m.editor_bullet_list()}>
							<ListBullets aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.editor_ordered_list()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="ordered-list" aria-label={m.editor_ordered_list()}>
							<ListNumbers aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.editor_task_list()}>
					{#snippet control(props)}
						<ToolbarGroupItem {...props} value="task-list" aria-label={m.editor_task_list()}>
							<ListChecks aria-hidden="true" />
						</ToolbarGroupItem>
					{/snippet}
				</ToolHint>
			</ToolbarGroup>
			<ToolbarSeparator />
			<ToolHint label={m.picture_add()}>
				{#snippet control(props)}
					<ToolbarButton
						{...props}
						size="icon"
						aria-label={m.picture_add()}
						disabled={!editor}
						onclick={onpicture}
					>
						<Image aria-hidden="true" />
					</ToolbarButton>
				{/snippet}
			</ToolHint>
			<!-- a note on the selected words; the press keeps the selection -->
			<ToolHint label={m.action_add_note()}>
				{#snippet control(props)}
					<ToolbarButton
						{...props}
						size="icon"
						aria-label={m.action_add_note()}
						disabled={!canNote}
						onclick={onnote}
					>
						<ChatCircleText aria-hidden="true" />
					</ToolbarButton>
				{/snippet}
			</ToolHint>
		</Toolbar>
	</div>
</TooltipProvider>

<style>
	/* The tile's head: its tools, flat on the view's ground (with room at its start for the key
	   that shows a hidden rail). */
	.format {
		flex: none;
		padding: 4px 12px 4px calc(12px + var(--screen-lead, 0px));
		overflow-x: auto;
	}
</style>
