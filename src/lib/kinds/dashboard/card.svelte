<script lang="ts">
	import { resolve } from '$app/paths';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import ArrowClockwise from 'phosphor-svelte/lib/ArrowClockwise';
	import ArrowDown from 'phosphor-svelte/lib/ArrowDown';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Table from 'phosphor-svelte/lib/Table';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { formatValue } from '#lib/charts/scale.js';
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
	import CardFigure from './card-figure.svelte';
	import CommentPin from '#lib/comments/comment-pin.svelte';
	import type { Note } from '#lib/comments/note.js';
	import CardFrame from './card-frame.svelte';
	import { cardName } from './labels.js';
	import { readsTable, type CardRecord, type CardWidth } from './model.js';
	import { useAnswer } from './use-answer.svelte.js';

	/**
	 * One card of a dashboard. It reads its own table (a sheet's range, followed live, or the
	 * latest answer to its query) and resolves its own states: a card whose sheet is gone or
	 * whose query failed says so on the card, with the way on, and the others carry on. The
	 * card's menu holds what a person does with it: edit, comment on it, run its query again,
	 * show the numbers as a table, its width, its place, remove. The comments on it show as a
	 * pin before the menu's key.
	 */
	let {
		card,
		dashboard,
		connections,
		first,
		last,
		comments = [],
		onedit,
		oncomment,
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
		/** The threads' first comments that are on this card. */
		comments?: Note[];
		onedit: () => void;
		/** Opens the comments on the field for a new one, about this card. */
		oncomment: () => void;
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
	const charted = $derived(card.kind === 'stat' || card.kind === 'line' || card.kind === 'bar');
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

<CardFrame
	kind={card.kind}
	{title}
	head={drag?.handle}
	data-card={card.id}
	data-drop={drag?.drop}
	data-dragging={drag?.dragging || undefined}
	{...drag?.target}
>
	{#snippet actions()}
		<CommentPin threads={comments} />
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
				<DropdownMenuItem onSelect={oncomment}>
					<ChatCircleText aria-hidden="true" />{m.action_comment()}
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
	{/snippet}

	{#if readsTable(card.kind) && source.state === 'loading'}
		<!-- loading: the sheet it reads or its query's first answer is on its way; the body keeps its height -->
		<div class="body" data-kind={card.kind} aria-hidden="true"><Skeleton class="size-full" /></div>
		{#if query}<p class="sr-only" role="status">{m.dash_query_running()}</p>{/if}
	{:else if readsTable(card.kind) && source.state === 'failed' && query}
		<!-- failed: the query did not run or its answer could not be read; said here, with a retry -->
		<div class="body note" data-kind={card.kind} role="alert">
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
	{:else if readsTable(card.kind) && source.state === 'failed'}
		<!-- failed: the sheet could not be read; said here, with the way to point it elsewhere -->
		<div class="body note" data-kind={card.kind} role="alert">
			<p>{failure}</p>
			<Button size="xs" variant="secondary" onclick={onedit}>{m.dash_choose_numbers()}</Button>
		</div>
	{:else}
		<CardFigure
			kind={card.kind}
			{title}
			text={card.text}
			table={source.table}
			{asTable}
			empty={query
				? m.dash_query_empty()
				: isLinked(card.data)
					? m.dash_range_empty()
					: m.dash_rows_empty()}
		/>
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
</CardFrame>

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
	.note p {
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
	/* Where the numbers come from, as a link to it (the line itself is the frame's). */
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
