<script lang="ts">
	import KanbanGlyph from 'phosphor-svelte/lib/Kanban';
	import Plus from 'phosphor-svelte/lib/Plus';
	import { Editor, type CardRecord, type ColumnRecord, type Peer } from '@klementine/svelte-board';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import NameDialog from '#lib/components/name-dialog.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';
	import { offerExport } from '#lib/tile-export.svelte.js';
	import LiveFrame from '../../live/frame.svelte';
	import { hueOf } from '../../live/presence.svelte.js';
	import { useLive } from '../../live/use-live.svelte.js';
	import Board from './board.svelte';
	import ColumnFoot from './column-foot.svelte';
	import { unlessGone } from './errors.js';
	import { KANBAN_ENDING, toKanbanFile } from './file.js';
	import { kanbanSync } from './sync-rules.js';
	import ToolBar from './tool-bar.svelte';

	/**
	 * One kanban: columns side by side with cards in them, which the team and its agents change
	 * in place. From the top: the tools, then the board; what a person does is saved as they go,
	 * and what anyone else changes (a colleague, an agent) shows up without a reload. The frame
	 * around it (live/frame.svelte) holds the bar at the foot and the states; this adds the board,
	 * its keys and its way to export.
	 *
	 * The board itself is `@klementine/svelte-board`: its editor (the columns and cards, the card
	 * that has the keys, the card in hand) and its `Kanban`. This file is where it meets the app:
	 * the live sync listens to the editor's store, the others' places go in as its peers, and the
	 * board gets the app's colours and words (board.svelte). The engine brings no controls: the
	 * tools (tool-bar.svelte), a column's keys under its cards (column-foot.svelte) and the
	 * dialogs that ask for a name are this app's own, on its parts.
	 */
	let { id }: { id: string } = $props();

	const editor = new Editor();
	const live = useLive(() => id, { store: editor.store, ...kanbanSync });

	/** The card that has the keys, while it stands in an open column; else none. */
	const picked = $derived.by(() => {
		const card = editor.board.card(editor.focus.get() ?? '');
		const column = card && editor.board.column(card.column);
		return column && !column.folded ? card : undefined;
	});
	// Someone else can take the card that has the keys away, or fold its column: then no card has
	// them, and the board's first card is the tab stop again.
	$effect(() => {
		if (editor.focus.get() && !picked) editor.focus.set(null);
	});

	const cardElement = (card: string) =>
		document.querySelector<HTMLElement>(`[data-kb-card="${CSS.escape(card)}"]`);
	/** The keys go back to the card that has them. */
	function toBoard() {
		const card = editor.focus.peek();
		if (card) cardElement(card)?.focus();
	}

	// Where this person is, for the others: the card that has the keys.
	$effect(() => live.presence.setAt(picked?.id ?? null));

	// Where the others are, each in their hue: their card ringed, their name on it.
	$effect(() => {
		editor.peers.set(
			live.presence.people.flatMap((person): Peer[] => {
				if (!person.at) return [];
				const hue = hueOf(person);
				return [
					{
						id: person.userId,
						card: person.at,
						color: `var(--person-${hue}-ink)`,
						wash: `var(--person-${hue}-wash)`,
						label: person.name
					}
				];
			})
		);
	});

	// Comments: on a card (the one that has the keys is what a new comment would be on) or on
	// the whole kanban. A press on what a thread is about gives that card the keys.
	const room = useRoom();
	const panel = useSidePanel();
	/** What a card is called in a comment: its title, cut where it is long. */
	function about(card: CardRecord): string {
		const words = card.title.trim().replace(/\s+/g, ' ');
		return words.length > 60 ? `${words.slice(0, 59)}…` : words;
	}
	/** A card as the board holds it now: one whose column is gone is shown nowhere. */
	function standing(card: string): CardRecord | undefined {
		const record = editor.board.card(card);
		return record && editor.board.column(record.column) ? record : undefined;
	}
	$effect(() =>
		room.point({
			picked: () => (picked ? { record: picked.id, about: about(picked) } : null),
			show: (on) => {
				const card = standing(on.record);
				if (!card) return;
				// In a folded column there is no card to go to: its pill is where it is.
				const pill = editor.board.column(card.column)?.folded
					? document.querySelector<HTMLElement>(`[data-kb-column="${CSS.escape(card.column)}"]`)
					: null;
				(pill ?? cardElement(card.id))?.focus();
			},
			has: (on) => !live.loaded || standing(on.record) !== undefined,
			name: (on) => {
				const card = standing(on.record);
				return card && about(card);
			}
		})
	);
	function comment() {
		room.ask();
		if (panel?.view !== 'comments') panel?.show('comments');
	}

	// What is being named in the dialog: a new column, a column, or a card.
	type Naming =
		| { what: 'new-column' }
		| { what: 'column'; id: string; name: string }
		| { what: 'card'; id: string; title: string };
	let naming = $state.raw<Naming>({ what: 'new-column' });
	let open = $state(false);
	/** What had the focus when the dialog opened, and the column it added. */
	let opener: HTMLElement | null = null;
	let added: string | null = null;
	function ask(next: Naming, from: Element | null = document.activeElement) {
		opener = from instanceof HTMLElement ? from : null;
		added = null;
		naming = next;
		open = true;
	}
	async function save(name: string) {
		const now = naming;
		if (now.what === 'new-column') added = editor.addColumn({ name }).id;
		else if (now.what === 'column') unlessGone(() => editor.renameColumn(now.id, name));
		else unlessGone(() => editor.setTitle(now.id, name));
	}
	/** Where the focus goes when the dialog closes: back to the card, or to what opened it. */
	function back(): HTMLElement | null {
		if (naming.what === 'card') return cardElement(naming.id);
		if (opener?.isConnected) return opener;
		// The first column's key stood in the empty board, which is gone: on to its first card.
		return added
			? document.querySelector<HTMLElement>(
					`[data-kb-column="${CSS.escape(added)}"] [data-add-card]`
				)
			: null;
	}
	// A column or a card that someone else took away while it was being named: nothing to name.
	$effect(() => {
		if (!open || naming.what === 'new-column') return;
		const there =
			naming.what === 'column' ? editor.board.column(naming.id) : editor.board.card(naming.id);
		if (!there) open = false;
	});

	const title = () => live.head?.title ?? m.kind_kanban();

	/** The kanban as a file, as it is on this screen right now. */
	function download() {
		const file = toKanbanFile(title(), editor.store.snapshot());
		downloadFile(
			`${fileName(title(), 'kanban')}${KANBAN_ENDING}`,
			JSON.stringify(file, null, '\t'),
			'application/json'
		);
	}

	// Its way to export, for the tile menu (Export) and ⌘K.
	offerExport(() => ({
		ready: live.loaded,
		ways: [{ id: 'file', label: m.action_download(), run: download }]
	}));
</script>

{#snippet skeleton()}
	<!-- loading: three columns' places under the tools' row, where the board will stand -->
	<div class="loading">
		{#each [224, 328, 152] as height (height)}
			<Skeleton class="column rounded-md" style="height: {height}px" />
		{/each}
	</div>
{/snippet}

{#snippet empty()}
	<!-- empty: no column yet; what a kanban is, and the way to its first column -->
	<Empty class="py-12">
		<EmptyHeader>
			<EmptyMedia variant="icon" tint="cream"><KanbanGlyph aria-hidden="true" /></EmptyMedia>
			<EmptyTitle>{m.kanban_empty_title()}</EmptyTitle>
			<EmptyDescription>{m.kanban_empty_body()}</EmptyDescription>
		</EmptyHeader>
		<EmptyContent>
			<Button
				variant="secondary"
				size="sm"
				aria-haspopup="dialog"
				onclick={(event) => ask({ what: 'new-column' }, event.currentTarget)}
			>
				<Plus aria-hidden="true" />{m.kanban_add_column()}
			</Button>
		</EmptyContent>
	</Empty>
{/snippet}

{#snippet footer(column: ColumnRecord)}
	<ColumnFoot
		{editor}
		{column}
		onrename={(now, key) => ask({ what: 'column', id: now.id, name: now.name }, key)}
	/>
{/snippet}

<LiveFrame
	{live}
	head
	errorTitle={m.kanban_error_title()}
	contentErrorTitle={m.kanban_cards_error_title()}
	{skeleton}
>
	<div class="screen">
		<!-- A press on a tool does not take the keys from the card being worked on. A menu's
		     button and a key that opens a field are left alone: they take the focus and hand it
		     back. -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="tools"
			onmousedown={(event) => {
				if (!(event.target as Element).closest('[aria-haspopup]')) event.preventDefault();
			}}
		>
			<ToolBar
				{editor}
				card={picked}
				onaddcolumn={() => ask({ what: 'new-column' })}
				onrename={(card) => ask({ what: 'card', id: card.id, title: card.title })}
				oncomment={comment}
				onleave={toBoard}
			/>
		</div>
		<!-- data: the columns and their cards; the board says itself when it has no column -->
		<Board {editor} label={title()} {footer} {empty} />
	</div>
</LiveFrame>

<NameDialog
	bind:open
	title={naming.what === 'new-column'
		? m.kanban_new_column()
		: naming.what === 'column'
			? m.kanban_rename_column()
			: m.kanban_rename_card()}
	label={naming.what === 'card' ? m.field_title() : m.project_name()}
	action={naming.what === 'new-column' ? m.kanban_add_column() : m.action_save()}
	value={naming.what === 'new-column' ? '' : naming.what === 'column' ? naming.name : naming.title}
	maxlength={naming.what === 'card' ? LIMITS.kanbanCardTitle : LIMITS.kanbanColumnName}
	returnFocus={back}
	onsave={save}
/>

<style>
	.screen {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
	}
	/* The tile's head: its tools, flat on the view's ground (no floating bar). */
	.tools {
		flex: none;
		padding: 4px 12px 4px calc(12px + var(--screen-lead, 0px));
		overflow-x: auto;
	}
	/* The board's own geometry, simplified: the tools' row, then columns side by side from the
	   middle, each as wide as a column and as high as a few cards. */
	.loading {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		gap: 12px;
		padding: 48px 12px 16px;
		overflow: hidden;
	}
	.loading :global(.column) {
		flex: none;
		width: 300px;
	}
</style>
