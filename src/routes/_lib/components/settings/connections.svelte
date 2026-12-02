<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Field,
		FieldDescription,
		FieldError,
		FieldGroup,
		FieldLabel
	} from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { ItemGroup } from '#lib/registry/ui/item/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import ConnectionRow from './connection-row.svelte';

	/**
	 * Settings, Connections: the databases this workspace's dashboards read, each through its MCP
	 * server. A connection is added with the server's address and a token; the server is reached
	 * and its tools listed before it is kept, so what is wrong is said under the field it is
	 * about. The token goes to the server side once and is never shown again.
	 */
	let { workspaceId }: { workspaceId: Id<'workspaces'> } = $props();

	const client = useConvexClient();
	const connections = useQuery(api.connections.list, () => ({ workspaceId }));

	let name = $state('');
	let url = $state('');
	let token = $state('');
	let adding = $state(false);
	let problem = $state<{ at: 'name' | 'url' | 'token'; text: string } | undefined>();

	// Each refusal is said under the field it is about; what is about the server goes under its address.
	const fieldOf = (code: string | undefined): 'name' | 'url' | 'token' =>
		code === 'name_invalid' ? 'name' : code === 'connection_token_refused' ? 'token' : 'url';

	async function add(event: SubmitEvent) {
		event.preventDefault();
		adding = true;
		problem = undefined;
		try {
			await client.action(api.connections.add, { workspaceId, name, url, token });
			name = '';
			url = '';
			token = '';
		} catch (e) {
			const code = codeOf(e);
			problem = { at: fieldOf(code), text: errorText(code) };
		} finally {
			adding = false;
		}
	}
</script>

<section class="flex flex-col gap-5">
	<header class="flex flex-col gap-1">
		<h2 id="connections-title" class="text-headline">{m.conn_title()}</h2>
		<p class="text-body text-cream-ink-2">{m.conn_body()}</p>
	</header>

	<form class="flex flex-col gap-4" onsubmit={add} novalidate>
		<FieldGroup>
			<Field>
				<FieldLabel for="connection-name">{m.conn_name_label()}</FieldLabel>
				<Input
					id="connection-name"
					bind:value={name}
					maxlength={LIMITS.connectionName}
					autocomplete="off"
					placeholder={m.conn_name_placeholder()}
					aria-invalid={problem?.at === 'name' ? true : undefined}
				/>
				{#if problem?.at === 'name'}<FieldError>{problem.text}</FieldError>{/if}
			</Field>
			<Field>
				<FieldLabel for="connection-url">{m.conn_url_label()}</FieldLabel>
				<Input
					id="connection-url"
					bind:value={url}
					type="url"
					maxlength={LIMITS.connectionUrl}
					autocomplete="off"
					spellcheck={false}
					aria-describedby="connection-url-hint"
					aria-invalid={problem?.at === 'url' ? true : undefined}
				/>
				{#if problem?.at === 'url'}
					<FieldError>{problem.text}</FieldError>
				{:else}
					<FieldDescription id="connection-url-hint">{m.conn_url_hint()}</FieldDescription>
				{/if}
			</Field>
			<Field>
				<FieldLabel for="connection-token">{m.conn_token_label()}</FieldLabel>
				<Input
					id="connection-token"
					bind:value={token}
					type="password"
					maxlength={LIMITS.connectionToken}
					autocomplete="off"
					spellcheck={false}
					aria-describedby="connection-token-hint"
					aria-invalid={problem?.at === 'token' ? true : undefined}
				/>
				{#if problem?.at === 'token'}
					<FieldError>{problem.text}</FieldError>
				{:else}
					<FieldDescription id="connection-token-hint">{m.conn_token_hint()}</FieldDescription>
				{/if}
			</Field>
		</FieldGroup>
		<div>
			<Button type="submit" variant="primary" loading={adding}>{m.conn_add()}</Button>
		</div>
	</form>

	{#if connections.isLoading}
		<!-- loading: two rows' geometry, as the tokens' -->
		<div class="flex flex-col gap-3" aria-hidden="true">
			<Skeleton class="h-14 w-full" />
			<Skeleton class="h-14 w-full" />
		</div>
	{:else if connections.error}
		<!-- error: the list didn't load -->
		<LoadError title={m.conn_error_title()} description={errorText(codeOf(connections.error))} />
	{:else if connections.data.length === 0}
		<!-- empty: no database yet; the form above is the way -->
		<p class="text-caption text-cream-ink-3">{m.conn_empty()}</p>
	{:else}
		<!-- data: the workspace's connections -->
		<ItemGroup class="-mx-3" aria-labelledby="connections-title">
			{#each connections.data as connection (connection.id)}
				<ConnectionRow {connection} />
			{/each}
		</ItemGroup>
	{/if}
</section>
