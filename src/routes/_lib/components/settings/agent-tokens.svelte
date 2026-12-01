<script lang="ts">
	import { page } from '$app/state';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { Copier } from '#lib/clipboard.svelte.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Card, CardContent, CardSub, CardTitle } from '#lib/registry/ui/card/index.js';
	import { Field, FieldError, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { Input } from '#lib/registry/ui/input/index.js';
	import { ItemGroup } from '#lib/registry/ui/item/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import TokenRow from './token-row.svelte';

	let { workspaceId }: { workspaceId: Id<'workspaces'> } = $props();

	const client = useConvexClient();
	const tokens = useQuery(api.tokens.list, () => ({ workspaceId }));
	const claudeCopier = new Copier();
	const codexCopier = new Copier();

	let name = $state('');
	let creating = $state(false);
	let createError = $state<string | undefined>();
	// The token just made: shown once, then only its hash exists. The card goes with it when it is
	// revoked, so it never offers commands that no longer work.
	let made = $state<{ id: Id<'tokens'>; token: string } | null>(null);
	const fresh = $derived(
		made && (!tokens.data || tokens.data.some((t) => t.id === made?.id)) ? made.token : null
	);

	// The two ways in: Claude Code keeps the token in its own settings; Codex reads it from an
	// environment variable (`--bearer-token-env-var`), so its first line goes into the shell profile.
	const url = $derived(`${page.url.origin}/mcp`);
	const claude = $derived(
		fresh
			? `claude mcp add --transport http tiles ${url} --header "Authorization: Bearer ${fresh}"`
			: ''
	);
	const codex = $derived(
		fresh
			? `export TILES_TOKEN="${fresh}"\ncodex mcp add tiles --url ${url} --bearer-token-env-var TILES_TOKEN`
			: ''
	);
	const ways = $derived([
		{ label: m.tokens_claude(), note: '', text: claude, copier: claudeCopier },
		{ label: m.tokens_codex(), note: m.tokens_codex_note(), text: codex, copier: codexCopier }
	]);

	// 32 random bytes, base64url, with a prefix secret scanners can recognise.
	function newToken(): string {
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		const b64 = btoa(String.fromCharCode(...bytes));
		return 'tiles_' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		creating = true;
		createError = undefined;
		const token = newToken();
		try {
			const id = await client.mutation(api.tokens.create, { workspaceId, name, token });
			made = { id, token };
			name = '';
		} catch (e) {
			createError = errorText(codeOf(e));
		} finally {
			creating = false;
		}
	}
</script>

<section class="flex flex-col gap-5">
	<header class="flex flex-col gap-1">
		<h2 id="tokens-title" class="text-headline">{m.tokens_title()}</h2>
		<p class="text-body text-cream-ink-2">{m.tokens_body()}</p>
	</header>

	<form class="flex items-end gap-3" onsubmit={create}>
		<Field class="flex-1">
			<FieldLabel for="token-name">{m.tokens_name_label()}</FieldLabel>
			<Input
				id="token-name"
				bind:value={name}
				maxlength={LIMITS.tokenName}
				placeholder={m.tokens_name_placeholder()}
				required
			/>
			{#if createError}<FieldError>{createError}</FieldError>{/if}
		</Field>
		<Button type="submit" variant="primary" loading={creating}>{m.tokens_create()}</Button>
	</form>

	<!-- The new token, once: the commands to connect Claude Code or Codex, each ready to copy. -->
	{#if fresh}
		<Card role="status">
			<CardContent class="gap-3 py-1">
				<div class="flex flex-col gap-0.5">
					<CardTitle lang={getLocale()}>{m.tokens_fresh_title()}</CardTitle>
					<CardSub>{m.tokens_fresh_body()}</CardSub>
				</div>
				{#each ways as way (way.label)}
					<div class="flex flex-col gap-1.5">
						<span class="text-label font-semibold">{way.label}</span>
						{#if way.note}<span class="text-caption text-cream-ink-2">{way.note}</span>{/if}
						<code
							class="block rounded-sm bg-cream-sunk p-3 font-mono text-caption break-all whitespace-pre-wrap"
							>{way.text}</code
						>
						<div>
							<Button size="sm" variant="secondary" onclick={() => way.copier.copy(way.text)}>
								{way.copier.copied ? m.action_copied() : m.action_copy()}
							</Button>
						</div>
					</div>
				{/each}
			</CardContent>
		</Card>
	{/if}

	{#if tokens.isLoading}
		<!-- loading: two rows' geometry, as the members' -->
		<div class="flex flex-col gap-3" aria-hidden="true">
			<Skeleton class="h-14 w-full" />
			<Skeleton class="h-14 w-full" />
		</div>
	{:else if tokens.error}
		<!-- error: the list didn't load -->
		<LoadError title={m.tokens_error_title()} description={errorText(codeOf(tokens.error))} />
	{:else if tokens.data.length === 0}
		<!-- empty: no agent connected yet; the form above is the way -->
		<p class="text-caption text-cream-ink-3">{m.tokens_empty()}</p>
	{:else}
		<!-- data: the live tokens -->
		<ItemGroup class="-mx-3" aria-labelledby="tokens-title">
			{#each tokens.data as token (token.id)}
				<TokenRow {token} />
			{/each}
		</ItemGroup>
	{/if}
</section>
