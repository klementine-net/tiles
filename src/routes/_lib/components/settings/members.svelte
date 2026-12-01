<script lang="ts">
	import { ownHue } from '#lib/live/presence.ts';
	import { faceStyle } from '#lib/live/presence.svelte.js';
	import { useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import LoadError from '#lib/components/load-error.svelte';
	import WorkspaceSwitch from '#lib/components/workspace-switch.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Avatar, AvatarFallback, AvatarImage } from '#lib/registry/ui/avatar/index.js';
	import {
		Item,
		ItemActions,
		ItemContent,
		ItemDescription,
		ItemGroup,
		ItemMedia,
		ItemTitle
	} from '#lib/registry/ui/item/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import Invites from './invites.svelte';

	/**
	 * Who is in this workspace. The identity provider decides that (an organisation there is a
	 * workspace here); this lists the people who have opened the app. Where the rail is hidden
	 * (a phone), the workspace switch sits here too.
	 */
	let {
		workspaceId,
		invites
	}: {
		workspaceId: Id<'workspaces'>;
		/** Whether this server can invite (the settings page's load says so). */
		invites: boolean;
	} = $props();

	const me = useQuery(api.account.me, {});
	const members = useQuery(api.members.list, () => ({ workspaceId }));
	const workspace = $derived(me.data?.workspaces.find((w) => w.id === workspaceId));
</script>

<section class="flex flex-col gap-5" aria-labelledby="members-title">
	<header class="flex flex-col gap-1">
		<h2 id="members-title" class="text-headline">{m.members_title()}</h2>
		{#if workspace}
			<p class="text-body text-cream-ink-2">
				{workspace.shared ? m.members_body_shared({ name: workspace.name }) : m.members_body_own()}
			</p>
		{/if}
	</header>
	<div class="switch"><WorkspaceSwitch /></div>

	{#if members.isLoading}
		<!-- loading: two rows' geometry -->
		<div class="flex flex-col gap-3" aria-hidden="true">
			<Skeleton class="h-14 w-full" />
			<Skeleton class="h-14 w-full" />
		</div>
	{:else if members.error}
		<!-- error: the list didn't load -->
		<LoadError title={m.members_error_title()} description={errorText(codeOf(members.error))} />
	{:else}
		<!-- data: by name (never empty: the person looking is one of them) -->
		<ItemGroup class="-mx-3" aria-labelledby="members-title">
			{#each members.data as member (member.userId)}
				<Item size="sm">
					<ItemMedia>
						<!-- the colour their id asks for: the hue they have where nobody else has it -->
						<Avatar size="sm" style={faceStyle(ownHue(member.userId))} aria-hidden="true">
							{#if member.picture}<AvatarImage src={member.picture} alt="" />{/if}
							<AvatarFallback>{member.name.trim().charAt(0).toUpperCase()}</AvatarFallback>
						</Avatar>
					</ItemMedia>
					<ItemContent>
						<ItemTitle>{member.name}</ItemTitle>
						{#if member.email}<ItemDescription>{member.email}</ItemDescription>{/if}
					</ItemContent>
					{#if member.me}<ItemActions>{m.members_you()}</ItemActions>{/if}
				</Item>
			{/each}
		</ItemGroup>
		{#if workspace?.shared}
			<p class="text-caption text-cream-ink-3">{m.members_note()}</p>
		{/if}
	{/if}

	{#if workspace?.shared && invites}
		<!-- a shared workspace on a server that can invite: the form and the open invitations -->
		{#key workspaceId}<Invites {workspaceId} />{/key}
	{:else if workspace?.shared}
		<!-- a shared workspace, but this server has no key to invite with: say so -->
		<p class="text-caption text-cream-ink-3">{m.members_invite_off()}</p>
	{/if}
</section>

<style>
	/* The rail carries the switch from 860px up (app-window.svelte). */
	@media (min-width: 861px) {
		.switch {
			display: none;
		}
	}
</style>
