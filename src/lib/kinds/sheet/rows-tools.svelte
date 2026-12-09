<script lang="ts">
	import { mergeProps } from 'bits-ui';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import Table from 'phosphor-svelte/lib/Table';
	import { errorText } from '#lib/i18n.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuSeparator,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { ToolbarButton } from '#lib/registry/ui/toolbar/index.js';
	import { SheetError, type Editor } from '@klementine/svelte-sheet';
	import ToolHint from '../../components/tool-hint.svelte';
	import { appCode } from './errors.js';

	/**
	 * The sheet's menu for rows and columns: puts empty ones in beside the selection, as many as
	 * it has, and takes the selection's rows or columns out. It needs no whole row or column to
	 * be selected: one cell stands for its row and its column. With whole rows selected only the
	 * rows' steps are offered, with whole columns only the columns': the engine would take the
	 * anchor's one column or row for the other, which nobody who selected rows means. The keys
	 * do the same for whole rows and columns (docs/sheets.md, Screen). What the engine refuses
	 * (no room at the sheet's end) is said in a toast, as for a key.
	 */
	let { editor, onleave }: { editor: Editor; onleave: () => void } = $props();

	// How many rows and columns the selection stands for. With whole columns selected the rows'
	// steps are not offered, and the other way round, so their count is not shown then.
	const range = $derived.by(() => {
		void editor.anchor.get();
		void editor.focus.get();
		return editor.range;
	});
	const whole = $derived(editor.whole.get());
	const rows = $derived(whole === 'cols' ? 1 : range.bottom - range.top + 1);
	const cols = $derived(whole === 'rows' ? 1 : range.right - range.left + 1);

	/** Runs one of the editor's steps; a refusal is said, never thrown at the page. */
	function step(work: () => void) {
		try {
			work();
		} catch (e) {
			if (!(e instanceof SheetError)) throw e;
			toast({ title: errorText(appCode(e.code)), variant: 'butter' });
		}
	}
</script>

<DropdownMenu>
	<ToolHint label={m.sheet_rows_cols()}>
		{#snippet control(hint)}
			<DropdownMenuTrigger>
				{#snippet child({ props })}
					<!-- one key, the hint's and the menu's: their handlers are merged, not overwritten -->
					<ToolbarButton {...mergeProps(hint, props)} aria-label={m.sheet_rows_cols()}>
						<Table aria-hidden="true" />
						<CaretDown aria-hidden="true" class="size-3" />
					</ToolbarButton>
				{/snippet}
			</DropdownMenuTrigger>
		{/snippet}
	</ToolHint>
	<DropdownMenuContent
		side="bottom"
		align="start"
		onCloseAutoFocus={(event: Event) => {
			// The keys go back to the grid, not to the menu's button.
			event.preventDefault();
			onleave();
		}}
	>
		<DropdownMenuItem
			disabled={whole === 'cols'}
			onSelect={() => step(() => editor.insertRows('above'))}
		>
			{rows === 1 ? m.sheet_row_above() : m.sheet_rows_above({ count: rows })}
		</DropdownMenuItem>
		<DropdownMenuItem
			disabled={whole === 'cols'}
			onSelect={() => step(() => editor.insertRows('below'))}
		>
			{rows === 1 ? m.sheet_row_below() : m.sheet_rows_below({ count: rows })}
		</DropdownMenuItem>
		<DropdownMenuItem
			disabled={whole === 'rows'}
			onSelect={() => step(() => editor.insertCols('left'))}
		>
			{cols === 1 ? m.sheet_col_left() : m.sheet_cols_left({ count: cols })}
		</DropdownMenuItem>
		<DropdownMenuItem
			disabled={whole === 'rows'}
			onSelect={() => step(() => editor.insertCols('right'))}
		>
			{cols === 1 ? m.sheet_col_right() : m.sheet_cols_right({ count: cols })}
		</DropdownMenuItem>
		<DropdownMenuSeparator />
		<DropdownMenuItem disabled={whole === 'cols'} onSelect={() => step(() => editor.deleteRows())}>
			{rows === 1 ? m.sheet_row_delete() : m.sheet_rows_delete({ count: rows })}
		</DropdownMenuItem>
		<DropdownMenuItem disabled={whole === 'rows'} onSelect={() => step(() => editor.deleteCols())}>
			{cols === 1 ? m.sheet_col_delete() : m.sheet_cols_delete({ count: cols })}
		</DropdownMenuItem>
	</DropdownMenuContent>
</DropdownMenu>
