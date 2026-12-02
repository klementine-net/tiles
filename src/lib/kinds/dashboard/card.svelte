<script lang="ts">
	import { resolve } from '$app/paths';
	import ArrowClockwise from 'phosphor-svelte/lib/ArrowClockwise';
	import ArrowDown from 'phosphor-svelte/lib/ArrowDown';
	import ArrowDownRight from 'phosphor-svelte/lib/ArrowDownRight';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import ArrowUpRight from 'phosphor-svelte/lib/ArrowUpRight';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Table from 'phosphor-svelte/lib/Table';
	import Trash from 'phosphor-svelte/lib/Trash';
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
	import { ago, errorText } from '#lib/i18n.js';
	import { useTable } from '#lib/live/use-table.svelte.js';
	import { isQuery } from '#lib/queries/sql.js';
	import { openSettings } from '../../../routes/_lib/settings.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuGroup,
		DropdownMenuGroupHeading,
		DropdownMenuItem,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuSeparator,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { aggregateLine } from '../aggregate-words.js';
	import { isLinked } from '../tables.js';
	import { changeOf, foldSeries, readStat, readTable, splitTable } from './data.js';
	import { cardName } from './labels.js';
	import { renew } from '#lib/list-motion.js';
	import { readsTable, type CardRecord, type CardWidth } from './model.js';
	import { useAnswer } from './use-answer.svelte.js';

	/**
	 * One card of a dashboard. It reads its own table (a sheet's range, followed live, or the
	 * latest answer to its query) and resolves its own states: a card whose sheet is gone or
	 * whose query failed says so on the card, with the way on, and the others carry on. The
	 * card's menu holds what a person does with it: edit, run its query again, show the numbers
	 * as a table, its width, its place, remove.
	 */
	let {
		card,
		dashboard,
		connections,
		first,
		last,
		onedit,
		onmove,
		onwidth,
		onremove,
		drag
	}: {
		card: CardRecord;
		/** The dashboard's id: a query's answer is kept for the dashboard's card. */
		dashboard: string;
		/** The workspace's connections by id, for „From …“ under a query's card. */
		connections: ReadonlyMap<string, string>;
		/** It stands first (no „Move earlier“) or last (no „Move later“). */
		first: boolean;
		last: boolean;
		onedit: () => void;
		onmove: (by: -1 | 1) => void;
		onwidth: (width: CardWidth) => void;
		onremove: () => void;
		/**
		 * Dragging the card to another place (../reorder.svelte.ts): what its head carries as the
		 * part the pointer takes, what the card carries as a place to drop, and how it shows.
		 */
		drag?: {
			handle: Record<string, unknown>;
			target: Record<string, unknown>;
			dragging: boolean;
			drop: 'before' | 'after' | undefined;
		};
	} = $props();

	const id = $props.id();
	const locale = getLocale();
	const query = $derived(isQuery(card.data) ? card.data : undefined);
	const sheetSource = useTable(() => (card.data && !isQuery(card.data) ? card.data : undefined));
	const answer = useAnswer(() => (query ? { dashboard, card: card.id, query } : undefined));
	// A query's answer, or a sheet's range (or rows a card kept before it read only data).
	const source = $derived(query ? answer : sheetSource);
	let retrying = $state(false);
	async function retry() {
		retrying = true;
		await answer.refresh();
		retrying = false;
	}
	/**
	 * Where a failed query is put right, by its code: the query itself (Edit), the connection in
	 * Settings, or nothing but another try (the server was away or slow). The way that fixes it
	 * leads; Try again is always there.
	 */
	const fixedIn = $derived.by((): 'edit' | 'settings' | 'retry' => {
		const code = answer.code ?? '';
		if (
			[
				'query_failed',
				'query_invalid',
				'query_not_read_only',
				'query_result_too_large',
				'query_result_unreadable',
				'connection_not_found',
				'card_not_found'
			].includes(code)
		) {
			return 'edit';
		}
		if (['connection_token_refused', 'connection_not_mcp', 'query_tool_missing'].includes(code)) {
			return 'settings';
		}
		return 'retry';
	});
	// „ran 5 minutes ago“ stays true as the minutes pass.
	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(timer);
	});
	const ran = $derived(answer.ranAt === undefined ? undefined : ago(answer.ranAt, now));
	/** The numbers as a table instead of the chart: this person's view, not kept. */
	let asTable = $state(false);

	const title = $derived(card.title || cardName(card.kind));
	const sheet = $derived(splitTable(source.table));
	const reading = $derived(readTable(source.table));
	const series = $derived(foldSeries(reading.series, 4, m.dash_other()));
	const stat = $derived(readStat(source.table));
	const change = $derived(stat?.previous ? changeOf(stat.previous.value, stat.value) : undefined);
	const charted = $derived(card.kind === 'stat' || card.kind === 'line' || card.kind === 'bar');
	const showTable = $derived(card.kind === 'table' || (charted && asTable));
	/**
	 * A number in the table. The first column names the rows, so a whole number there is
	 * written as it is (a year is 2024, not 2,024); a table of one column holds values, not names.
	 */
	const shown = (value: number, column: number) =>
		column === 0 && sheet.header.length > 1 && Number.isInteger(value)
			? String(value)
			: formatValue(value, locale);
	const failure = $derived(
		query
			? errorText(source.code)
			: source.code === 'artifact_not_found'
				? m.dash_source_gone()
				: source.code === 'kind_mismatch'
					? m.dash_source_no_table()
					: errorText(source.code)
	);
</script>

<article
	class="card"
	data-kind={card.kind}
	data-card={card.id}
	data-drop={drag?.drop}
	data-dragging={drag?.dragging || undefined}
	aria-labelledby="{id}-title"
	{...drag?.target}
>
	<header data-handle={drag ? '' : undefined} {...drag?.handle}>
		<h2 id="{id}-title" {title}>{title}</h2>
		<DropdownMenu>
			<DropdownMenuTrigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="quiet"
						size="icon-sm"
						class="menu"
						aria-label={m.dash_card_menu({ title })}
					>
						<DotsThree weight="bold" aria-hidden="true" />
					</Button>
				{/snippet}
			</DropdownMenuTrigger>
			<DropdownMenuContent side="bottom" align="end">
				<DropdownMenuItem onSelect={onedit}>
					<PencilSimple aria-hidden="true" />{m.action_edit()}
				</DropdownMenuItem>
				{#if query}
					<DropdownMenuItem onSelect={() => void answer.refresh()} disabled={answer.running}>
						<ArrowClockwise aria-hidden="true" />{m.dash_query_rerun()}
					</DropdownMenuItem>
				{/if}
				{#if charted}
					<DropdownMenuItem onSelect={() => (asTable = !asTable)}>
						{#if asTable}
							<ChartBar aria-hidden="true" />{card.kind === 'stat'
								? m.dash_show_number()
								: m.dash_show_chart()}
						{:else}
							<Table aria-hidden="true" />{m.dash_show_table()}
						{/if}
					</DropdownMenuItem>
				{/if}
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuGroupHeading>{m.dash_width()}</DropdownMenuGroupHeading>
					<DropdownMenuRadioGroup
						value={String(card.width)}
						onValueChange={(value) => onwidth(Number(value) as CardWidth)}
					>
						<DropdownMenuRadioItem value="1">{m.dash_width_1()}</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="2">{m.dash_width_2()}</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="3">{m.dash_width_3()}</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={() => onmove(-1)} disabled={first}>
					<ArrowUp aria-hidden="true" />{m.action_move_earlier()}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => onmove(1)} disabled={last}>
					<ArrowDown aria-hidden="true" />{m.action_move_later()}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem variant="destructive" onSelect={onremove}>
					<Trash aria-hidden="true" />{m.dash_remove()}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	</header>

	{#if !readsTable(card.kind)}
		<!-- text: the words as written; none yet says how they get there -->
		{#if card.text?.trim()}
			<p class="text">{card.text}</p>
		{:else}
			<p class="hint">{m.dash_text_empty()}</p>
		{/if}
	{:else if source.state === 'loading'}
		<!-- loading: the sheet it reads or its query's first answer is on its way; the body keeps its height -->
		<div class="body" aria-hidden="true"><Skeleton class="size-full" /></div>
		{#if query}<p class="sr-only" role="status">{m.dash_query_running()}</p>{/if}
	{:else if source.state === 'failed' && query}
		<!-- failed: the query did not run or its answer could not be read; said here, with a retry -->
		<div class="body note" role="alert">
			<p>{failure}</p>
			{#if answer.code === 'query_failed' && answer.detail}
				<p class="says">{m.dash_query_says({ words: answer.detail })}</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				{#if fixedIn === 'edit'}
					<Button size="xs" variant="secondary" onclick={onedit}>{m.action_edit()}</Button>
				{:else if fixedIn === 'settings'}
					<Button size="xs" variant="secondary" onclick={() => openSettings('connections')}
						>{m.query_open_settings()}</Button
					>
				{/if}
				<Button
					size="xs"
					variant={fixedIn === 'retry' ? 'secondary' : 'quiet'}
					loading={retrying}
					onclick={retry}>{m.dash_query_retry()}</Button
				>
				{#if fixedIn === 'retry'}
					<Button size="xs" variant="quiet" onclick={onedit}>{m.action_edit()}</Button>
				{/if}
			</div>
		</div>
	{:else if source.state === 'failed'}
		<!-- failed: the sheet could not be read; said here, with the way to point it elsewhere -->
		<div class="body note" role="alert">
			<p>{failure}</p>
			<Button size="xs" variant="secondary" onclick={onedit}>{m.dash_choose_numbers()}</Button>
		</div>
	{:else if sheet.body.length === 0}
		<!-- empty: a table with no rows under its column names -->
		<div class="body note">
			<p>
				{query
					? m.dash_query_empty()
					: isLinked(card.data)
						? m.dash_range_empty()
						: m.dash_rows_empty()}
			</p>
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
	{:else if series.length === 0 || (card.kind === 'stat' && !stat)}
		<!-- no numbers: rows, but no column that holds only numbers -->
		<div class="body note"><p>{m.dash_no_numbers()}</p></div>
	{:else if card.kind === 'stat' && stat}
		<!-- data: the latest value, where it came from, and the line that led to it -->
		<div class="stat">
			<div class="figure">
				{#key stat.value}
					<p class="value" in:renew>{formatFigure(stat.value, locale)}</p>
				{/key}
				<p class="meta">
					{#if change !== undefined && stat.previous}
						<span class="change">
							{#if change > 0}<ArrowUpRight
									aria-hidden="true"
								/>{:else if change < 0}<ArrowDownRight aria-hidden="true" />{/if}{formatChange(
								change,
								locale
							)}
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
	{:else if card.kind === 'line'}
		<LineChart label={title} labels={reading.labels} {series} />
	{:else}
		<BarChart label={title} labels={reading.labels} {series} />
	{/if}

	{#if query && connections.has(query.connection)}
		<!-- Where a query's numbers come from, and when they were asked for (also when it failed). -->
		<p class="from">
			{m.dash_from()}
			{connections.get(query.connection)}{#if answer.running}<span
					>, {m.dash_query_running_now()}</span
				>{:else if ran}<span>, {m.dash_query_ran({ when: ran })}</span>{/if}
		</p>
		{#if answer.cut > 0 && source.state === 'ready'}
			<p class="cut">
				{m.table_rows_cut({
					shown: formatValue(source.table.length - 1, locale),
					total: formatValue(source.table.length - 1 + answer.cut, locale)
				})}
			</p>
		{/if}
	{:else if sheetSource.from && source.state !== 'failed'}
		<p class="from">
			{m.dash_from()}
			<a href={resolve('/(member)/a/[id]', { id: sheetSource.from.id })}>{sheetSource.from.title}</a
			>{#if isLinked(card.data) && card.data.range}<span>, {card.data.range}</span>{/if}
		</p>
		{#if isLinked(card.data) && card.data.aggregate}
			<!-- What the numbers are when the sheet's rows are summed up. -->
			<p class="cut">{aggregateLine(card.data.aggregate)}</p>
		{/if}
		{#if sheetSource.cut > 0}
			<!-- A sheet longer than a card reads: which of its rows these are, and how to choose. -->
			<p class="cut">
				{m.table_rows_cut({
					shown: formatValue(sheetSource.table.length - 1, locale),
					total: formatValue(sheetSource.table.length - 1 + sheetSource.cut, locale)
				})}
			</p>
		{/if}
	{/if}
</article>

<style>
	.card {
		--chart-surface: var(--surface);
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 16px 18px 18px;
		border-radius: 16px;
		background: var(--surface);
		box-shadow: var(--shadow-line);
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		margin-bottom: 10px;
	}
	/* The head is what the pointer takes to drag the card to another place. */
	header[data-handle] {
		cursor: grab;
	}
	.card[data-dragging] {
		opacity: 0.4;
	}
	/* Where a dragged card would land: a line on that side of the one under the pointer. */
	.card[data-drop]::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		border-radius: 2px;
		background: var(--focus-ring);
	}
	.card[data-drop='before']::after {
		left: -7px;
	}
	.card[data-drop='after']::after {
		right: -7px;
	}
	h2 {
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--cream-ink2);
		font-size: var(--text-label);
		font-weight: 500;
	}
	/* The menu key sits in the card's corner, a little outside the text edge. */
	header :global(.menu) {
		margin-right: -6px;
	}
	.body {
		height: 208px;
	}
	.card[data-kind='stat'] .body {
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
	/* The database's own words: quieter than what the card says, and cut at the card's edge. */
	.note .says {
		color: var(--cream-ink3);
		font-family: var(--font-mono);
		font-size: var(--text-caption);
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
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
	/* Under the card's body, at the foot when the row made the card taller. */
	.from {
		margin: auto 0 0;
		padding-top: 12px;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cut {
		margin: 2px 0 0;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
	}
	.from a {
		color: var(--cream-ink2);
		text-decoration: underline;
		text-decoration-color: var(--cream-edge);
		text-underline-offset: 3px;
	}
	.from a:hover {
		color: var(--cream-ink);
	}
</style>
