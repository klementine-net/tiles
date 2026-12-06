<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import ShareNetwork from 'phosphor-svelte/lib/ShareNetwork';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import type { Kind } from '#lib/kinds/records.js';
	import TileAction from '#lib/live/tile-action.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { usePlace } from '#lib/place.svelte.js';
	import ShareDialog from './share-dialog.svelte';

	/**
	 * „Share“ in a tile's bar: opens the dialog that makes its link, and says „Shared“ for as long
	 * as it has one. It is there only where it can do something: a kind that can be shared, in a
	 * Tiles that has a place to share to (convex/sharing.ts), and never on a template.
	 */
	let { tile }: { tile: { id: Id<'artifacts'>; kind: Kind; title: string } } = $props();

	const place = usePlace();
	const sharing = useQuery(api.sharing.state, () => ({ artifactId: tile.id }));
	const link = $derived(
		sharing.data?.link && sharing.data.link.expiresAt > Date.now() ? sharing.data.link : null
	);
	const to = $derived(sharing.data?.to ?? null);
	const offered = $derived(!place.filed?.template && (to !== null || link !== null));

	let open = $state(false);
	let key = $state<HTMLButtonElement | null>(null);
</script>

{#if offered}
	<TileAction
		bind:ref={key}
		id="share"
		side="top"
		label={link ? m.share_shared() : m.share()}
		icon={ShareNetwork}
		weight={link ? 'fill' : undefined}
		onselect={() => (open = true)}
		takesFocus
	/>
	<ShareDialog bind:open {tile} {to} {link} returnFocus={() => key} />
{/if}
