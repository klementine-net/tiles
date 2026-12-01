<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { useConvexClient } from 'convex-svelte';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import NameDialog from '#lib/components/name-dialog.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogClose,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuSeparator,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { offerActions } from '#lib/screen-actions.svelte.js';

	/**
	 * What a person can do with a project, in its bar: rename it, or remove it. Removing asks
	 * first (it cannot be undone) and says what happens to what is inside: it stays, on Home.
	 * `onremoving` tells the page it is about to go, so it does not show a project that is gone.
	 * Quick find (⌘K) lists both while the menu is on the screen.
	 */
	let {
		project,
		onremoving
	}: {
		project: { id: Id<'projects'>; name: string };
		onremoving: (removing: boolean) => void;
	} = $props();

	const client = useConvexClient();
	let renaming = $state(false);
	let confirming = $state(false);
	let removing = $state(false);
	let error = $state<string | null>(null);
	/** The menu's key: a dialog opened from the menu gives the focus back to it. */
	let trigger = $state<HTMLButtonElement | null>(null);
	/** Chosen in the menu, to open once the menu has closed (so the two never fight over focus). */
	let next = $state<'rename' | 'remove' | null>(null);

	const rename = (name: string) =>
		client.mutation(api.projects.rename, { projectId: project.id, name }).then(() => undefined);

	/** Asks before removing, with no reason left over from an earlier try. */
	function askRemove() {
		error = null;
		confirming = true;
	}
	offerActions({
		heading: () => project.name,
		actions: () => [
			{
				id: 'rename',
				label: m.project_rename(),
				icon: PencilSimple,
				run: () => (renaming = true),
				takesFocus: true
			},
			{
				id: 'remove',
				label: m.project_remove(),
				icon: Trash,
				run: askRemove,
				destructive: true,
				takesFocus: true
			}
		]
	});

	async function remove() {
		if (removing) return;
		removing = true;
		error = null;
		onremoving(true);
		const { name } = project;
		try {
			await client.mutation(api.projects.remove, { projectId: project.id });
			await goto(resolve('/'));
			toast({ verb: m.project_removed(), title: name });
		} catch (e) {
			onremoving(false);
			error = errorText(codeOf(e));
		} finally {
			removing = false;
		}
	}
</script>

<DropdownMenu>
	<DropdownMenuTrigger>
		{#snippet child({ props })}
			<Button
				{...props}
				bind:ref={trigger}
				variant="quiet"
				size="icon-sm"
				aria-label={m.project_actions()}
			>
				<DotsThree weight="bold" aria-hidden="true" />
			</Button>
		{/snippet}
	</DropdownMenuTrigger>
	<DropdownMenuContent
		side="bottom"
		align="end"
		onCloseAutoFocus={(event) => {
			if (!next) return;
			event.preventDefault();
			if (next === 'rename') renaming = true;
			else askRemove();
			next = null;
		}}
	>
		<DropdownMenuItem onSelect={() => (next = 'rename')}>
			<PencilSimple aria-hidden="true" />{m.project_rename()}
		</DropdownMenuItem>
		<DropdownMenuSeparator />
		<DropdownMenuItem variant="destructive" onSelect={() => (next = 'remove')}>
			<Trash aria-hidden="true" />{m.project_remove()}
		</DropdownMenuItem>
	</DropdownMenuContent>
</DropdownMenu>

<NameDialog
	bind:open={renaming}
	title={m.project_rename()}
	label={m.project_name()}
	action={m.action_save()}
	value={project.name}
	maxlength={LIMITS.projectName}
	returnFocus={() => trigger}
	onsave={rename}
/>

<Dialog bind:open={confirming}>
	<DialogContent
		onCloseAutoFocus={(event) => {
			if (!trigger?.isConnected) return;
			event.preventDefault();
			trigger.focus();
		}}
	>
		<DialogHeader>
			<DialogTitle>{m.project_remove_title({ name: project.name })}</DialogTitle>
			<DialogDescription>{m.project_remove_body()}</DialogDescription>
		</DialogHeader>
		{#if error}<p role="alert" class="text-caption text-danger-ink">{error}</p>{/if}
		<DialogFooter>
			<DialogClose>
				{#snippet child({ props })}
					<Button {...props} disabled={removing}>{m.action_cancel()}</Button>
				{/snippet}
			</DialogClose>
			<Button variant="destructive" loading={removing} onclick={remove}>{m.project_remove()}</Button
			>
		</DialogFooter>
	</DialogContent>
</Dialog>
