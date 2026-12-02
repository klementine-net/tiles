<script lang="ts">
	import { untrack } from 'svelte';
	import { ToggleGroup, ToggleGroupItem } from '#lib/registry/ui/toggle-group/index.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { errorText } from '#lib/i18n.js';
	import { ArtifactError } from '#lib/live/error.js';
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
	import {
		Field,
		FieldError,
		FieldGroup,
		FieldLabel,
		FieldLegend,
		FieldSet
	} from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import type { QuerySource } from '#lib/queries/sql.js';
	import TableSourceFields from '../table-source-fields.svelte';
	import type { TableSource } from '../tables.js';
	import { CARD_ICONS, CARD_LABELS, CARD_SHORT } from './labels.js';
	import {
		CARD_KINDS,
		checkCard,
		DASHBOARD_LIMITS,
		readsTable,
		type CardKind,
		type CardRecord
	} from './model.js';
	import type { CardInput } from './ops.js';

	/**
	 * The dialog a card is made and changed in: what it shows (its kind), its title, and where
	 * its numbers come from (the shared table fields: a sheet of this workspace, followed live,
	 * or a query run through one of the workspace's connections). A card keeps no numbers of its
	 * own. A text card has its words instead. What is wrong is said under the field it is about,
	 * and nothing is saved until it is right.
	 */
	let {
		open = $bindable(false),
		card,
		kind: startKind = 'stat',
		workspaceId,
		self,
		onsave
	}: {
		open?: boolean;
		/** The card to change; left out for a new one. */
		card?: CardRecord;
		/** The kind a new card starts as. */
		kind?: CardKind;
		workspaceId: Id<'workspaces'>;
		/** This dashboard's own id (a tile never reads itself). */
		self: string;
		onsave: (card: CardInput) => void;
	} = $props();

	const id = $props.id();
	let kind = $state<CardKind>('stat');
	let title = $state('');
	let text = $state('');
	let problem = $state<string | null>(null);
	let fields = $state<{ read: () => TableSource | QuerySource | undefined }>();

	// Every opening starts from the card as it is (or a new one), with no old error. Only the
	// opening does: a card that changes under the open dialog leaves what is typed alone.
	$effect(() => {
		if (!open) return;
		untrack(() => {
			problem = null;
			kind = card?.kind ?? startKind;
			title = card?.title ?? '';
			text = card?.text ?? '';
		});
	});

	function save(event: SubmitEvent) {
		event.preventDefault();
		problem = null;
		let data: TableSource | QuerySource | undefined;
		if (readsTable(kind)) {
			data = fields?.read();
			if (!data) return;
		}
		try {
			onsave(checkCard({ kind, title, width: card?.width, data, text }, 'card'));
			open = false;
		} catch (e) {
			problem = errorText(e instanceof ArtifactError ? e.code : undefined);
		}
	}
</script>

<Dialog bind:open>
	<DialogContent aria-describedby={undefined} class="sm:max-w-[36rem]">
		<form class="flex flex-col gap-5" onsubmit={save} novalidate>
			<DialogHeader>
				<DialogTitle>{card ? m.dash_edit_title() : m.dash_add_title()}</DialogTitle>
			</DialogHeader>
			<FieldGroup>
				<FieldSet>
					<FieldLegend id="{id}-kind" variant="label">{m.dash_field_kind()}</FieldLegend>
					<ToggleGroup
						type="single"
						value={kind}
						onValueChange={(value) => {
							// One is always picked: pressing the picked one again keeps it.
							if (value) kind = value as CardKind;
						}}
						aria-labelledby="{id}-kind"
					>
						{#each CARD_KINDS as one (one)}
							{@const Icon = CARD_ICONS[one]}
							<ToggleGroupItem value={one} aria-label={CARD_LABELS[one]()}
								><Icon aria-hidden="true" />{CARD_SHORT[one]()}</ToggleGroupItem
							>
						{/each}
					</ToggleGroup>
				</FieldSet>
				<Field>
					<FieldLabel for="{id}-title">{m.field_title()}</FieldLabel>
					<Input
						id="{id}-title"
						bind:value={title}
						maxlength={DASHBOARD_LIMITS.title}
						autocomplete="off"
						placeholder={m.dash_title_placeholder()}
						aria-invalid={problem ? true : undefined}
					/>
					{#if problem}<FieldError>{problem}</FieldError>{/if}
				</Field>
				<!-- The source fields stay while the kind is Text, hidden: going to Text and back keeps
				     the sheet chosen or the SQL written. -->
				<div class="contents" hidden={!readsTable(kind)}>
					<TableSourceFields
						bind:this={fields}
						{id}
						{workspaceId}
						{self}
						sources={['sheet', 'query']}
						sumUp
						name={title}
						source={card?.data}
					/>
				</div>
				{#if !readsTable(kind)}
					<Field>
						<FieldLabel for="{id}-text">{m.dash_field_text()}</FieldLabel>
						<Textarea id="{id}-text" bind:value={text} rows={6} maxlength={DASHBOARD_LIMITS.text} />
					</Field>
				{/if}
			</FieldGroup>
			<DialogFooter>
				<DialogClose>
					{#snippet child({ props })}
						<Button {...props} type="button">{m.action_cancel()}</Button>
					{/snippet}
				</DialogClose>
				<Button type="submit" variant="primary">{card ? m.action_save() : m.dash_add()}</Button>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>
