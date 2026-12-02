<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import Database from 'phosphor-svelte/lib/Database';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import ConfirmDialog from '#lib/components/confirm-dialog.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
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
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/registry/ui/select/index.js';

	let {
		connection
	}: {
		connection: {
			id: Id<'connections'>;
			name: string;
			address: string;
			tool: string;
			tools: { name: string; description?: string }[];
		};
	} = $props();

	const client = useConvexClient();
	let busy = $state(false);
	let error = $state<string | undefined>();
	let confirming = $state(false);
	let removeKey = $state<HTMLButtonElement | null>(null);
	const tools = $derived(connection.tools.map((t) => ({ value: t.name, label: t.name })));

	async function setTool(tool: string) {
		if (tool === connection.tool) return;
		busy = true;
		error = undefined;
		try {
			await client.mutation(api.connections.setTool, { connectionId: connection.id, tool });
		} catch (e) {
			error = errorText(codeOf(e));
		} finally {
			busy = false;
		}
	}

	// Asked first: the token is not kept anywhere, so a removed connection cannot come back by Undo.
	const remove = () =>
		client.mutation(api.connections.remove, { connectionId: connection.id }).then(() => undefined);
</script>

<!-- One connection, as a token is a row: its name and address, the tool its queries run with
     (a choice when the server listed more than one), and Remove, asked first. What fails is said
     on the row. -->
<Item size="sm">
	<ItemMedia variant="icon"><Database aria-hidden="true" /></ItemMedia>
	<ItemContent class="min-w-0">
		<ItemTitle>{connection.name}</ItemTitle>
		<ItemDescription class="truncate">{connection.address}</ItemDescription>
		{#if tools.length > 1}
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
				<span class="text-caption whitespace-nowrap text-cream-ink-2">{m.conn_tool()}</span>
				<Select
					type="single"
					items={tools}
					value={connection.tool}
					onValueChange={(value) => void setTool(value)}
					disabled={busy}
				>
					<SelectTrigger
						size="sm"
						class="w-auto min-w-36"
						aria-label={m.conn_tool_label({ name: connection.name })}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{#each tools as tool (tool.value)}
							<SelectItem value={tool.value} label={tool.label} />
						{/each}
					</SelectContent>
				</Select>
			</div>
		{:else}
			<ItemDescription
				>{m.conn_tool()} <code class="font-mono">{connection.tool}</code></ItemDescription
			>
		{/if}
		{#if error}<ItemDescription class="text-danger-ink">{error}</ItemDescription>{/if}
	</ItemContent>
	<ItemActions>
		<Button bind:ref={removeKey} size="sm" variant="quiet" onclick={() => (confirming = true)}>
			{m.conn_remove()}
		</Button>
	</ItemActions>
</Item>

<ConfirmDialog
	bind:open={confirming}
	title={m.conn_remove_title({ name: connection.name })}
	body={m.conn_remove_body()}
	action={m.conn_remove()}
	onconfirm={remove}
	returnFocus={() => removeKey}
/>
