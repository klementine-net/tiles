<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import ConfirmDialog from '#lib/components/confirm-dialog.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { ago, codeOf, errorText } from '#lib/i18n.js';
	import { KIND, type Kind } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemFooter,
		ItemMedia,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';
	import { Middot } from '#lib/registry/ui/middot/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';

	/**
	 * One tile in the trash: its glyph and title (not a link: a tile in the trash does not
	 * open), when it was trashed and when it goes for good, then Restore and Delete for good
	 * (which asks first). While one runs the row waits; a failed one says so on the row, with
	 * the retry.
	 */
	let {
		tile
	}: {
		tile: { id: Id<'artifacts'>; kind: Kind; title: string; template: boolean; trashedAt: number };
	} = $props();

	const client = useConvexClient();
	const DAY_MS = 24 * 60 * 60 * 1000;
	const Icon = $derived(KIND[tile.kind].icon);
	const daysLeft = $derived(
		Math.max(0, Math.ceil((tile.trashedAt + LIMITS.trashDays * DAY_MS - Date.now()) / DAY_MS))
	);
	const left = $derived(
		daysLeft === 0
			? m.trash_left_today()
			: daysLeft === 1
				? m.trash_left_one()
				: m.trash_left_other({ count: daysLeft })
	);

	let busy = $state<'restore' | null>(null);
	let failure = $state<{ text: string; retry: () => void } | null>(null);
	let confirming = $state(false);
	let menuKey = $state<HTMLButtonElement | null>(null);

	async function restore() {
		if (busy) return;
		busy = 'restore';
		failure = null;
		try {
			await client.mutation(api.artifacts.restore, { artifactId: tile.id });
			const { id, title } = tile;
			toast({
				verb: m.toast_restored(),
				title,
				action: {
					label: m.action_open(),
					onClick: () => void goto(resolve('/(member)/a/[id]', { id }))
				}
			});
		} catch (e) {
			failure = { text: errorText(codeOf(e)), retry: () => void restore() };
		} finally {
			busy = null;
		}
	}

	async function deleteForGood() {
		const { title } = tile;
		await client.mutation(api.artifacts.deleteForGood, { artifactId: tile.id });
		toast({ verb: m.toast_deleted(), title });
	}
</script>

<Item>
	<ItemMedia variant="icon"><Icon aria-hidden="true" /></ItemMedia>
	<ItemContent>
		<ItemTitle>{tile.title}</ItemTitle>
		<!-- no spaces between the parts: the dot brings its own -->
		<ItemDescription
			>{tile.template ? m.trash_template() : KIND[tile.kind].name()}<Middot />{m.trash_trashed({
				when: ago(tile.trashedAt)
			})}<Middot />{left}</ItemDescription
		>
	</ItemContent>
	<!-- on a phone the keys take a line of their own, so the title keeps the width -->
	<ItemActions class="max-sm:basis-full max-sm:justify-end">
		<Button size="xs" variant="secondary" loading={busy === 'restore'} onclick={restore}
			>{m.action_restore()}</Button
		>
		<Button
			bind:ref={menuKey}
			size="xs"
			variant="quiet"
			class="text-danger-ink"
			disabled={busy !== null}
			onclick={() => (confirming = true)}>{m.action_delete_for_good()}</Button
		>
	</ItemActions>
	{#if failure}
		<!-- this row's action failed: what happened, and the way to run it again -->
		<ItemFooter role="alert">
			<span class="text-caption text-danger-ink">{failure.text}</span>
			<Button size="xs" variant="secondary" onclick={failure.retry}>{m.action_retry()}</Button>
		</ItemFooter>
	{/if}
</Item>

<ConfirmDialog
	bind:open={confirming}
	title={m.trash_delete_title({ title: tile.title })}
	body={m.trash_delete_body()}
	action={m.action_delete_for_good()}
	onconfirm={deleteForGood}
	returnFocus={() => menuKey}
/>
