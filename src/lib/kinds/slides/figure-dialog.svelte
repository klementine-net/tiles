<script lang="ts">
	import { untrack } from 'svelte';
	import { ToggleGroup, ToggleGroupItem } from '#lib/registry/ui/toggle-group/index.js';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import ChartLine from 'phosphor-svelte/lib/ChartLine';
	import Table from 'phosphor-svelte/lib/Table';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogClose,
		DialogContent,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import { FieldGroup, FieldLegend, FieldSet } from '#lib/registry/ui/field/index.js';
	import type { QuerySource } from '#lib/queries/sql.js';
	import TableSourceFields from '../table-source-fields.svelte';
	import type { TableSource } from '../tables.js';
	import { SLIDE_FIGURES, type SlideData, type SlideFigure } from './model.js';

	/**
	 * The dialog a slide's chart or table is made and changed in: how it is shown (a table,
	 * bars, a line) and where its rows come from (the shared table fields: a sheet of this
	 * workspace, followed live, or rows typed right here).
	 */
	let {
		open = $bindable(false),
		data,
		workspaceId,
		self,
		onsave
	}: {
		open?: boolean;
		/** The slide's figure as it is; left out for a new one. */
		data?: SlideData;
		workspaceId: Id<'workspaces'>;
		/** This deck's own id (a tile never reads itself). */
		self: string;
		onsave: (data: SlideData) => void;
	} = $props();

	const id = $props.id();
	const LABELS: Record<SlideFigure, () => string> = {
		table: m.dash_kind_table,
		bar: m.dash_kind_bar_short,
		line: m.dash_kind_line_short
	};
	const ICONS = { table: Table, bar: ChartBar, line: ChartLine };
	let as = $state<SlideFigure>('bar');
	let fields = $state<{ read: () => TableSource | QuerySource | undefined }>();

	// Every opening starts from the figure as it is (or bars, for a new one). Only the opening
	// does: a slide that changes under the open dialog leaves what was picked alone.
	$effect(() => {
		if (open) as = untrack(() => data?.as ?? 'bar');
	});

	function save(event: SubmitEvent) {
		event.preventDefault();
		// The fields offer a sheet or typed rows here, never a query.
		const source = fields?.read() as TableSource | undefined;
		if (!source) return;
		onsave({ as, ...source });
		open = false;
	}
</script>

<Dialog bind:open>
	<DialogContent aria-describedby={undefined} class="sm:max-w-[36rem]">
		<form class="flex flex-col gap-5" onsubmit={save} novalidate>
			<DialogHeader>
				<DialogTitle>{data ? m.slides_figure_title_edit() : m.slides_figure_add()}</DialogTitle>
			</DialogHeader>
			<FieldGroup>
				<FieldSet>
					<FieldLegend id="{id}-as" variant="label">{m.slides_figure_as()}</FieldLegend>
					<ToggleGroup
						type="single"
						value={as}
						onValueChange={(value) => {
							// One is always picked: pressing the picked one again keeps it.
							if (value) as = value as SlideFigure;
						}}
						aria-labelledby="{id}-as"
					>
						{#each SLIDE_FIGURES as one (one)}
							{@const Icon = ICONS[one]}
							<ToggleGroupItem value={one}
								><Icon aria-hidden="true" />{LABELS[one]()}</ToggleGroupItem
							>
						{/each}
					</ToggleGroup>
				</FieldSet>
				<TableSourceFields bind:this={fields} {id} {workspaceId} {self} source={data} />
			</FieldGroup>
			<DialogFooter>
				<DialogClose>
					{#snippet child({ props })}
						<Button {...props} type="button">{m.action_cancel()}</Button>
					{/snippet}
				</DialogClose>
				<Button type="submit" variant="primary"
					>{data ? m.action_save() : m.slides_figure_add()}</Button
				>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>
