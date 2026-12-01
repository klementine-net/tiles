<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { useQuery } from 'convex-svelte';
	import CaretUpDown from 'phosphor-svelte/lib/CaretUpDown';
	import { api } from '#convex/_generated/api.js';
	import { useAccount } from '#lib/account.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * The workspace the person is in, by name; with more than one, the key that switches. A
	 * person with one workspace of their own sees nothing here: there is nothing to tell
	 * apart. Switching goes Home, since the page being left belongs to the other workspace.
	 */
	const account = useAccount();
	const me = useQuery(api.account.me, () => (account.state.status === 'ready' ? {} : 'skip'));
	const workspaces = $derived(me.data?.workspaces ?? []);
	const current = $derived(
		account.state.status === 'ready'
			? workspaces.find((w) => w.id === (account.state as { workspaceId: string }).workspaceId)
			: undefined
	);

	async function open(id: string) {
		const workspace = workspaces.find((w) => w.id === id);
		if (!workspace || workspace.id === current?.id) return;
		account.open(workspace.id);
		await goto(resolve('/'));
	}
</script>

{#if current && workspaces.length > 1}
	<!-- several workspaces: the name is the key that switches -->
	<DropdownMenu>
		<DropdownMenuTrigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="quiet"
					size="sm"
					class="w-full justify-between"
					aria-label={`${m.workspace_switch()}: ${current.name}`}
				>
					<span class="truncate">{current.name}</span>
					<CaretUpDown aria-hidden="true" />
				</Button>
			{/snippet}
		</DropdownMenuTrigger>
		<DropdownMenuContent side="bottom" align="start">
			<DropdownMenuRadioGroup value={current.id} onValueChange={open}>
				{#each workspaces as workspace (workspace.id)}
					<DropdownMenuRadioItem value={workspace.id}>{workspace.name}</DropdownMenuRadioItem>
				{/each}
			</DropdownMenuRadioGroup>
		</DropdownMenuContent>
	</DropdownMenu>
{:else if current?.shared}
	<!-- one workspace, shared with others: say which, so nobody wonders where things land -->
	<p class="truncate px-2.5 text-tab text-cream-ink-2">{current.name}</p>
{/if}
