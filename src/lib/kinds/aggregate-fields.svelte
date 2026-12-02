<script lang="ts">
	import { untrack } from 'svelte';
	import type { Aggregate, AggregateFn, TimeGranularity } from '#lib/kinds/aggregate.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		Field,
		FieldDescription,
		FieldError,
		FieldLabel,
		FieldLegend,
		FieldSet
	} from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/registry/ui/select/index.js';
	import { ToggleGroup, ToggleGroupItem } from '#lib/registry/ui/toggle-group/index.js';
	import { AGGREGATE_WORDS, SPAN_OPTIONS } from './aggregate-words.js';
	import { TABLE_LIMITS } from './tables.js';

	/**
	 * Whether a sheet's rows are shown as they are or summed up, and how (aggregate.ts):
	 * one value (the number of rows, or a sum, an average, the lowest or the highest of a column),
	 * grouped by a column and per span of time, in order or the largest first, at most so many.
	 * The columns are the range's first row. An aggregate that holds more than these fields show
	 * (an agent's) is kept as it is until one of them is changed. The dialog asks `read()` when it
	 * saves: undefined for every row, the aggregate, or null after saying what is missing.
	 */
	let {
		id,
		columns,
		loading = false,
		aggregate
	}: {
		/** A prefix for the fields' ids, unique in the dialog. */
		id: string;
		/** The range's column names, its first row. */
		columns: string[];
		/** The columns are on their way. */
		loading?: boolean;
		/** The aggregate as it is now; left out for every row. */
		aggregate?: Aggregate;
	} = $props();

	const start = untrack(() => aggregate);
	const first = start?.aggregations[0];
	let shape = $state<'rows' | 'summed'>(start ? 'summed' : 'rows');
	let fn = $state<AggregateFn>(first?.fn ?? 'sum');
	let column = $state(first?.field ?? '');
	let group = $state(start?.groupBy?.[0] ?? '');
	let span = $state<TimeGranularity | ''>(start?.timeBucket?.granularity ?? '');
	let dateColumn = $state(start?.timeBucket?.field ?? '');
	let order = $state<'natural' | 'largest'>(
		start?.sorters?.some((s) => s.order === 'desc') ? 'largest' : 'natural'
	);
	let limit = $state(start?.limit ? String(start.limit) : '');
	let problem = $state<{ at: 'column' | 'date' | 'limit'; text: string } | null>(null);
	/** Whether the person changed anything here; until then the aggregate is kept as it came. */
	let touched = false;
	const touch = () => (touched = true);

	const NONE = '-';
	const columnItems = $derived(columns.filter(Boolean).map((c) => ({ value: c, label: c })));
	const fnItems = (Object.keys(AGGREGATE_WORDS) as AggregateFn[]).map((value) => ({
		value,
		label: AGGREGATE_WORDS[value]()
	}));
	const spanItems = [
		{ value: NONE, label: m.agg_time_none() },
		...(Object.keys(SPAN_OPTIONS) as (keyof typeof SPAN_OPTIONS)[]).map((value) => ({
			value,
			label: SPAN_OPTIONS[value]()
		}))
	];
	const groupItems = $derived([{ value: NONE, label: m.agg_group_none() }, ...columnItems]);
	const orderItems = [
		{ value: 'natural', label: m.agg_order_natural() },
		{ value: 'largest', label: m.agg_order_largest() }
	];

	/** The fields as an aggregate: undefined for every row, null after saying what is missing. */
	export function read(): Aggregate | undefined | null {
		problem = null;
		if (shape === 'rows') return undefined;
		if (start && !touched) return start;
		if (fn !== 'count' && !column) {
			problem = { at: 'column', text: m.agg_column_missing() };
			return null;
		}
		if (span && !dateColumn) {
			problem = { at: 'date', text: m.agg_column_missing() };
			return null;
		}
		const n = limit.trim() === '' ? undefined : Number(limit);
		if (n !== undefined && (!Number.isInteger(n) || n < 1 || n > TABLE_LIMITS.rows)) {
			problem = { at: 'limit', text: m.agg_limit_invalid({ most: TABLE_LIMITS.rows }) };
			return null;
		}
		const value = fn === 'count' ? m.agg_count_as() : column;
		return {
			aggregations: [fn === 'count' ? { fn, as: value } : { fn, field: column }],
			...(group ? { groupBy: [group] } : {}),
			...(span ? { timeBucket: { field: dateColumn, granularity: span } } : {}),
			...(order === 'largest' ? { sorters: [{ field: value, order: 'desc' as const }] } : {}),
			...(n !== undefined ? { limit: n } : {})
		};
	}
</script>

<FieldSet>
	<FieldLegend id="{id}-shape" variant="label">{m.agg_field_rows()}</FieldLegend>
	<ToggleGroup
		type="single"
		value={shape}
		onValueChange={(value) => {
			// One is always picked: pressing the picked one again keeps it.
			if (!value) return;
			shape = value as 'rows' | 'summed';
			touch();
		}}
		aria-labelledby="{id}-shape"
	>
		<ToggleGroupItem value="rows">{m.agg_rows_every()}</ToggleGroupItem>
		<ToggleGroupItem value="summed">{m.agg_rows_summed()}</ToggleGroupItem>
	</ToggleGroup>
</FieldSet>

{#if shape === 'summed'}
	{#if loading}
		<!-- loading: the range's columns are on their way -->
		<p class="text-label text-cream-ink-3" role="status">{m.agg_columns_loading()}</p>
	{:else if columnItems.length === 0}
		<!-- empty: nothing in the first row names a column yet -->
		<p class="text-label text-cream-ink-2">{m.agg_columns_none()}</p>
	{:else}
		<div class="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
			<Field>
				<FieldLabel for="{id}-fn">{m.agg_field_value()}</FieldLabel>
				<Select
					type="single"
					items={fnItems}
					bind:value={() => fn, (v) => ((fn = v as AggregateFn), touch())}
				>
					<SelectTrigger id="{id}-fn"><SelectValue /></SelectTrigger>
					<SelectContent>
						{#each fnItems as item (item.value)}
							<SelectItem value={item.value} label={item.label} />
						{/each}
					</SelectContent>
				</Select>
			</Field>
			{#if fn !== 'count'}
				<Field>
					<FieldLabel for="{id}-column">{m.agg_field_column()}</FieldLabel>
					<Select
						type="single"
						items={columnItems}
						bind:value={() => column, (v) => ((column = v), touch())}
					>
						<SelectTrigger
							id="{id}-column"
							aria-invalid={problem?.at === 'column' ? true : undefined}
						>
							<SelectValue placeholder={m.agg_column_placeholder()} />
						</SelectTrigger>
						<SelectContent>
							{#each columnItems as item (item.value)}
								<SelectItem value={item.value} label={item.label} />
							{/each}
						</SelectContent>
					</Select>
					{#if problem?.at === 'column'}<FieldError>{problem.text}</FieldError>{/if}
				</Field>
			{/if}
			<Field>
				<FieldLabel for="{id}-group">{m.agg_field_group()}</FieldLabel>
				<Select
					type="single"
					items={groupItems}
					bind:value={() => group || NONE, (v) => ((group = v === NONE ? '' : v), touch())}
				>
					<SelectTrigger id="{id}-group"><SelectValue /></SelectTrigger>
					<SelectContent>
						{#each groupItems as item (item.value)}
							<SelectItem value={item.value} label={item.label} />
						{/each}
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel for="{id}-span">{m.agg_field_time()}</FieldLabel>
				<Select
					type="single"
					items={spanItems}
					bind:value={
						() => span || NONE, (v) => ((span = v === NONE ? '' : (v as TimeGranularity)), touch())
					}
				>
					<SelectTrigger id="{id}-span"><SelectValue /></SelectTrigger>
					<SelectContent>
						{#each spanItems as item (item.value)}
							<SelectItem value={item.value} label={item.label} />
						{/each}
					</SelectContent>
				</Select>
			</Field>
			{#if span}
				<!-- The whole width: its hint reads in one line, and the order and the number pair below. -->
				<Field class="col-span-2 max-sm:col-span-1">
					<FieldLabel for="{id}-date">{m.agg_field_date()}</FieldLabel>
					<Select
						type="single"
						items={columnItems}
						bind:value={() => dateColumn, (v) => ((dateColumn = v), touch())}
					>
						<SelectTrigger id="{id}-date" aria-invalid={problem?.at === 'date' ? true : undefined}>
							<SelectValue placeholder={m.agg_column_placeholder()} />
						</SelectTrigger>
						<SelectContent>
							{#each columnItems as item (item.value)}
								<SelectItem value={item.value} label={item.label} />
							{/each}
						</SelectContent>
					</Select>
					{#if problem?.at === 'date'}
						<FieldError>{problem.text}</FieldError>
					{:else}
						<FieldDescription>{m.agg_date_hint()}</FieldDescription>
					{/if}
				</Field>
			{/if}
			<Field>
				<FieldLabel for="{id}-order">{m.agg_field_order()}</FieldLabel>
				<Select
					type="single"
					items={orderItems}
					bind:value={() => order, (v) => ((order = v as 'natural' | 'largest'), touch())}
				>
					<SelectTrigger id="{id}-order"><SelectValue /></SelectTrigger>
					<SelectContent>
						{#each orderItems as item (item.value)}
							<SelectItem value={item.value} label={item.label} />
						{/each}
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel for="{id}-limit">{m.agg_field_limit()}</FieldLabel>
				<Input
					id="{id}-limit"
					bind:value={() => limit, (v) => ((limit = v), touch())}
					inputmode="numeric"
					autocomplete="off"
					placeholder={m.agg_limit_all()}
					aria-invalid={problem?.at === 'limit' ? true : undefined}
				/>
				{#if problem?.at === 'limit'}<FieldError>{problem.text}</FieldError>{/if}
			</Field>
		</div>
	{/if}
{/if}
