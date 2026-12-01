<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { codeOf, dateTime, dayTime, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemFooter,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';
	import { Middot } from '#lib/registry/ui/middot/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';

	/**
	 * One version in a tile's History: when it was kept, who changed the tile in that session
	 * (or that it is what was there before a restore), and Restore, which is undone from its
	 * toast. The version the tile holds now says so instead of offering Restore. A failed
	 * restore says so on the row, with the retry.
	 */
	let {
		version,
		restoring
	}: {
		version: {
			id: Id<'snapshots'>;
			takenAt: number;
			cause: 'edits' | 'restore';
			by: { kind: 'agent' | 'person'; name: string }[];
			current: boolean;
		};
		/** A restore is running on this tile: the row waits. */
		restoring: boolean;
	} = $props();

	const client = useConvexClient();
	const when = $derived(dayTime(version.takenAt));
	const who = $derived(
		version.by
			.map((by) => (by.kind === 'agent' ? m.panel_by_agent({ name: by.name }) : by.name))
			.join(', ')
	);

	let busy = $state(false);
	let failure = $state<string | null>(null);

	async function restore() {
		if (busy) return;
		busy = true;
		failure = null;
		try {
			const { before } = await client.mutation(api.history.restore, { versionId: version.id });
			toast({
				verb: m.toast_version_restored(),
				title: when,
				action: {
					label: m.action_undo(),
					onClick: () =>
						void client.mutation(api.history.restore, { versionId: before }).catch((e) => {
							toast({ title: errorText(codeOf(e)), variant: 'butter' });
						})
				}
			});
		} catch (e) {
			failure = errorText(codeOf(e));
		} finally {
			busy = false;
		}
	}
</script>

<Item>
	<ItemContent>
		<ItemTitle title={dateTime(version.takenAt)}>{when}</ItemTitle>
		<!-- no spaces between the parts: the dot brings its own -->
		<ItemDescription
			>{#if version.current}{m.history_current()}{#if who}<Middot
					/>{/if}{/if}{#if version.cause === 'restore'}{m.history_before_restore()}{:else}{who}{/if}</ItemDescription
		>
	</ItemContent>
	{#if !version.current}
		<ItemActions>
			<Button
				size="xs"
				variant="secondary"
				loading={busy}
				disabled={restoring && !busy}
				onclick={restore}>{m.action_restore()}</Button
			>
		</ItemActions>
	{/if}
	{#if failure}
		<!-- this restore failed: what happened, and the way to run it again -->
		<ItemFooter role="alert">
			<span class="text-caption text-danger-ink">{failure}</span>
			<Button size="xs" variant="secondary" onclick={restore}>{m.action_retry()}</Button>
		</ItemFooter>
	{/if}
</Item>
