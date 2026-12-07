<script lang="ts">
	import { Store } from '@klementine/svelte-draw/core';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Note } from '#lib/comments/note.js';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import AskAgent from '#lib/components/ask-agent.svelte';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import LiveFrame from '#lib/live/frame.svelte';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { offerExport } from '#lib/tile-export.svelte.js';
	import { isQuery } from '#lib/queries/sql.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';
	import { useReorder } from '../reorder.svelte.js';
	import { isLinked, KIND_TABLES, type Table } from '../tables.js';
	import Card from './card.svelte';
	import CardDialog from './card-dialog.svelte';
	import CardGrid from './card-grid.svelte';
	import { DASHBOARD_ENDING, toDashboardFile } from './file.js';
	import { cardName } from './labels.js';
	import { inOrder, type CardRecord } from './model.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { moveCard, type CardInput } from './ops.js';
	import { dashboardSync } from './sync-rules.js';

	/**
	 * One dashboard: cards an agent puts on and the team arranges in place. Each card is a
	 * number, a chart, a table or a note; the data cards read a sheet's range, live, or run a
	 * query through one of the workspace's connections.
	 * What a person changes (a card's edit, its width, its place, taking it off) is saved as they
	 * go; what anyone else changes shows up without a reload. The frame around it
	 * (live-frame.svelte) holds the bar at the foot and the states; this adds the cards, the line
	 * for the agent while there are none, and its file for the tile menu's Export.
	 */
	let { id }: { id: string } = $props();

	const client = useConvexClient();
	const store = new Store<CardRecord>();
	let changes = $state(0);
	$effect(() => store.listen(() => changes++));
	const cards = $derived.by(() => {
		void changes;
		return inOrder(store.snapshot());
	});
	const live = useLive(() => id, { store, ...dashboardSync });

	// Comments: on a card (asked for from its menu) or on the whole dashboard. A card's open
	// threads show as a pin on it.
	const room = useRoom();
	const panel = useSidePanel();
	const notes = useQuery(api.notes.list, () => ({ artifactId: id }));
	const onCards = $derived.by(() => {
		const byCard: Record<string, Note[]> = {};
		for (const note of notes.data ?? []) {
			if (note.parentId || !note.on) continue;
			(byCard[note.on.record] ??= []).push(note);
		}
		return byCard;
	});
	$effect(() =>
		room.point({
			// A dashboard has no picked card: a comment is aimed at one from the card's own menu.
			picked: () => null,
			show: (on) =>
				document
					.querySelector(`[data-card="${CSS.escape(on.record)}"]`)
					?.scrollIntoView({ block: 'nearest' }),
			has: (on) => {
				void changes;
				return !live.loaded || store.get(on.record) !== undefined;
			},
			name: (on) => {
				void changes;
				const card = store.get(on.record);
				return card && (card.title.trim() || cardName(card.kind));
			}
		})
	);
	function comment(card: CardRecord) {
		room.ask({ record: card.id, about: card.title.trim() || cardName(card.kind) });
		if (panel?.view !== 'comments') panel?.show('comments');
	}

	// The workspace's connections by id, for „From …“ under a card that runs a query.
	const connectionList = useQuery(api.connections.list, () =>
		live.head && cards.some((card) => isQuery(card.data))
			? { workspaceId: live.head.workspaceId }
			: 'skip'
	);
	const connections = $derived(
		new Map((connectionList.data ?? []).map((c) => [c.id as string, c.name]))
	);

	// The dialog a card is changed in (an agent puts cards on; a person edits them).
	let dialog = $state<{ open: boolean; card?: CardRecord }>({ open: false });
	const edit = (card: CardRecord) => (dialog = { open: true, card });

	function save(input: CardInput) {
		if (!dialog.card) return;
		// The card as it is now keeps its place and its width: the dialog changes neither, and
		// someone may have moved or widened it while the dialog was open. One someone took off
		// meanwhile comes back in its place, changed.
		const { id: key, order, width } = store.get(dialog.card.id) ?? dialog.card;
		store.put([{ id: key, type: 'card', order, ...input, width } as CardRecord], 'user');
	}

	function move(card: CardRecord, by: -1 | 1) {
		const moved = moveCard(cards, card.id, by);
		if (moved.length > 0) store.put(moved, 'user');
	}

	// Dragging a card by its head to another place: the pointer's way to move one.
	const reorder = useReorder({
		type: 'card',
		records: () => cards,
		axis: () => 'x',
		image: (cardId) => document.querySelector(`[data-card="${cardId}"]`),
		onmove: (moved) => store.put(moved, 'user')
	});

	// Taken off at once; the toast brings it back as it was, in its place, also when the person
	// has left the dashboard by then.
	function remove(card: CardRecord) {
		store.remove([card.id], 'user');
		toast({
			verb: m.toast_removed(),
			title: card.title || cardName(card.kind),
			action: {
				label: m.action_undo(),
				onClick: () => void live.change(card.id, (now) => (now ? undefined : card))
			}
		});
	}

	const title = () => live.head?.title ?? m.kind_dashboard();

	/**
	 * The dashboard as a file, with the numbers every card shows right now: a card that reads a
	 * sheet is read out once more, and a query's latest answer is written, so the file shows what
	 * the dashboard showed.
	 */
	async function download() {
		const read = await Promise.all(
			cards.map(async (card): Promise<[string, Table] | undefined> => {
				if (isQuery(card.data)) {
					const query = card.data;
					try {
						const answer = await client.query(api.queries.result, {
							artifactId: id,
							card: card.id
						});
						const own =
							answer && answer.sql === query.sql && answer.connectionId === query.connection;
						return own && answer.rows ? [card.id, JSON.parse(answer.rows) as Table] : undefined;
					} catch {
						// An answer that cannot be read leaves its card without rows in the file.
						return undefined;
					}
				}
				if (!card.data || !isLinked(card.data)) return undefined;
				try {
					const [head, stored] = await Promise.all([
						client.query(api.live.get, { artifactId: card.data.sheet }),
						client.query(api.live.records, { artifactId: card.data.sheet })
					]);
					const reader = await KIND_TABLES[head.kind]?.();
					return reader
						? [card.id, reader(stored.records, card.data.range, card.data.aggregate).rows]
						: undefined;
				} catch {
					// A sheet that cannot be read leaves its card without rows in the file.
					return undefined;
				}
			})
		);
		const tables = new Map(read.filter((entry) => entry !== undefined));
		downloadFile(
			`${fileName(title(), 'dashboard')}${DASHBOARD_ENDING}`,
			JSON.stringify(toDashboardFile(title(), cards, tables), null, '\t'),
			'application/json'
		);
	}

	// Its ways to export, for the tile menu (Export) and ⌘K.
	offerExport(() => ({
		ready: live.loaded,
		ways: [{ id: 'file', label: m.action_download(), run: () => void download() }]
	}));
</script>

<LiveFrame {live} errorTitle={m.dash_error_title()} contentErrorTitle={m.dash_cards_error_title()}>
	<div class="page">
		{#if cards.length === 0}
			<!-- empty: no cards yet; an agent puts them on, and the key that copies its prompt -->
			<div class="empty">
				<AskAgent
					icon={ChartBar}
					title={m.dash_empty_title()}
					description={m.dash_empty_body()}
					words={m.dash_empty_words({ title: title(), id })}
				/>
			</div>
		{:else}
			<!-- data: the cards in their order, three columns on a desk, fewer where it is narrow -->
			<CardGrid>
				{#each cards as card, i (card.id)}
					<div class="place" style:--span={card.width} animate:glide in:arrive out:leave>
						<Card
							{card}
							dashboard={id}
							{connections}
							first={i === 0}
							last={i === cards.length - 1}
							comments={onCards[card.id]}
							onedit={() => edit(card)}
							oncomment={() => comment(card)}
							onmove={(by) => move(card, by)}
							onwidth={(width) => store.put([{ ...card, width }], 'user')}
							onremove={() => remove(card)}
							drag={{
								handle: reorder.source(card.id),
								target: reorder.target(card.id),
								dragging: reorder.dragging === card.id,
								drop: reorder.over?.id === card.id ? reorder.over.side : undefined
							}}
						/>
					</div>
				{/each}
			</CardGrid>
		{/if}
	</div>
</LiveFrame>

{#if live.head && dialog.card}
	<CardDialog
		bind:open={dialog.open}
		card={dialog.card}
		workspaceId={live.head.workspaceId}
		self={id}
		onsave={save}
	/>
{/if}

<style>
	.page {
		position: absolute;
		inset: 0;
		overflow-y: auto;
		padding: 20px 24px 48px;
		container: dashboard / inline-size;
	}
	/* In the middle of the view, as a page's and a kanban's empty state is. */
	.empty {
		display: grid;
		place-items: center;
		min-height: 100%;
	}
	@media (width < 40rem) {
		.page {
			padding: 12px 12px 40px;
		}
	}
</style>
