<script lang="ts">
	import { untrack } from 'svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import Plus from 'phosphor-svelte/lib/Plus';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/registry/ui/select/index.js';
	import { ToggleGroup, ToggleGroupItem } from '#lib/registry/ui/toggle-group/index.js';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { ArtifactError } from '#lib/live/error.js';
	import { m } from '#lib/paraglide/messages.js';
	import { checkSql, isQuery, type QuerySource } from '#lib/queries/sql.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Field,
		FieldDescription,
		FieldError,
		FieldLabel,
		FieldLegend,
		FieldSet
	} from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import { useTable } from '#lib/live/use-table.svelte.js';
	import AggregateFields from './aggregate-fields.svelte';
	import { KIND } from './index.js';
	import {
		checkSheetSource,
		isLinked,
		KIND_TABLES,
		type SheetSource,
		type TableSource
	} from './tables.js';
	import { parseTyped, toTyped } from './typed.js';
	import { openSettings } from '../../routes/_lib/settings.js';

	/** Where a table can come from, as the fields offer it. */
	type From = 'sheet' | 'typed' | 'query';

	/**
	 * The fields that say where a table comes from (./tables.ts), for a dialog. `sources` names
	 * the ways offered: a sheet of this workspace, whole or one range of it, followed live;
	 * rows typed or pasted right here (a slide's figure); a query run through one of the
	 * workspace's connections (a dashboard's card: ../queries/sql.ts). It starts from `source`
	 * (a new one reads a sheet when the workspace has one). With no sheet yet, a new one can be
	 * started right here, filed beside the tile; with no connection yet, Settings is where one
	 * is added. The dialog asks `read()` when it saves: the source as the fields say it, or
	 * nothing after saying under the field what is wrong.
	 *
	 * @example
	 * <TableSourceFields bind:this={fields} id="card" {workspaceId} self={id} sources={['sheet', 'query']} source={card?.data} />
	 */
	let {
		id,
		workspaceId,
		self,
		source,
		sources = ['sheet', 'typed'],
		sumUp = false,
		name = ''
	}: {
		/** A prefix for the fields' ids, unique in the dialog. */
		id: string;
		workspaceId: Id<'workspaces'>;
		/** The tile the dialog belongs to: a tile never reads itself. */
		self: string;
		/** The source as it is now; left out for a new one. */
		source?: TableSource | QuerySource;
		/** The ways offered, in this order; the first two of them by default. */
		sources?: From[];
		/** Offers to sum a sheet's rows up (./aggregate-fields.svelte) instead of showing each. */
		sumUp?: boolean;
		/** What a sheet started here is called (the card's title), when it is given. */
		name?: string;
	} = $props();

	const client = useConvexClient();
	const offers = untrack(() => sources);
	// The workspace's newest tiles; the ones a table can be read out of are offered.
	const tiles = useQuery(api.artifacts.list, () => ({ workspaceId }));
	const sheets = $derived(
		(tiles.data ?? []).filter((tile) => tile.kind in KIND_TABLES && tile.id !== self)
	);
	const connections = useQuery(api.connections.list, () =>
		offers.includes('query') ? { workspaceId } : 'skip'
	);

	const start = untrack(() => source);
	const startFrom: From =
		start === undefined
			? offers[0]
			: isQuery(start)
				? 'query'
				: isLinked(start)
					? 'sheet'
					: 'typed';
	let from = $state<From>(offers.includes(startFrom) ? startFrom : offers[0]);
	let sheet = $state(start && isLinked(start) ? start.sheet : '');
	let range = $state(start && isLinked(start) ? (start.range ?? '') : '');
	let connection = $state(start && isQuery(start) ? start.connection : '');
	let sql = $state(start && isQuery(start) ? start.sql : '');
	/** The rows it starts from, as text: while nobody changes that text, the rows stay as they are. */
	const kept =
		start && !isLinked(start) && !isQuery(start)
			? { rows: start.rows, text: toTyped(start.rows) }
			: null;
	let typed = $state(kept ? kept.text : start ? '' : m.table_rows_example());
	let summing = $state<{ read: () => ReturnType<typeof checkSheetSource>['aggregate'] | null }>();
	// The range's first row names the columns a summing up works on.
	const RANGE = /^[A-Za-z]{1,3}[0-9]{1,5}(:[A-Za-z]{1,3}[0-9]{1,5})?$/;
	const head = useTable(() =>
		sumUp && from === 'sheet' && sheet
			? { sheet, ...(RANGE.test(range.trim()) ? { range: range.trim() } : {}) }
			: undefined
	);
	const columns = $derived(
		(head.table[0] ?? []).map((cell) => (cell === null ? '' : String(cell)))
	);
	let error = $state<{
		at: 'sheet' | 'range' | 'typed' | 'connection' | 'sql' | 'new';
		text: string;
	} | null>(null);
	/** Whether the person chose where the rows come from; until then a new one follows what there is. */
	let chose = start !== undefined;
	let starting = $state(false);

	// A new one reads a sheet when the workspace has one: that is what stays up to date.
	$effect(() => {
		if (chose || sheets.length === 0 || !offers.includes('sheet')) return;
		from = 'sheet';
		if (!sheet) sheet = sheets[0].id;
	});
	// A new query runs through the workspace's first connection until another is chosen.
	$effect(() => {
		const list = connections.data ?? [];
		if (!connection && list.length > 0) connection = list[0].id;
	});

	// A sheet that is read now and is not among the newest still stands in the list.
	const options = $derived([
		...sheets.map((tile) => ({ value: tile.id as string, label: tile.title })),
		...(sheet && !sheets.some((tile) => tile.id === sheet)
			? [{ value: sheet, label: m.table_sheet_other() }]
			: [])
	]);
	// A connection the card runs through that is gone still stands in the list, so it can be changed.
	const connectionOptions = $derived([
		...(connections.data ?? []).map((c) => ({ value: c.id as string, label: c.name })),
		...(connection && connections.data && !connections.data.some((c) => c.id === connection)
			? [{ value: connection, label: m.query_connection_other() }]
			: [])
	]);

	const LABELS: Record<From, () => string> = {
		sheet: m.table_from_sheet,
		typed: m.table_from_typed,
		query: m.table_from_query
	};

	/** Starts an empty sheet beside the tile, named after what it is for, and reads it. */
	async function newSheet() {
		starting = true;
		error = null;
		try {
			const here = await client.query(api.artifacts.head, { artifactId: self });
			const title = name.trim() || KIND.sheet.untitled();
			const id = await client.mutation(api.artifacts.create, {
				workspaceId,
				projectId: here.project?.id,
				title,
				content: await KIND.sheet.start(title)
			});
			sheet = id;
			range = '';
			chose = true;
		} catch (e) {
			error = { at: 'new', text: errorText(codeOf(e)) };
		} finally {
			starting = false;
		}
	}

	/** The source as the fields say it; undefined after saying under the field what is wrong. */
	export function read(): TableSource | QuerySource | undefined {
		error = null;
		if (from === 'sheet') {
			if (!sheet) {
				const text = options.length === 0 ? m.table_sheet_new_first() : m.table_sheet_missing();
				error = { at: 'sheet', text };
				return undefined;
			}
			const aggregate = sumUp ? summing?.read() : undefined;
			if (aggregate === null) return undefined;
			try {
				return checkSheetSource({ sheet, range: range.trim(), aggregate }, 'source') as SheetSource;
			} catch {
				error = { at: 'range', text: m.err_range_invalid() };
				return undefined;
			}
		}
		if (from === 'query') {
			if (!connection) {
				const text =
					connectionOptions.length === 0
						? m.query_connection_add_first()
						: m.query_connection_missing();
				error = { at: 'connection', text };
				return undefined;
			}
			try {
				return { connection, sql: checkSql(sql, 'source') };
			} catch (e) {
				error = { at: 'sql', text: errorText(e instanceof ArtifactError ? e.code : undefined) };
				return undefined;
			}
		}
		// Untouched rows are saved as they were, not read anew from their text.
		if (kept && typed === kept.text) return { rows: kept.rows };
		try {
			const rows = parseTyped(typed);
			if (rows.length < 2) {
				error = { at: 'typed', text: m.table_rows_missing() };
				return undefined;
			}
			return { rows };
		} catch (e) {
			error = { at: 'typed', text: errorText(e instanceof ArtifactError ? e.code : undefined) };
			return undefined;
		}
	}
</script>

{#snippet newSheetKey()}
	<Button type="button" size="xs" variant="quiet" loading={starting} onclick={newSheet}>
		<Plus aria-hidden="true" />{m.table_sheet_new()}
	</Button>
	{#if error?.at === 'new'}<p class="text-label text-danger-ink" role="alert">{error.text}</p>{/if}
{/snippet}

<FieldSet>
	<FieldLegend id="{id}-from" variant="label">{m.table_field_numbers()}</FieldLegend>
	<ToggleGroup
		type="single"
		value={from}
		onValueChange={(value) => {
			// One is always picked: pressing the picked one again keeps it.
			if (!value) return;
			chose = true;
			from = value as From;
			error = null;
		}}
		aria-labelledby="{id}-from"
	>
		{#each offers as way (way)}
			<ToggleGroupItem value={way}>{LABELS[way]()}</ToggleGroupItem>
		{/each}
	</ToggleGroup>
</FieldSet>
{#if from === 'sheet'}
	{#if tiles.isLoading}
		<!-- loading: the workspace's sheets are on their way -->
		<p class="text-label text-cream-ink-3" role="status">{m.table_sheets_loading()}</p>
	{:else if options.length === 0}
		<!-- empty: no sheet to read yet; where a card reads only data, one is started here -->
		{#if offers.includes('typed')}
			<p class="text-label text-cream-ink-2">{m.table_sheets_none()}</p>
		{:else}
			<div class="flex flex-col items-start gap-2">
				<p class="text-label text-cream-ink-2">{m.table_sheets_none_new()}</p>
				{@render newSheetKey()}
			</div>
		{/if}
		<!-- Saved with no sheet to read: said here, since there is no field to say it under. -->
		{#if error?.at === 'sheet'}<p class="text-label text-danger-ink" role="alert">
				{error.text}
			</p>{/if}
	{:else}
		<Field>
			<FieldLabel for="{id}-sheet">{m.kind_sheet()}</FieldLabel>
			<Select type="single" items={options} bind:value={sheet}>
				<SelectTrigger id="{id}-sheet" aria-invalid={error?.at === 'sheet' ? true : undefined}>
					<SelectValue placeholder={m.table_sheet_placeholder()} />
				</SelectTrigger>
				<SelectContent>
					{#each options as option (option.value)}
						<SelectItem value={option.value} label={option.label} />
					{/each}
				</SelectContent>
			</Select>
			{#if error?.at === 'sheet'}<FieldError>{error.text}</FieldError>{/if}
			<!-- Where a card reads only data, a sheet of its own is one key away. -->
			{#if !offers.includes('typed')}<div>{@render newSheetKey()}</div>{/if}
		</Field>
		<Field>
			<FieldLabel for="{id}-range">{m.table_field_range()}</FieldLabel>
			<Input
				id="{id}-range"
				bind:value={range}
				autocomplete="off"
				placeholder="A1:D20"
				aria-describedby="{id}-range-hint"
				aria-invalid={error?.at === 'range' ? true : undefined}
			/>
			{#if error?.at === 'range'}
				<FieldError>{error.text}</FieldError>
			{:else}
				<FieldDescription id="{id}-range-hint">{m.table_range_hint()}</FieldDescription>
			{/if}
		</Field>
		{#if sumUp}
			<AggregateFields
				bind:this={summing}
				{id}
				{columns}
				loading={head.state === 'loading'}
				aggregate={start && isLinked(start) ? start.aggregate : undefined}
			/>
		{/if}
	{/if}
{:else if from === 'query'}
	{#if connections.isLoading}
		<!-- loading: the workspace's connections are on their way -->
		<p class="text-label text-cream-ink-3" role="status">{m.query_connections_loading()}</p>
	{:else if connections.error}
		<!-- error: the connections did not load -->
		<p class="text-label text-danger-ink" role="alert">{errorText(codeOf(connections.error))}</p>
	{:else if connectionOptions.length === 0}
		<!-- empty: no connection yet; a person adds one in Settings -->
		<div class="flex flex-col items-start gap-2">
			<p class="text-label text-cream-ink-2">{m.query_connections_none()}</p>
			<!-- Saved with no connection to run through: said here, since there is no field yet. -->
			{#if error?.at === 'connection'}<p class="text-label text-danger-ink" role="alert">
					{error.text}
				</p>{/if}
			<Button
				type="button"
				size="sm"
				variant="secondary"
				onclick={() => openSettings('connections')}
			>
				{m.query_open_settings()}
			</Button>
		</div>
	{:else}
		<Field>
			<FieldLabel for="{id}-connection">{m.query_field_connection()}</FieldLabel>
			<Select type="single" items={connectionOptions} bind:value={connection}>
				<SelectTrigger
					id="{id}-connection"
					aria-invalid={error?.at === 'connection' ? true : undefined}
				>
					<SelectValue placeholder={m.query_connection_placeholder()} />
				</SelectTrigger>
				<SelectContent>
					{#each connectionOptions as option (option.value)}
						<SelectItem value={option.value} label={option.label} />
					{/each}
				</SelectContent>
			</Select>
			{#if error?.at === 'connection'}<FieldError>{error.text}</FieldError>{/if}
		</Field>
		<Field>
			<FieldLabel for="{id}-sql">{m.query_field_sql()}</FieldLabel>
			<Textarea
				id="{id}-sql"
				bind:value={sql}
				rows={6}
				class="font-mono text-label"
				spellcheck={false}
				placeholder="SELECT month, visits FROM traffic ORDER BY month"
				aria-describedby="{id}-sql-hint"
				aria-invalid={error?.at === 'sql' ? true : undefined}
			/>
			{#if error?.at === 'sql'}
				<FieldError>{error.text}</FieldError>
			{:else}
				<FieldDescription id="{id}-sql-hint">{m.query_sql_hint()}</FieldDescription>
			{/if}
		</Field>
	{/if}
{:else}
	<Field>
		<FieldLabel for="{id}-typed">{m.table_field_rows()}</FieldLabel>
		<Textarea
			id="{id}-typed"
			bind:value={typed}
			rows={6}
			class="font-mono text-label"
			spellcheck={false}
			aria-describedby="{id}-typed-hint"
			aria-invalid={error?.at === 'typed' ? true : undefined}
		/>
		{#if error?.at === 'typed'}
			<FieldError>{error.text}</FieldError>
		{:else}
			<FieldDescription id="{id}-typed-hint">{m.table_rows_hint()}</FieldDescription>
		{/if}
	</Field>
{/if}
