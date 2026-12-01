<script lang="ts">
	import type { HTMLTableAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * Table: records in rows and columns, calm: no grid, no zebra, no boxed cells. Column heads
	 * in label type stand on one quiet rule, rows are kept apart by 2px of air, a total sits
	 * under one rule in the footer. Tabular numerals throughout; amounts right-aligned by the
	 * consumer (`text-right`). A row tints under the pointer. Made for a card on the
	 * ground (pull the card's side padding in to `px-1`, so the cells' 12px line up with it).
	 *
	 * The `<table>` sits in a container that scrolls sideways when the room is narrower than the
	 * columns (`data-slot="table-container"`); `class` and `ref` are the table's. On a phone,
	 * prefer fewer columns, or an Item list, over sideways scrolling. When it may scroll:
	 * - `regionLabel` („Rechnungen, seitlich scrollbar“): while the columns overflow, the container
	 *   is a named region (`role="region"`) with a tab stop, so the keyboard can scroll it in every
	 *   browser; it shows the focus ring inside its edge. Without overflow it is a plain box.
	 * - `sticky` on the row-header column's TableHead and TableCells (the record's name or
	 *   number) keeps it at the left edge while the rest scrolls under it, so each row keeps its
	 *   context. It is painted in `--table-surface` (the card; set it on the Table when the table
	 *   sits on another surface); once scrolled, a hairline marks its edge where the browser has
	 *   scroll-state queries.
	 * - Cells never wrap by default (numerals, dates); give a column of prose `whitespace-normal`
	 *   and a `min-w-*` so it wraps instead of widening the table.
	 *
	 * Parts: TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell, TableCaption.
	 * Name the table with a TableCaption or `aria-labelledby`. Amounts and dates are formatted
	 * by the consumer with `Intl` and its locale.
	 *
	 * @example
	 * <Table>
	 *   <TableHeader><TableRow><TableHead scope="col">Monat</TableHead><TableHead scope="col" class="text-right">Betrag</TableHead></TableRow></TableHeader>
	 *   <TableBody><TableRow><TableCell>Okt. 2026</TableCell><TableCell class="text-right">4,99 €</TableCell></TableRow></TableBody>
	 * </Table>
	 */
	let {
		ref = $bindable(null),
		class: className,
		regionLabel,
		children,
		...restProps
	}: WithElementRef<HTMLTableAttributes, HTMLTableElement> & {
		/** Names the scroll container while the columns overflow (a region with a tab stop). */
		regionLabel?: string;
	} = $props();

	let container = $state<HTMLDivElement | null>(null);
	// Whether the columns are wider than the room (only tracked when a region name is given).
	let overflowing = $state(false);
	$effect(() => {
		const el = container;
		const table = ref;
		if (!el || !table || !regionLabel) return;
		const check = () => (overflowing = el.scrollWidth > el.clientWidth + 1);
		const ro = new ResizeObserver(check);
		ro.observe(el);
		ro.observe(table);
		check();
		return () => ro.disconnect();
	});
	const region = $derived(!!regionLabel && overflowing);
</script>

<!-- A named, focusable scroll region only while it scrolls (as WAI recommends for scrollers). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={container}
	data-slot="table-container"
	data-overflowing={overflowing || undefined}
	role={region ? 'region' : undefined}
	aria-label={region ? regionLabel : undefined}
	tabindex={region ? 0 : undefined}
	class={cn(
		'relative w-full overflow-x-auto [--table-surface:var(--color-card)]',
		'supports-[container-type:scroll-state]:[container-type:scroll-state]',
		'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus'
	)}
>
	<table
		bind:this={ref}
		data-slot="table"
		class={cn(
			'w-full caption-bottom border-separate border-spacing-x-0 border-spacing-y-0.5 text-body text-cream-ink tabular-nums',
			className
		)}
		{...restProps}
	>
		{@render children?.()}
	</table>
</div>
