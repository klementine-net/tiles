<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import Robot from 'phosphor-svelte/lib/Robot';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { ago, codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemMedia,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';

	let { token }: { token: { id: Id<'tokens'>; name: string; lastUsedAt?: number } } = $props();

	const client = useConvexClient();
	let busy = $state(false);
	let error = $state<string | undefined>();

	async function revoke() {
		busy = true;
		error = undefined;
		try {
			await client.mutation(api.tokens.revoke, { tokenId: token.id });
		} catch (e) {
			error = errorText(codeOf(e));
			busy = false;
		}
	}
</script>

<!-- One token, as a member is a row: its name and when it was last used; revoking is local to
     the row (busy, error, retry). -->
<Item size="sm">
	<ItemMedia variant="icon"><Robot aria-hidden="true" /></ItemMedia>
	<ItemContent>
		<ItemTitle>{token.name}</ItemTitle>
		<ItemDescription>
			{token.lastUsedAt ? m.tokens_used({ when: ago(token.lastUsedAt) }) : m.tokens_unused()}
		</ItemDescription>
		{#if error}<ItemDescription class="text-danger-ink">{error}</ItemDescription>{/if}
	</ItemContent>
	<ItemActions>
		<Button size="sm" variant="quiet" loading={busy} onclick={revoke}>
			{error ? m.action_retry() : m.tokens_revoke()}
		</Button>
	</ItemActions>
</Item>
