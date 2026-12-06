<script lang="ts">
	import GearSix from 'phosphor-svelte/lib/GearSix';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import { useAccount } from '#lib/account.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import AccountError from '#lib/components/account-error.svelte';
	import ArtifactList from './_lib/components/artifact-list.svelte';
	import ArtifactListSkeleton from './_lib/components/artifact-list-skeleton.svelte';
	import ConnectAgent from './_lib/components/connect-agent.svelte';
	import Greeting from './_lib/components/greeting.svelte';
	import NewBand from './_lib/components/new-band.svelte';
	import SignIn from './_lib/components/sign-in.svelte';
	import { overlays } from './_lib/overlays.svelte.js';
	import { openSettings } from './_lib/settings.js';

	const account = useAccount();
</script>

<svelte:head><title>{m.home_title()} · {m.brand()}</title></svelte:head>

<!-- Home: a greeting, then what can be started, the way to an agent until one has made a tile,
     and the tiles changed last, ending in the way to all of them (the folders are the rail's,
     and All tiles' where there is no rail). It has no bar: nothing stands above the greeting
     but, where there is no rail, the two keys the rail would carry. -->
{#if account.state.status === 'signed-out'}
	<SignIn />
{:else}
	<!-- where the rail is hidden (a phone), Search (and through it the Trash) and Settings are
	     reached from here -->
	<div class="settings-key keys">
		<Button
			variant="quiet"
			size="icon-sm"
			aria-label={m.find_key()}
			aria-haspopup="dialog"
			onclick={() => (overlays.find = true)}><MagnifyingGlass aria-hidden="true" /></Button
		>
		<Button
			variant="quiet"
			size="icon-sm"
			aria-label={m.nav_settings()}
			aria-haspopup="dialog"
			onclick={() => openSettings()}><GearSix aria-hidden="true" /></Button
		>
	</div>
	<div class="column">
		<Greeting />
		{#if account.state.status === 'loading'}
			<!-- loading: the rows' geometry -->
			<ArtifactListSkeleton />
		{:else if account.state.status === 'error'}
			<!-- error: the account could not be set up -->
			<AccountError code={account.state.code} />
		{:else}
			<!-- data: each section resolves its own states -->
			{@const workspaceId = account.state.workspaceId}
			<div class="flex flex-col gap-8">
				<NewBand {workspaceId} />
				<ConnectAgent {workspaceId} />
				<ArtifactList {workspaceId} recent={10} />
			</div>
		{/if}
	</div>
{/if}

<style>
	.column {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 22px 30px 60px;
	}
	/* Only where there is no rail to carry them (a narrow screen; never in a tab of the
	   desktop window, whose rail is the window's: app-window.svelte hides them there). */
	.keys {
		display: none;
	}
	@media (max-width: 860px) {
		.keys {
			display: flex;
			justify-content: flex-end;
			gap: 4px;
			padding: 14px 16px 0;
		}
	}
	.column > :global(*) {
		max-width: 46.5rem;
		margin-inline: auto;
	}
</style>
