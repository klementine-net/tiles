<script lang="ts">
	import { onMount } from 'svelte';
	import ArrowUUpLeft from 'phosphor-svelte/lib/ArrowUUpLeft';
	import ArrowUUpRight from 'phosphor-svelte/lib/ArrowUUpRight';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import CheckCircle from 'phosphor-svelte/lib/CheckCircle';
	import Circle from 'phosphor-svelte/lib/Circle';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Plus from 'phosphor-svelte/lib/Plus';
	import Trash from 'phosphor-svelte/lib/Trash';
	import type { CardRecord, Editor } from '@klementine/svelte-board';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuGroup,
		DropdownMenuGroupHeading,
		DropdownMenuItem,
		DropdownMenuSeparator,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Toolbar, ToolbarButton, ToolbarSeparator } from '#lib/registry/ui/toolbar/index.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import { isMac } from '#lib/shell/shortcuts.svelte.js';
	import ToolHint from '../../components/tool-hint.svelte';
	import { unlessGone } from './errors.js';

	/**
	 * A kanban's tools, flat in the tile's head and always there: undo and redo, a new column,
	 * what is done with one card, and a comment. The engine brings the board and no controls, and
	 * a card has no room for a key of its own, so the card's actions stand here, in one menu: it
	 * is about the card that has the keys (`card`, the one last pressed or reached with the
	 * arrows) and says its title at its top. The comment key is about that card too, or about the
	 * kanban while none has the keys. A press on a tool leaves the keys where they are (the view
	 * around this keeps the press from taking the focus); after the menu closes, `onleave` hands
	 * them back to the card.
	 */
	let {
		editor,
		card,
		onaddcolumn,
		onrename,
		oncomment,
		onleave
	}: {
		editor: Editor;
		/** The card that has the keys; undefined while none has. */
		card: CardRecord | undefined;
		/** Asks for a new column's name. */
		onaddcolumn: () => void;
		/** Asks for the card's new title. */
		onrename: (card: CardRecord) => void;
		/** Opens the comments on the field for a new one: on the card that has the keys, else the kanban. */
		oncomment: () => void;
		/** The keys go back to the board. */
		onleave: () => void;
	} = $props();

	let mod = $state('Ctrl');
	onMount(() => {
		if (isMac()) mod = '⌘';
	});

	// A task is a card with a tick (the engine's kind `task`); any other card is plain here.
	const task = $derived(card?.kind === 'task');
	const done = $derived(task && card?.props?.done === true);

	/** A row that opens something taking the focus runs once the menu has closed. */
	let next: (() => void) | null = null;
</script>

<TooltipProvider>
	<!-- Flat in the tile's head: the tools on the view's own ground, no capsule around them. -->
	<Toolbar
		aria-label={m.kanban_toolbar_label()}
		class="rounded-none bg-transparent p-0 shadow-none"
	>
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
		<ToolbarButton aria-haspopup="dialog" onclick={onaddcolumn}>
			<Plus aria-hidden="true" />{m.kanban_add_column()}
		</ToolbarButton>
		<ToolbarSeparator />
		<DropdownMenu>
			<DropdownMenuTrigger>
				{#snippet child({ props })}
					<ToolbarButton
						{...props}
						aria-label={card ? m.kanban_card_menu({ title: card.title }) : m.kanban_card()}
					>
						{m.kanban_card()}
						<CaretDown aria-hidden="true" class="size-3" />
					</ToolbarButton>
				{/snippet}
			</DropdownMenuTrigger>
			<DropdownMenuContent
				side="bottom"
				align="start"
				class="max-w-72"
				onCloseAutoFocus={(event: Event) => {
					// The keys go back to the card, not to the menu's button; a row that opens a
					// field (a new title) runs now and takes them itself.
					event.preventDefault();
					const run = next;
					next = null;
					if (run) run();
					else onleave();
				}}
			>
				{#if card}
					<!-- the card that has the keys, by its title, and what is done with it -->
					{@const picked = card}
					<DropdownMenuGroup>
						<DropdownMenuGroupHeading inset class="truncate"
							>{picked.title}</DropdownMenuGroupHeading
						>
						<DropdownMenuItem
							onSelect={() => {
								const now = picked;
								next = () => onrename(now);
							}}
						>
							<PencilSimple aria-hidden="true" />{m.action_rename()}
						</DropdownMenuItem>
						{#if task}
							<DropdownMenuItem
								onSelect={() => unlessGone(() => editor.setProps(picked.id, { done: !done }))}
							>
								{#if done}
									<Circle aria-hidden="true" />{m.kanban_mark_open()}
								{:else}
									<CheckCircle aria-hidden="true" />{m.kanban_mark_done()}
								{/if}
							</DropdownMenuItem>
							<DropdownMenuItem
								inset
								onSelect={() => unlessGone(() => editor.setKind(picked.id, undefined))}
							>
								{m.kanban_make_plain()}
							</DropdownMenuItem>
						{:else}
							<DropdownMenuItem
								onSelect={() =>
									unlessGone(() => editor.setKind(picked.id, 'task', { done: false }))}
							>
								<CheckCircle aria-hidden="true" />{m.kanban_make_task()}
							</DropdownMenuItem>
						{/if}
					</DropdownMenuGroup>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onSelect={() => unlessGone(() => editor.removeCard(picked.id))}
					>
						<Trash aria-hidden="true" />{m.action_remove()}
					</DropdownMenuItem>
				{:else}
					<!-- no card has the keys: the menu says how it gets one to act on -->
					<DropdownMenuItem disabled>{m.kanban_no_card()}</DropdownMenuItem>
				{/if}
			</DropdownMenuContent>
		</DropdownMenu>
		<ToolbarSeparator />
		<!-- a comment on the card that has the keys, else on the kanban -->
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
