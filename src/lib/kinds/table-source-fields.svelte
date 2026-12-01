<script lang="ts">
	import { untrack } from 'svelte';
	import { useQuery } from 'convex-svelte';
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
	import { errorText } from '#lib/i18n.js';
	import { ArtifactError } from '#lib/live/error.js';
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
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import { checkSource, isLinked, KIND_TABLES, type TableSource } from './tables.js';
	import { parseTyped, toTyped } from './typed.js';

	/**
	 * The fields that say where a table comes from (./tables.ts), for a dialog: a sheet of this
	 * workspace, whole or one range of it, followed live; or rows typed or pasted right here. It
	 * starts from `source` (a new one reads a sheet when the workspace has one, else it shows a
	 * few rows to type over). The dialog asks `read()` when it saves: the source as the fields
	 * say it, or nothing after saying under the field what is wrong.
	 *
	 * @example
	 * <TableSourceFields bind:this={fields} id="card" {workspaceId} self={id} source={card?.data} />
	 */
	let {
		id,
		workspaceId,
		self,
		source
	}: {
		/** A prefix for the fields' ids, unique in the dialog. */
		id: string;
		workspaceId: Id<'workspaces'>;
		/** The tile the dialog belongs to: a tile never reads itself. */
		self: string;
		/** The source as it is now; left out for a new one. */
		source?: TableSource;
	} = $props();

	// The workspace's newest tiles; the ones a table can be read out of are offered.
	const tiles = useQuery(api.artifacts.list, () => ({ workspaceId }));
	const sheets = $derived(
		(tiles.data ?? []).filter((tile) => tile.kind in KIND_TABLES && tile.id !== self)
	);

	const start = untrack(() => source);
	let from = $state<'sheet' | 'typed'>(start && isLinked(start) ? 'sheet' : 'typed');
	let sheet = $state(start && isLinked(start) ? start.sheet : '');
	let range = $state(start && isLinked(start) ? (start.range ?? '') : '');
	/** The rows it starts from, as text: while nobody changes that text, the rows stay as they are. */
	const kept = start && !isLinked(start) ? { rows: start.rows, text: toTyped(start.rows) } : null;
	let typed = $state(kept ? kept.text : start ? '' : m.table_rows_example());
	let error = $state<{ at: 'sheet' | 'range' | 'typed'; text: string } | null>(null);
	/** Whether the person chose where the rows come from; until then a new one follows what there is. */
	let chose = start !== undefined;

	// A new one reads a sheet when the workspace has one: that is what stays up to date.
	$effect(() => {
		if (chose || sheets.length === 0) return;
		from = 'sheet';
		if (!sheet) sheet = sheets[0].id;
	});

	// A sheet that is read now and is not among the newest still stands in the list.
	const options = $derived([
		...sheets.map((tile) => ({ value: tile.id as string, label: tile.title })),
		...(sheet && !sheets.some((tile) => tile.id === sheet)
			? [{ value: sheet, label: m.table_sheet_other() }]
			: [])
	]);

	/** The source as the fields say it; undefined after saying under the field what is wrong. */
	export function read(): TableSource | undefined {
		error = null;
		if (from === 'sheet') {
			if (!sheet) {
				error = { at: 'sheet', text: m.table_sheet_missing() };
				return undefined;
			}
			try {
				return checkSource({ sheet, range: range.trim() }, 'source');
			} catch {
				error = { at: 'range', text: m.err_range_invalid() };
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

<FieldSet>
	<FieldLegend id="{id}-from" variant="label">{m.table_field_numbers()}</FieldLegend>
	<ToggleGroup
		type="single"
		value={from}
		onValueChange={(value) => {
			// One is always picked: pressing the picked one again keeps it.
			if (!value) return;
			chose = true;
			from = value as 'sheet' | 'typed';
			error = null;
		}}
		aria-labelledby="{id}-from"
	>
		<ToggleGroupItem value="sheet">{m.table_from_sheet()}</ToggleGroupItem>
		<ToggleGroupItem value="typed">{m.table_from_typed()}</ToggleGroupItem>
	</ToggleGroup>
</FieldSet>
{#if from === 'sheet'}
	{#if tiles.isLoading}
		<!-- loading: the workspace's sheets are on their way -->
		<p class="text-label text-cream-ink-3" role="status">{m.table_sheets_loading()}</p>
	{:else if options.length === 0}
		<!-- empty: no sheet to read yet -->
		<p class="text-label text-cream-ink-2">{m.table_sheets_none()}</p>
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
