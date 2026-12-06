<script lang="ts">
	import ArrowDownRight from 'phosphor-svelte/lib/ArrowDownRight';
	import ArrowUpRight from 'phosphor-svelte/lib/ArrowUpRight';
	import {
		Table as DataTable,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '#lib/registry/ui/table/index.js';
	import BarChart from '#lib/charts/bar-chart.svelte';
	import LineChart from '#lib/charts/line-chart.svelte';
	import { formatChange, formatFigure, formatValue } from '#lib/charts/scale.js';
	import Sparkline from '#lib/charts/sparkline.svelte';
	import { renew } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Table } from '../tables.js';
	import { changeOf, foldSeries, readStat, readTable, splitTable } from './data.js';
	import { readsTable, type CardKind } from './model.js';

	/**
	 * What a card shows, from the rows it was given: a number with the line that led to it, a
	 * chart, a table, or words. Where the rows come from, and what is said while they are on
	 * their way, is the card's around it.
	 */
	let {
		kind,
		title,
		text,
		table = [],
		asTable = false,
		empty
	}: {
		kind: CardKind;
		/** The card's title, for a screen reader. */
		title: string;
		/** A text card's words. */
		text?: string;
		table?: Table;
		/** A number or a chart as the rows behind it. */
		asTable?: boolean;
		/** Said when there are no rows under the column names. */
		empty: string;
	} = $props();

	const locale = getLocale();
	const sheet = $derived(splitTable(table));
	const reading = $derived(readTable(table));
	const series = $derived(foldSeries(reading.series, 4, m.dash_other()));
	const stat = $derived(readStat(table));
	const change = $derived(stat?.previous ? changeOf(stat.previous.value, stat.value) : undefined);
	const showTable = $derived(kind === 'table' || asTable);
	/**
	 * A number in the table. The first column names the rows, so a whole number there is
	 * written as it is (a year is 2024, not 2,024); a table of one column holds values, not names.
	 */
	const shown = (value: number, column: number) =>
		column === 0 && sheet.header.length > 1 && Number.isInteger(value)
			? String(value)
			: formatValue(value, locale);
</script>

{#if !readsTable(kind)}
	<!-- text: the words as written; none yet says how they get there -->
	{#if text?.trim()}
		<p class="text">{text}</p>
	{:else}
		<p class="hint">{m.dash_text_empty()}</p>
	{/if}
{:else if sheet.body.length === 0}
	<!-- empty: a table with no rows under its column names -->
	<div class="body note" data-kind={kind}>
		<p>{empty}</p>
	</div>
{:else if showTable}
	<!-- data, as a table -->
	<!-- Taller than the card allows, it scrolls, and a region that scrolls takes the focus so a
	     keyboard reaches what is cut off. Sideways the table part scrolls itself. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="rows" role="region" aria-label={title} tabindex="0">
		<DataTable regionLabel={m.dash_table_sideways({ title })}>
			<TableHeader>
				<TableRow>
					{#each sheet.header as name, c (c)}
						<TableHead scope="col" sticky={c === 0} class={c > 0 ? 'text-right' : undefined}
							>{name}</TableHead
						>
					{/each}
				</TableRow>
			</TableHeader>
			<TableBody>
				{#each sheet.body as row, r (r)}
					<TableRow>
						{#each row as cell, c (c)}
							<!-- The first column names the row and stays in view sideways; a very long name
							     is cut there (its whole text is its title), or it would cover the numbers. -->
							<TableCell
								sticky={c === 0}
								class={c > 0 ? 'text-right' : 'max-w-56 truncate'}
								title={c === 0 && typeof cell === 'string' ? cell : undefined}
								>{typeof cell === 'number' ? shown(cell, c) : (cell ?? '')}</TableCell
							>
						{/each}
					</TableRow>
				{/each}
			</TableBody>
		</DataTable>
	</div>
{:else if series.length === 0 || (kind === 'stat' && !stat)}
	<!-- no numbers: rows, but no column that holds only numbers -->
	<div class="body note" data-kind={kind}><p>{m.dash_no_numbers()}</p></div>
{:else if kind === 'stat' && stat}
	<!-- data: the latest value, where it came from, and the line that led to it -->
	<div class="stat">
		<div class="figure">
			{#key stat.value}
				<p class="value" in:renew>{formatFigure(stat.value, locale)}</p>
			{/key}
			<p class="meta">
				{#if change !== undefined && stat.previous}
					<span class="change">
						{#if change > 0}<ArrowUpRight aria-hidden="true" />{:else if change < 0}<ArrowDownRight
								aria-hidden="true"
							/>{/if}{formatChange(change, locale)}
					</span>
					{stat.previous.label
						? m.dash_since({ label: stat.previous.label })
						: m.dash_since_before()}
				{:else}
					{[stat.name, stat.label].filter(Boolean).join(' · ')}
				{/if}
			</p>
		</div>
		{#if stat.trend.filter((v) => v !== null).length > 2}
			<div class="trend"><Sparkline values={stat.trend} /></div>
		{/if}
	</div>
{:else if kind === 'line'}
	<LineChart label={title} labels={reading.labels} {series} />
{:else}
	<BarChart label={title} labels={reading.labels} {series} />
{/if}

<style>
	.body {
		height: 208px;
	}
	.body[data-kind='stat'] {
		height: 76px;
	}
	.note {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: 10px;
		color: var(--cream-ink2);
		font-size: var(--text-label);
	}
	.note p,
	.hint {
		margin: 0;
		max-width: 34rem;
	}
	.hint {
		color: var(--cream-ink3);
		font-size: var(--text-label);
	}
	.text {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--cream-ink);
		font-size: var(--text-body);
		line-height: 1.5;
	}
	.stat {
		display: flex;
		align-items: flex-end;
		gap: 16px;
		min-height: 76px;
	}
	.figure {
		min-width: 0;
	}
	.value {
		margin: 0;
		color: var(--cream-ink);
		font-size: var(--text-numeral-large);
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 6px;
		margin: 6px 0 0;
		color: var(--cream-ink2);
		font-size: var(--text-caption);
	}
	.change {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		color: var(--cream-ink);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.change :global(svg) {
		width: 14px;
		height: 14px;
	}
	.trend {
		flex: 1;
		min-width: 60px;
		max-width: 180px;
		margin-left: auto;
	}
	/* Not named `table`: Tailwind has a utility of that name, and the box would become one. */
	.rows {
		--table-surface: var(--surface);
		/* Ten rows show; a longer table scrolls in its card. */
		max-height: 460px;
		overflow-y: auto;
		margin: 0 -12px;
		border-radius: 8px;
	}
	.rows:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
