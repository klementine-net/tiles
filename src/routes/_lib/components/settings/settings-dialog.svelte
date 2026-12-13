<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { useQuery } from 'convex-svelte';
	import type { Component } from 'svelte';
	import Database from 'phosphor-svelte/lib/Database';
	import Keyboard from 'phosphor-svelte/lib/Keyboard';
	import Robot from 'phosphor-svelte/lib/Robot';
	import SlidersHorizontal from 'phosphor-svelte/lib/SlidersHorizontal';
	import UsersThree from 'phosphor-svelte/lib/UsersThree';
	import { api } from '#convex/_generated/api.js';
	import { useAccount } from '#lib/account.svelte.js';
	import AccountError from '#lib/components/account-error.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { Avatar, AvatarFallback, AvatarImage } from '#lib/registry/ui/avatar/index.js';
	import {
		Dialog,
		DialogCloseButton,
		DialogContent,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import { FieldSeparator } from '#lib/registry/ui/field/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import ShortcutsList from '#lib/shell/shortcuts-list.svelte';
	import { userOf, type Viewer } from '#lib/viewer.js';
	import { closeSettings, openSettings, takeReopen, type SettingsSection } from '../../settings.js';
	import AgentClash from './agent-clash.svelte';
	import AgentTokens from './agent-tokens.svelte';
	import Connections from './connections.svelte';
	import Members from './members.svelte';
	import Preferences from './preferences.svelte';

	/**
	 * Settings, as a dialog over the page: a sidebar of sections at the left (the person and
	 * this device, then the workspace by its name), the open section at the right, scrolling by
	 * itself. On a phone it fills the screen and the sections sit in a row above. Opened and
	 * closed through `openSettings` and `closeSettings` (../../settings.ts); Escape, the veil, the
	 * × and Back close it.
	 */
	let { viewer, invites }: { viewer: Viewer; invites: boolean } = $props();

	const account = useAccount();
	const me = useQuery(api.account.me, () => (account.state.status === 'ready' ? {} : 'skip'));
	// A team's workspace by its name; one's own is just „Workspace“ (its name is the person's).
	const workspace = $derived(
		account.state.status === 'ready'
			? me.data?.workspaces.find(
					(w) => w.id === (account.state as { workspaceId: string }).workspaceId
				)
			: undefined
	);
	const workspaceName = $derived(workspace?.shared ? workspace.name : undefined);
	const user = $derived(userOf(viewer, me.data?.name));
	const name = $derived(user?.name || user?.email || '');

	const section = $derived(page.state.settings);
	// The sections that need the workspace (its members, its agents) wait for the account.
	const workspaceSection = $derived(
		section === 'members' || section === 'agents' || section === 'connections'
	);
	// Back after a reload Settings asked for (a new language): open where the person was.
	onMount(() => {
		const again = takeReopen();
		if (again) openSettings(again);
	});
	// Each section opens at its top: the pane scrolls for all of them.
	let pane = $state<HTMLElement | null>(null);
	$effect(() => {
		void section;
		pane?.scrollTo({ top: 0 });
	});
	const groups: {
		label: () => string;
		items: { id: SettingsSection; label: () => string; icon: Component; keyboard?: true }[];
	}[] = [
		{
			label: () => m.settings_group_account(),
			items: [
				{ id: 'general', label: () => m.settings_general(), icon: SlidersHorizontal },
				// keys mean nothing on a touch screen: the section is left out there
				{ id: 'shortcuts', label: () => m.shortcuts_title(), icon: Keyboard, keyboard: true }
			]
		},
		{
			label: () => workspaceName ?? m.settings_group_workspace(),
			items: [
				{ id: 'members', label: () => m.members_title(), icon: UsersThree },
				{ id: 'agents', label: () => m.tokens_title(), icon: Robot },
				{ id: 'connections', label: () => m.conn_title(), icon: Database }
			]
		}
	];
</script>

<Dialog bind:open={() => section !== undefined, (open) => !open && closeSettings()}>
	<DialogContent
		aria-describedby={undefined}
		class="h-[min(44rem,calc(100%-4rem))] max-w-[60rem] flex-row gap-0 overflow-hidden p-0 max-sm:h-full max-sm:max-h-none max-sm:w-full max-sm:flex-col max-sm:rounded-none"
	>
		<DialogCloseButton aria-label={m.settings_close()} />
		<nav class="sidebar" aria-label={m.nav_settings()}>
			<DialogTitle class="title">{m.nav_settings()}</DialogTitle>
			{#if user}
				<!-- who these settings are for: the person, as the rail's foot shows them -->
				<div class="account">
					<Avatar size="sm" variant="cream" aria-hidden="true">
						{#if user.picture}<AvatarImage src={user.picture} alt="" />{/if}
						<AvatarFallback>{name.trim().charAt(0).toUpperCase()}</AvatarFallback>
					</Avatar>
					<div class="min-w-0">
						<p class="truncate text-label font-semibold">{name}</p>
						{#if user.email}<p class="truncate text-caption text-cream-ink-3">{user.email}</p>{/if}
					</div>
				</div>
			{/if}
			{#each groups as group (group.items[0].id)}
				<p class="group">{group.label()}</p>
				{#each group.items as item (item.id)}
					<button
						type="button"
						class="item"
						data-keyboard={item.keyboard}
						data-section={item.id}
						aria-current={section === item.id ? 'page' : undefined}
						onclick={() => openSettings(item.id)}
					>
						<item.icon size={16} aria-hidden="true" />{item.label()}
					</button>
				{/each}
			{/each}
		</nav>

		<div class="pane" bind:this={pane}>
			<!-- Every section stays mounted while the dialog is open, the others hidden: a token
			     just made (shown once) survives a look at another section. -->
			<div class="pane-column">
				<!-- this person and this device: no workspace needed -->
				<div hidden={section !== 'general'}>
					<Preferences signedIn={viewer.kind === 'signed-in'} name={me.data?.name} />
				</div>
				<!-- every key the app knows, as the `?` sheet lists them -->
				<section
					hidden={section !== 'shortcuts'}
					class="flex flex-col gap-6"
					aria-labelledby="settings-shortcuts-title"
				>
					<header class="flex flex-col gap-1">
						<h2 id="settings-shortcuts-title" class="text-headline">{m.shortcuts_title()}</h2>
						<p class="text-body text-cream-ink-2">{m.settings_shortcuts_body()}</p>
					</header>
					<ShortcutsList id="settings-shortcuts" />
				</section>
				{#if account.state.status === 'error'}
					<!-- error: the account could not be set up -->
					<div hidden={!workspaceSection}><AccountError code={account.state.code} /></div>
				{:else if account.state.status !== 'ready'}
					<!-- loading: the section's geometry -->
					<div class="flex flex-col gap-3" hidden={!workspaceSection} aria-hidden="true">
						<Skeleton class="h-6 w-1/3" />
						<Skeleton class="h-4 w-2/3" />
						<Skeleton class="h-11 w-full" />
					</div>
				{:else}
					<!-- data: who is in this workspace, its agents and its databases -->
					<div hidden={section !== 'members'}>
						<Members workspaceId={account.state.workspaceId} {invites} />
					</div>
					<div hidden={section !== 'agents'} class="flex flex-col gap-6">
						<AgentTokens workspaceId={account.state.workspaceId} />
						<FieldSeparator />
						<AgentClash clash={me.data === undefined ? undefined : (me.data?.clash ?? null)} />
					</div>
					<div hidden={section !== 'connections'}>
						<Connections workspaceId={account.state.workspaceId} />
					</div>
				{/if}
			</div>
		</div>
	</DialogContent>
</Dialog>

<style>
	/* The sidebar, in the rail's look (rail.svelte). */
	.sidebar {
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 15rem;
		padding: 20px 12px;
		overflow-y: auto;
		background: var(--canvas-ground);
		border-right: 1px solid var(--cream-edge);
	}
	.sidebar :global(.title) {
		padding: 0 10px 12px;
		font-size: 13px;
		line-height: 1.3;
		font-weight: 600;
		color: var(--cream-ink3);
	}
	.account {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 4px 10px 8px;
	}
	.group {
		padding: 14px 10px 4px;
		font-size: 12.5px;
		color: var(--cream-ink3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 32px;
		padding: 0 10px;
		border-radius: 10px;
		font-size: 14px;
		color: var(--cream-ink2);
		text-align: left;
		cursor: pointer;
		white-space: nowrap;
	}
	@media (pointer: coarse) {
		.item[data-keyboard] {
			display: none;
		}
	}
	.item:hover {
		color: var(--cream-ink);
	}
	.item:active {
		background: color-mix(in oklab, var(--surface) 55%, transparent);
	}
	.item[aria-current='page'] {
		background: var(--surface);
		color: var(--cream-ink);
		font-weight: 600;
	}
	/* The open section scrolls by itself; its column at a reading width. */
	.pane {
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 44px 48px 48px;
	}
	.pane-column {
		max-width: 37.5rem;
		margin-inline: auto;
	}
	/* A phone: the sections in a row above, the account and group names left out. */
	@media (max-width: 639px) {
		.sidebar {
			width: auto;
			flex-direction: row;
			align-items: center;
			gap: 4px;
			padding: 14px 64px 10px 12px;
			overflow-x: auto;
			border-right: 0;
			border-bottom: 1px solid var(--cream-edge);
		}
		.sidebar :global(.title),
		.account,
		.group {
			display: none;
		}
		.item {
			flex: none;
		}
		.pane {
			padding: 24px 20px 40px;
		}
	}
</style>
