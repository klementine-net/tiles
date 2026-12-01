<script lang="ts">
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import ChartLine from 'phosphor-svelte/lib/ChartLine';
	import Table from 'phosphor-svelte/lib/Table';
	import BarChart from '#lib/charts/bar-chart.svelte';
	import LineChart from '#lib/charts/line-chart.svelte';
	import { formatValue, type Series } from '#lib/charts/scale.js';
	import { errorText } from '#lib/i18n.js';
	import { useTable } from '#lib/live/use-table.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { isLinked, type Cell } from '../tables.js';
	import type { SlideData } from './model.js';

	/**
	 * The table a slide carries, as a table or a chart: rows of its own, or a sheet's range,
	 * followed live. It reads the table the way every figure does: the first row names the
	 * columns, the first column the rows, every other column of numbers is a series. It resolves
	 * its own states, so a slide whose sheet is gone says so on the slide. `compact` (a thumbnail)
	 * shows its glyph only: a strip of slides does not follow a sheet each.
	 */
	let {
		data,
		label,
		compact = false
	}: {
		data: SlideData;
		/** What the figure shows, for a screen reader (the slide's title). */
		label: string;
		compact?: boolean;
	} = $props();

	const locale = getLocale();
	const source = useTable(() => (compact ? undefined : data));
	let height = $state(0);

	const header = $derived(
		(source.table[0] ?? []).map((cell) => (cell === null ? '' : String(cell)))
	);
	const body = $derived(source.table.slice(1));
	const isNumbers = (cells: Cell[]) =>
		cells.some((cell) => typeof cell === 'number') &&
		cells.every((cell) => cell === null || typeof cell === 'number');
	const labels = $derived(body.map((row) => (row[0] === null ? '' : String(row[0]))));
	/** At most four series (the palette is never cycled); what is beyond them is added up as one. */
	const series = $derived.by(() => {
		const all: Series[] = [];
		for (let c = 1; c < header.length; c++) {
			const cells = body.map((row) => row[c] ?? null);
			if (isNumbers(cells)) {
				all.push({ name: header[c] || String(c + 1), values: cells as (number | null)[] });
			}
		}
		if (all.length <= 4) return all;
		const rest = all.slice(3);
		const sums = body.map((_, r) => {
			const values = rest.map((one) => one.values[r]).filter((v): v is number => v !== null);
			return values.length ? values.reduce((sum, v) => sum + v, 0) : null;
		});
		return [...all.slice(0, 3), { name: m.dash_other(), values: sums }];
	});
	// A table shows the rows that fit whole and says how many more there are: half a row at the
	// slide's edge reads as a fault. (The column names, a row, and the line that counts the rest.)
	const fits = $derived(Math.max(1, Math.floor((height - 44 - 44) / 46)));
	const rows = $derived(body.length > fits ? body.slice(0, fits) : body);
	/**
	 * A number in the table. The first column names the rows, so a whole number there is
	 * written as it is (a year is 2024, not 2,024); a table of one column holds values, not names.
	 */
	const shown = (value: number, column: number) =>
		column === 0 && header.length > 1 && Number.isInteger(value)
			? String(value)
			: formatValue(value, locale);
	const Glyph = $derived(data.as === 'table' ? Table : data.as === 'bar' ? ChartBar : ChartLine);
	const failure = $derived(
		source.code === 'artifact_not_found'
			? m.slides_source_gone()
			: source.code === 'kind_mismatch'
				? m.dash_source_no_table()
				: errorText(source.code)
	);
</script>

<div class="figure" bind:clientHeight={height}>
	{#if compact}
		<!-- a thumbnail: what kind of figure stands here -->
		<div class="glyph"><Glyph aria-hidden="true" /></div>
	{:else if source.state === 'loading'}
		<!-- loading: the sheet it reads is on its way -->
		<div class="glyph wait" data-waiting aria-hidden="true"><Glyph /></div>
	{:else if source.state === 'failed'}
		<!-- failed: the sheet could not be read; said on the slide -->
		<p class="note" role="alert">{failure}</p>
	{:else if body.length === 0}
		<!-- empty: column names and nothing under them -->
		<p class="note">{isLinked(data) ? m.dash_range_empty() : m.slides_rows_empty()}</p>
	{:else if data.as === 'table'}
		<!-- data, as a table -->
		<div class="rows">
			<table aria-label={label}>
				<thead>
					<tr>
						{#each header as name, c (c)}<th scope="col" class:number={c > 0}>{name}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each rows as row, r (r)}
						<tr>
							{#each row as cell, c (c)}
								<td class:number={c > 0}
									>{typeof cell === 'number' ? shown(cell, c) : (cell ?? '')}</td
								>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
			{#if body.length > rows.length || source.cut > 0}
				<!-- Rows that do not fit, and the ones a long sheet's reading left out. -->
				<p class="more">
					{m.slides_more_rows({ count: body.length - rows.length + source.cut })}
				</p>
			{/if}
		</div>
	{:else if series.length === 0}
		<!-- no numbers: rows, but no column that holds only numbers -->
		<p class="note">{m.dash_no_numbers()}</p>
	{:else if height > 0}
		<!-- data, as a chart that takes the room the slide has left -->
		{@const room = Math.max(160, height - (series.length > 1 ? 52 : 0))}
		{#if data.as === 'line'}
			<LineChart {label} {labels} {series} height={room} text={22} />
		{:else}
			<BarChart {label} {labels} {series} height={room} text={22} />
		{/if}
	{/if}
</div>

<style>
	.figure {
		--chart-surface: var(--surface);
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: safe center;
	}
	.glyph {
		flex: 1;
		display: grid;
		place-items: center;
		border-radius: 24px;
		background: var(--cream-recess);
		color: var(--cream-ink3);
	}
	.glyph :global(svg) {
		width: 160px;
		height: 160px;
	}
	.glyph.wait {
		opacity: 0.6;
	}
	.note {
		margin: 0;
		color: var(--cream-ink2);
		font-size: 28px;
		line-height: 1.35;
	}
	.rows {
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.more {
		margin: 14px 0 0;
		color: var(--cream-ink3);
		font-size: 22px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 26px;
		line-height: 1.3;
		font-variant-numeric: tabular-nums;
	}
	th {
		padding: 0 16px 12px 0;
		border-bottom: 2px solid var(--cream-edge);
		color: var(--cream-ink2);
		font-size: 22px;
		font-weight: 600;
		text-align: left;
	}
	td {
		padding: 12px 16px 0 0;
	}
	.number {
		padding-right: 0;
		padding-left: 16px;
		text-align: right;
	}
</style>
