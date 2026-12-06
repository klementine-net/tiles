<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import Robot from 'phosphor-svelte/lib/Robot';
	import TerminalWindow from 'phosphor-svelte/lib/TerminalWindow';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Card, CardContent } from '#lib/registry/ui/card/index.js';
	import { Item, ItemContent, ItemMedia, ItemTitle } from '#lib/registry/ui/item/index.js';
	import { Spinner } from '#lib/registry/ui/spinner/index.js';
	import { AGENT_WAYS, connectStep, connectText, newToken, type AgentWay } from '../connect.js';
	import { connecting } from '../connecting.svelte.js';
	import CopyBlock from '#lib/components/copy-block.svelte';

	/**
	 * Home's way to the person's own agent, until it has made its first tile: choose the agent,
	 * run its command, ask it for something. One press makes the token (named after the agent)
	 * and shows what to copy. Another agent, and revoking one, are in Settings, Agents.
	 */
	let { workspaceId }: { workspaceId: Id<'workspaces'> } = $props();

	const client = useConvexClient();
	const tokens = useQuery(api.tokens.list, () => ({ workspaceId }));
	const step = $derived(connectStep(tokens.data, connecting.made?.id));

	const NAMES: Record<AgentWay, () => string> = {
		claude: m.tokens_claude,
		codex: m.tokens_codex,
		other: m.connect_other
	};

	let busy = $state<AgentWay | null>(null);
	let failed = $state<string | null>(null);
	let copyKey = $state<HTMLButtonElement | null>(null);
	let ways = $state<HTMLElement | null>(null);

	async function choose(way: AgentWay) {
		if (busy) return;
		busy = way;
		failed = null;
		const token = newToken();
		try {
			const id = await client.mutation(api.tokens.create, {
				workspaceId,
				name: way === 'other' ? m.connect_other_name() : NAMES[way](),
				token
			});
			connecting.made = { id, token, way };
			// The pressed key is gone: on to the next thing to press.
			await tick();
			copyKey?.focus();
		} catch (e) {
			failed = errorText(codeOf(e));
		} finally {
			busy = null;
		}
	}

	async function back() {
		connecting.made = null;
		await tick();
		ways?.querySelector('button')?.focus();
	}
</script>

<!-- nothing to say while the tokens are read, when they can't be (Settings says why), and once
     an agent of theirs has made a tile -->
{#if step !== 'none'}
	<section aria-labelledby="connect-title" class="connect-area flex flex-col gap-2" out:leave>
		<div class="flex min-h-8 items-center justify-between gap-3">
			<h2 id="connect-title" class="text-caption font-semibold text-cream-ink-2">
				{m.connect_title()}
			</h2>
			{#if step === 'run'}
				<Button variant="quiet" size="xs" onclick={back}>{m.connect_back()}</Button>
			{/if}
		</div>

		{#if step === 'run' && connecting.made}
			<!-- run: the token was made in this window; its command, then what to ask for -->
			{@const { way, token } = connecting.made}
			<Card>
				<CardContent class="gap-5 py-1">
					<div class="flex flex-col gap-1.5">
						<p id="connect-run" class="text-label font-semibold">
							{way === 'other' ? m.connect_give() : m.connect_run()}
						</p>
						{#if way === 'codex'}
							<p class="text-caption text-cream-ink-2">{m.tokens_codex_note()}</p>
						{/if}
						<CopyBlock
							bind:key={copyKey}
							describedby="connect-run"
							text={connectText(way, page.url.origin, token)}
						/>
					</div>
					<div class="flex flex-col gap-1.5">
						<p id="connect-ask" class="text-label font-semibold">
							{way === 'other' ? m.connect_ask_other() : m.connect_ask({ name: NAMES[way]() })}
						</p>
						<CopyBlock
							words
							describedby="connect-ask"
							text={way === 'other' ? m.connect_example_other() : m.connect_example()}
						/>
					</div>
					<p class="text-caption text-cream-ink-2">{m.connect_after()}</p>
				</CardContent>
			</Card>
		{:else}
			<!-- offer, and waiting (set up, nothing made yet, the command gone): the ways in -->
			<p class="pb-1 text-caption text-cream-ink-2">
				{step === 'waiting' ? m.connect_waiting() : m.connect_body()}
			</p>
			<div class="ways" bind:this={ways}>
				{#each AGENT_WAYS as way (way)}
					{@const Icon = way === 'other' ? Robot : TerminalWindow}
					<Item variant="card" size="sm" class="way">
						{#snippet child({ props })}
							<button
								type="button"
								{...props}
								onclick={() => choose(way)}
								disabled={busy !== null}
								aria-busy={busy === way}
							>
								<ItemMedia variant="icon">
									{#if busy === way}<Spinner aria-hidden="true" />{:else}<Icon
											aria-hidden="true"
										/>{/if}
								</ItemMedia>
								<ItemContent>
									<ItemTitle class="@max-[30rem]/connect:text-caption">{NAMES[way]()}</ItemTitle>
								</ItemContent>
							</button>
						{/snippet}
					</Item>
				{/each}
			</div>
			{#if failed}
				<!-- the token could not be made: what happened, then what to do -->
				<p role="alert" class="text-caption text-danger-ink">{failed}</p>
			{/if}
		{/if}
	</section>
{/if}

<style>
	/* The same cards as the band's kinds above (new-band.svelte), three to a row. */
	.connect-area {
		container: connect / inline-size;
	}
	.ways {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--card-gap, 8px);
	}
	.ways :global(button[data-slot='item']:disabled) {
		cursor: default;
	}
	/* A phone: each icon above its name, as the kinds stand there. */
	@container connect (width < 30rem) {
		.ways :global(.way) {
			flex-direction: column;
			justify-content: center;
			gap: calc(var(--spacing) * 2);
			padding: calc(var(--spacing) * 3) calc(var(--spacing) * 2);
			text-align: center;
		}
		.ways :global(.way [data-slot='item-content']) {
			flex: none;
			width: 100%;
		}
	}
</style>
