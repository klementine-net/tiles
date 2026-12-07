<script lang="ts">
	import { tick } from 'svelte';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Plus from 'phosphor-svelte/lib/Plus';
	import Trash from 'phosphor-svelte/lib/Trash';
	import type { ColumnRecord, Editor } from '@klementine/svelte-board';
	import { LIMITS } from '#lib/errors.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuSeparator,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { unlessGone } from './errors.js';

	/**
	 * Under a column's cards, the column's own keys: the one that adds a card to it, and its
	 * menu (rename, move left or right, remove). The engine's column has room for an app's
	 * controls here and nowhere else, so both stand at its foot. „Add a card“ turns into the
	 * field for the card's title: Enter adds it and keeps the field for the next one, Escape
	 * leaves without adding, and leaving the field any other way keeps what was typed as a card.
	 */
	let {
		editor,
		column,
		onrename
	}: {
		editor: Editor;
		column: ColumnRecord;
		/** Asks for the column's new name; `key` gets the focus back afterwards. */
		onrename: (column: ColumnRecord, key: HTMLElement | null) => void;
	} = $props();

	const columns = $derived(editor.board.columns());
	const at = $derived(columns.findIndex((other) => other.id === column.id));

	let adding = $state(false);
	let title = $state('');
	let field = $state<HTMLInputElement | null>(null);
	let addKey = $state<HTMLButtonElement | null>(null);
	let menuKey = $state<HTMLButtonElement | null>(null);

	async function start() {
		adding = true;
		await tick();
		field?.focus();
	}
	/** What is typed becomes the column's last card, and comes into view. */
	function add() {
		const words = title.trim();
		title = '';
		if (!words) return;
		unlessGone(() => {
			const card = editor.addCard({ column: column.id, title: words });
			void tick().then(() =>
				document
					.querySelector(`[data-kb-card="${CSS.escape(card.id)}"]`)
					?.scrollIntoView({ block: 'nearest' })
			);
		});
	}
	async function leave() {
		title = '';
		adding = false;
		await tick();
		addKey?.focus();
	}
	function onkeydown(event: KeyboardEvent) {
		// A word still being composed (an input method's Enter) is not the card's end.
		if (event.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			add();
		} else if (event.key === 'Escape') {
			// The field's own Escape: nothing around it (a panel, the app's keys) hears it.
			event.preventDefault();
			event.stopPropagation();
			void leave();
		}
	}

	/** One place to the left or to the right: before the column that then comes after it. */
	function move(by: -1 | 1) {
		const others = columns.filter((other) => other.id !== column.id);
		unlessGone(() => editor.moveColumn(column.id, others[at + by]?.id));
	}

	/** A row that opens a field runs once the menu has closed, so the two never fight over the focus. */
	let renaming = false;
</script>

<div class="foot">
	{#if adding}
		<Input
			bind:ref={field}
			bind:value={title}
			size="sm"
			maxlength={LIMITS.kanbanCardTitle}
			autocomplete="off"
			placeholder={m.field_title()}
			aria-label={m.kanban_add_card_label({ column: column.name })}
			{onkeydown}
			onblur={() => {
				add();
				adding = false;
			}}
		/>
	{:else}
		<Button
			bind:ref={addKey}
			variant="quiet"
			size="sm"
			class="min-w-0 flex-1 justify-start text-cream-ink-2 hover:text-cream-ink"
			data-add-card
			aria-label={m.kanban_add_card_label({ column: column.name })}
			onclick={start}
		>
			<Plus aria-hidden="true" /><span class="truncate">{m.kanban_add_card()}</span>
		</Button>
		<DropdownMenu>
			<DropdownMenuTrigger>
				{#snippet child({ props })}
					<Button
						{...props}
						bind:ref={menuKey}
						variant="quiet"
						size="icon-sm"
						aria-label={m.kanban_column_menu({ name: column.name })}
					>
						<DotsThree weight="bold" aria-hidden="true" />
					</Button>
				{/snippet}
			</DropdownMenuTrigger>
			<DropdownMenuContent
				side="bottom"
				align="end"
				onCloseAutoFocus={(event: Event) => {
					if (!renaming) return;
					renaming = false;
					event.preventDefault();
					onrename(column, menuKey);
				}}
			>
				<DropdownMenuItem onSelect={() => (renaming = true)}>
					<PencilSimple aria-hidden="true" />{m.action_rename()}
				</DropdownMenuItem>
				<DropdownMenuItem disabled={at <= 0} onSelect={() => move(-1)}>
					<ArrowLeft aria-hidden="true" />{m.kanban_move_left()}
				</DropdownMenuItem>
				<DropdownMenuItem disabled={at === columns.length - 1} onSelect={() => move(1)}>
					<ArrowRight aria-hidden="true" />{m.kanban_move_right()}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					variant="destructive"
					onSelect={() => unlessGone(() => editor.removeColumn(column.id))}
				>
					<Trash aria-hidden="true" />{m.action_remove()}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	{/if}
</div>

<style>
	.foot {
		flex: none;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 40px;
		padding-top: 4px;
	}
</style>
