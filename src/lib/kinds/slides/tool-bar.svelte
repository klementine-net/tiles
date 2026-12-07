<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import ArrowDown from 'phosphor-svelte/lib/ArrowDown';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import Code from 'phosphor-svelte/lib/Code';
	import Copy from 'phosphor-svelte/lib/Copy';
	import Image from 'phosphor-svelte/lib/Image';
	import ListBullets from 'phosphor-svelte/lib/ListBullets';
	import ListNumbers from 'phosphor-svelte/lib/ListNumbers';
	import Play from 'phosphor-svelte/lib/Play';
	import TextB from 'phosphor-svelte/lib/TextB';
	import TextItalic from 'phosphor-svelte/lib/TextItalic';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import {
		formatActive,
		setBlock,
		toggleFormat,
		type EditorBlock,
		type EditorFormat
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
	 * A deck's tools, flat in the tile's head and always there, as a document's are: what the
	 * line is (text, a heading, a statement, code), the marks on the selected words, a link, the
	 * two lists, a picture, the slide's chart or table, a comment on the slide; then, at the
	 * row's end, what is done with the slide as a whole (a copy of it, earlier, later, gone). The
	 * writing tools act on the slide's editor and read their state from it; a press on one leaves
	 * the selection where it is.
	 *
	 * After the tools, apart from them, „Present“: what a deck is for, so it is the row's one
	 * filled key. The tools scroll sideways where the row is too narrow for them; „Present“ does
	 * not, so it is always in view (on a phone as its glyph).
	 */
	let {
		editor,
		figure,
		picturing,
		first,
		last,
		full,
		none = false,
		presentKey = $bindable(null),
		presentable,
		onpresent,
		onpicture,
		onfigure,
		onfigureremove,
		oncomment,
		placing = false,
		onduplicate,
		onmove,
		onremove
	}: {
		/** The slide's editor; null while there is none (no slide, or one changed as text). */
		editor: Editor | null;
		/** The slide carries a chart or table. */
		figure: boolean;
		/** A picture is on its way. */
		picturing: boolean;
		/** The slide is the deck's first, its last. */
		first: boolean;
		last: boolean;
		/** The deck holds as many slides as it can. */
		full: boolean;
		/** The deck has no slide yet: every tool rests. */
		none?: boolean;
		/** The key that begins the show (to hand the focus back to it when the show ends). */
		presentKey?: HTMLButtonElement | null;
		/** There is something to show. */
		presentable: boolean;
		onpresent: () => void;
		onpicture: () => void;
		/** Opens the dialog for the slide's chart or table. */
		onfigure: () => void;
		onfigureremove: () => void;
		/**
		 * Opens the comments on the field for a new one, about this slide; the next press on the
		 * slide says where on it the comment goes instead (the key again: no longer).
		 */
		oncomment: () => void;
		/** The next press on the slide says where the comment goes. */
		placing?: boolean;
		onduplicate: () => void;
		onmove: (by: -1 | 1) => void;
		onremove: () => void;
	} = $props();

	const MARKS = ['bold', 'italic', 'code'] as const satisfies readonly EditorFormat[];
	const LISTS = ['bullet-list', 'ordered-list'] as const satisfies readonly EditorFormat[];
	type Kind = 'paragraph' | 'heading-1' | 'heading-2' | 'heading-3' | 'blockquote' | 'code-block';
	const KINDS = [
		'paragraph',
		'heading-1',
		'heading-2',
		'heading-3',
		'blockquote',
		'code-block'
	] as const satisfies readonly (Kind & EditorBlock)[];
	const KIND_NAMES: Record<Kind, () => string> = {
		paragraph: m.editor_text,
		'heading-1': m.editor_heading_1,
		'heading-2': m.editor_heading_2,
		'heading-3': m.editor_heading_3,
		blockquote: m.slides_kind_statement,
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
	// The kind of the block the selection begins in; a line inside a statement is the statement.
	const kind = $derived.by<Kind>(() => {
		void seen;
		if (!editor) return 'paragraph';
		const from = editor.state.selection.$from;
		for (let depth = from.depth; depth > 0; depth--) {
			if (from.node(depth).type.name === 'blockquote') return 'blockquote';
		}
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
	<!-- A press on a tool does not take the selection from the slide. A key that opens something
	     (a menu, the link's field) is left alone: that takes the focus and hands it back. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="tools"
		onmousedown={(event) => {
			if (!(event.target as Element).closest('[aria-haspopup], input, form'))
				event.preventDefault();
		}}
	>
		<div class="scroll">
			<Toolbar aria-label={m.slides_tools()} class="rounded-none bg-transparent p-0 shadow-none">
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
							// The keys go back to the slide, not to the menu's button.
							event.preventDefault();
							editor?.commands.focus();
						}}
					>
						<DropdownMenuRadioGroup
							value={kind}
							onValueChange={(next) => {
								if (editor) setBlock(editor.chain().focus(), next as Kind).run();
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
							<ToolbarGroupItem
								{...props}
								value="ordered-list"
								aria-label={m.editor_ordered_list()}
							>
								<ListNumbers aria-hidden="true" />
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
							aria-busy={picturing || undefined}
							disabled={none}
							onclick={onpicture}
						>
							<Image aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				{#if figure}
					<!-- the slide has one: change it, or take it off -->
					<DropdownMenu>
						<DropdownMenuTrigger>
							{#snippet child({ props })}
								<ToolbarButton
									{...props}
									size="icon"
									aria-label={m.slides_figure()}
									title={m.slides_figure()}
									aria-pressed="true"
								>
									<ChartBar aria-hidden="true" />
								</ToolbarButton>
							{/snippet}
						</DropdownMenuTrigger>
						<DropdownMenuContent side="bottom" align="start">
							<DropdownMenuItem onSelect={onfigure}>{m.slides_figure_title_edit()}</DropdownMenuItem
							>
							<DropdownMenuItem onSelect={onfigureremove}
								>{m.slides_figure_remove()}</DropdownMenuItem
							>
						</DropdownMenuContent>
					</DropdownMenu>
				{:else}
					<ToolHint label={m.slides_figure_add()}>
						{#snippet control(props)}
							<ToolbarButton
								{...props}
								size="icon"
								aria-label={m.slides_figure_add()}
								aria-haspopup="dialog"
								disabled={none}
								onclick={onfigure}
							>
								<ChartBar aria-hidden="true" />
							</ToolbarButton>
						{/snippet}
					</ToolHint>
				{/if}
				<ToolHint label={m.slides_comment()}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={m.slides_comment()}
							aria-pressed={placing}
							data-state={placing ? 'on' : 'off'}
							disabled={none}
							onclick={oncomment}
						>
							<ChatCircleText aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				<div class="grow"></div>
				<ToolHint label={m.action_duplicate()}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={m.action_duplicate()}
							disabled={full}
							onclick={onduplicate}
						>
							<Copy aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.action_move_earlier()}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={m.action_move_earlier()}
							disabled={first || none}
							onclick={() => onmove(-1)}
						>
							<ArrowUp aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.action_move_later()}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={m.action_move_later()}
							disabled={last || none}
							onclick={() => onmove(1)}
						>
							<ArrowDown aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
				<ToolHint label={m.slides_remove()}>
					{#snippet control(props)}
						<ToolbarButton
							{...props}
							size="icon"
							aria-label={m.slides_remove()}
							disabled={none}
							onclick={onremove}
						>
							<Trash aria-hidden="true" />
						</ToolbarButton>
					{/snippet}
				</ToolHint>
			</Toolbar>
		</div>
		<!-- the deck's own key: the row's one filled key, outside what scrolls -->
		<Button
			bind:ref={presentKey}
			size="sm"
			variant="primary"
			class="h-9 flex-none max-sm:w-9 max-sm:px-0"
			aria-label={m.slides_present()}
			disabled={!presentable}
			onclick={onpresent}
		>
			<Play weight="fill" aria-hidden="true" /><span class="max-sm:sr-only"
				>{m.slides_present()}</span
			>
		</Button>
	</div>
</TooltipProvider>

<style>
	/* The tile's head: its tools, flat on the view's ground (with room at its start for the key
	   that shows a hidden rail). */
	.tools {
		display: flex;
		align-items: center;
		gap: 8px;
		flex: none;
		padding: 0 12px 0 calc(8px + var(--screen-lead, 0px));
	}
	/* The tools scroll sideways where there is no room for all of them. The room around them is
	   inside what scrolls, so a key's focus ring is not cut at its edge. */
	.scroll {
		flex: 1;
		min-width: 0;
		padding: 4px;
		overflow-x: auto;
	}
	.scroll :global([data-slot='toolbar']) {
		width: 100%;
	}
	/* What is done with the slide as a whole stands at the row's end. */
	.grow {
		flex: 1;
		min-width: 12px;
	}
</style>
