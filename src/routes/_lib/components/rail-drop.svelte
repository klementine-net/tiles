<script lang="ts">
	import type { Snippet } from 'svelte';
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { carriesTile, readTileDrag, type TileDrag } from '#lib/tile-drag.js';
	import { sayTrashed } from '#lib/trashed.js';

	/**
	 * A place in the rail a tile can be dropped on (dragged from a list: #lib/tile-drag). A
	 * project files it there, the Trash puts it in the trash; either says so in a toast with
	 * Undo. The same as the tile menu's Move and Move to trash, which stay the way that needs
	 * no pointer.
	 */
	let {
		target,
		children
	}: {
		target: { kind: 'project'; id: Id<'projects'>; name: string } | { kind: 'trash' };
		children: Snippet;
	} = $props();

	const client = useConvexClient();
	let over = $state(false);

	const failed = (e: unknown) => toast({ title: errorText(codeOf(e)), variant: 'butter' });

	async function drop(tile: TileDrag) {
		try {
			if (target.kind === 'trash') {
				await client.mutation(api.artifacts.trash, { artifactId: tile.id });
				toast({
					verb: m.toast_trashed(),
					title: tile.title,
					action: {
						label: m.action_undo(),
						onClick: () =>
							void client.mutation(api.artifacts.restore, { artifactId: tile.id }).catch(failed)
					}
				});
				// The tile's own page, if it is open, has nothing left to show (trashed.ts).
				sayTrashed(tile.id);
				return;
			}
			if (tile.projectId === target.id) return;
			await client.mutation(api.artifacts.move, { artifactId: tile.id, projectId: target.id });
			const back = tile.projectId ?? null;
			toast({
				verb: m.toast_filed({ project: target.name }),
				title: tile.title,
				action: {
					label: m.action_undo(),
					onClick: () =>
						void client
							.mutation(api.artifacts.move, { artifactId: tile.id, projectId: back })
							.catch(failed)
				}
			});
		} catch (e) {
			failed(e);
		}
	}
</script>

<div
	class="drop"
	role="presentation"
	data-over={over || undefined}
	ondragenter={(e) => {
		if (!carriesTile(e)) return;
		e.preventDefault();
		over = true;
	}}
	ondragover={(e) => {
		if (!carriesTile(e)) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		over = true;
	}}
	ondragleave={(e) => {
		const to = e.relatedTarget as Node | null;
		if (!to || !(e.currentTarget as HTMLElement).contains(to)) over = false;
	}}
	ondrop={(e) => {
		over = false;
		const tile = readTileDrag(e);
		if (!tile) return;
		e.preventDefault();
		void drop(tile);
	}}
>
	{@render children()}
</div>

<style>
	/* Where a tile would land: the place's own pill, outlined in the focus colour. */
	.drop {
		border-radius: 10px;
	}
	.drop[data-over] {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
		background: var(--surface);
	}
</style>
