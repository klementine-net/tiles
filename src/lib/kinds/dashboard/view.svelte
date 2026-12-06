<script lang="ts">
	import { Store } from '@klementine/svelte-draw/core';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import Plus from 'phosphor-svelte/lib/Plus';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Note } from '#lib/comments/note.js';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import LiveFrame from '#lib/live/frame.svelte';
	import TileAction from '#lib/live/tile-action.svelte';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { isQuery } from '#lib/queries/sql.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';
	import { makeRoom } from '../keys.js';
	import { useReorder } from '../reorder.svelte.js';
	import { isLinked, KIND_TABLES, type Table } from '../tables.js';
	import Card from './card.svelte';
	import CardDialog from './card-dialog.svelte';
	import CardGrid from './card-grid.svelte';
	import { DASHBOARD_ENDING, toDashboardFile } from './file.js';
	import { CARD_ICONS, CARD_LABELS, cardName } from './labels.js';
	import {
		CARD_KINDS,
		cardId,
		DASHBOARD_LIMITS,
		inOrder,
		type CardKind,
		type CardRecord
	} from './model.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { moveCard, type CardInput } from './ops.js';
	import { dashboardSync } from './sync-rules.js';

	/**
	 * One dashboard: cards the team and its agents arrange in place. Each card is a number, a
	 * chart, a table or a note; the data cards read a sheet's range, live, or run a query
	 * through one of the workspace's connections.
	 * What a person changes (a new card, an edit, its width, its place, taking it off) is saved as
	 * they go; what anyone else changes shows up without a reload. The frame around it
	 * (live-frame.svelte) holds the bar and the states; this adds the cards, „Add card“ and
	 * Download.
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

	const full = $derived(cards.length >= DASHBOARD_LIMITS.cards);

	// The workspace's connections by id, for „From …“ under a card that runs a query.
	const connectionList = useQuery(api.connections.list, () =>
		live.head && cards.some((card) => isQuery(card.data))
			? { workspaceId: live.head.workspaceId }
			: 'skip'
	);
	const connections = $derived(
		new Map((connectionList.data ?? []).map((c) => [c.id as string, c.name]))
	);

	// The dialog: a new card of a kind, or one card to change.
	let dialog = $state<{ open: boolean; kind: CardKind; card?: CardRecord }>({
		open: false,
		kind: 'stat'
	});
	const add = (kind: CardKind) => (dialog = { open: true, kind });
	// The kinds of card to add, as the bar's key, the empty dashboard's key and ⌘K list them.
	const cardWays = CARD_KINDS.map((kind) => ({
		id: kind,
		label: CARD_LABELS[kind](),
		icon: CARD_ICONS[kind],
		run: () => void add(kind)
	}));
	const edit = (card: CardRecord) => (dialog = { open: true, kind: card.kind, card });

	function save(input: CardInput) {
		// The card as it is now keeps its place and its width: the dialog changes neither, and
		// someone may have moved or widened it while the dialog was open.
		const editing = dialog.card && store.get(dialog.card.id);
		if (editing) {
			const { id: cardId, order, width } = editing;
			store.put([{ id: cardId, type: 'card', order, ...input, width } as CardRecord], 'user');
			return;
		}
		const { orders, rekeyed } = makeRoom(cards, cards.length);
		const card = { id: cardId(), type: 'card', order: orders[0], ...input } as CardRecord;
		store.put([...rekeyed, card], 'user');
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
</script>

{#snippet kinds()}
	{#each cardWays as way (way.id)}
		<DropdownMenuItem onSelect={way.run}>
			<way.icon aria-hidden="true" />{way.label}
		</DropdownMenuItem>
	{/each}
{/snippet}

<LiveFrame {live} errorTitle={m.dash_error_title()} contentErrorTitle={m.dash_cards_error_title()}>
	{#snippet actions()}
		<TileAction
			id="add-card"
			label={m.dash_add()}
			icon={Plus}
			ways={cardWays}
			disabled={!live.loaded || full}
			takesFocus
		/>
		<TileAction
			id="download"
			label={m.action_download()}
			icon={DownloadSimple}
			onselect={() => void download()}
			disabled={!live.loaded}
		/>
	{/snippet}
	<div class="page">
		{#if cards.length === 0}
			<!-- empty: no cards yet; what goes here, and the way to the first one -->
			<Empty class="py-16">
				<EmptyHeader>
					<EmptyMedia variant="icon" tint="cream"><ChartBar aria-hidden="true" /></EmptyMedia>
					<EmptyTitle>{m.dash_empty_title()}</EmptyTitle>
					<EmptyDescription>{m.dash_empty_body()}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<DropdownMenu>
						<DropdownMenuTrigger>
							{#snippet child({ props })}
								<Button {...props} variant="primary" size="sm">
									<Plus aria-hidden="true" />{m.dash_add()}
								</Button>
							{/snippet}
						</DropdownMenuTrigger>
						<DropdownMenuContent side="bottom" align="center">{@render kinds()}</DropdownMenuContent
						>
					</DropdownMenu>
				</EmptyContent>
			</Empty>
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

{#if live.head}
	<CardDialog
		bind:open={dialog.open}
		card={dialog.card}
		kind={dialog.kind}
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
	@media (width < 40rem) {
		.page {
			padding: 12px 12px 40px;
		}
	}
</style>
