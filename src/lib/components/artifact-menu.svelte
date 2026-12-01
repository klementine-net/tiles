<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Portal } from 'bits-ui';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import BookmarkSimple from 'phosphor-svelte/lib/BookmarkSimple';
	import ClockCounterClockwise from 'phosphor-svelte/lib/ClockCounterClockwise';
	import Copy from 'phosphor-svelte/lib/Copy';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import FolderSimple from 'phosphor-svelte/lib/FolderSimple';
	import LinkSimple from 'phosphor-svelte/lib/LinkSimple';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import PushPin from 'phosphor-svelte/lib/PushPin';
	import PushPinSlash from 'phosphor-svelte/lib/PushPinSlash';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuRadioGroup,
		DropdownMenuRadioItem,
		DropdownMenuSeparator,
		DropdownMenuSub,
		DropdownMenuSubContent,
		DropdownMenuSubTrigger,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { untrack } from 'svelte';
	import { offerActions } from '../screen-actions.svelte.js';
	import type { ScreenAction } from '../screen-actions.ts';
	import { showOnArrival, useSidePanel } from '../side-panel.svelte.js';
	import NameDialog from './name-dialog.svelte';

	/** What went wrong with an action from the menu, and how to run it again. */
	export type MenuFailure = { text: string; retry: () => void };

	/**
	 * Everything a person can do with one artifact, in one menu: rename it, file it in a project,
	 * pin it to the rail, copy its link, duplicate it, keep it as a template, see its versions,
	 * move it to the trash (with Undo). The same menu sits
	 * on the artifact's row and on its own page, so the words and their order never differ. A
	 * template gets the short menu: rename and trash.
	 *
	 * A failed action is handed to `onfailure` (a row shows it on the row); without one it is
	 * said in a toast that offers the retry.
	 *
	 * `offered`: on the tile's own page, Quick find (⌘K) lists these actions too, for as long as
	 * the menu is on the screen. A row's menu offers nothing there.
	 */
	let {
		artifact,
		workspaceId,
		offered = false,
		ontrashed,
		onfailure
	}: {
		artifact: {
			id: Id<'artifacts'>;
			title: string;
			projectId?: Id<'projects'>;
			template?: boolean;
		};
		workspaceId: Id<'workspaces'>;
		/** ⌘K lists this menu's actions too (the tile's own page). Read once, when it is made. */
		offered?: boolean;
		/** After it went to the trash (its own page leaves; a list just loses the row). */
		ontrashed?: () => void;
		onfailure?: (failure: MenuFailure | null) => void;
	} = $props();

	const client = useConvexClient();
	let open = $state(false);
	let renaming = $state(false);
	/** The menu's key: a dialog opened from the menu gives the focus back to it. */
	let trigger = $state<HTMLButtonElement | null>(null);
	/** Chosen in the menu, to open once the menu has closed (so the two never fight over focus). */
	let next = $state<'rename' | null>(null);
	// Offered to ⌘K by the tile's own page only; a list's rows offer nothing.
	const find = untrack(() => offered)
		? offerActions({ order: 2, heading: () => artifact.title, actions: () => actions })
		: undefined;
	// The projects and the pins are only needed once the menu is open, or ⌘K is asking.
	const asked = $derived((open || (find?.asked ?? false)) && !artifact.template);
	const projects = useQuery(api.projects.list, () => (asked ? { workspaceId } : 'skip'));
	const pins = useQuery(api.pins.list, () => (asked ? { workspaceId } : 'skip'));
	const pinned = $derived(pins.data?.some((p) => p.id === artifact.id) ?? false);
	const NONE = 'none';

	/**
	 * Runs an action; a failure goes to the row, or into a toast with the retry. `say` gives the
	 * words for a failure that is not the server's (the clipboard refusing).
	 */
	async function run(
		action: () => Promise<void>,
		say: (e: unknown) => string = (e) => errorText(codeOf(e))
	) {
		onfailure?.(null);
		try {
			await action();
		} catch (e) {
			const failure = { text: say(e), retry: () => void run(action, say) };
			if (onfailure) onfailure(failure);
			else {
				toast({
					title: failure.text,
					variant: 'butter',
					action: { label: m.action_retry(), onClick: failure.retry }
				});
			}
		}
	}

	const rename = (title: string) =>
		client.mutation(api.artifacts.rename, { artifactId: artifact.id, title }).then(() => undefined);

	const move = (to: string) =>
		run(async () => {
			await client.mutation(api.artifacts.move, {
				artifactId: artifact.id,
				projectId: to === NONE ? null : to
			});
		});

	const duplicate = () =>
		run(async () => {
			const id = await client.mutation(api.artifacts.copy, {
				artifactId: artifact.id,
				as: 'artifact',
				projectId: artifact.projectId,
				title: m.copy_title({ title: artifact.title }).slice(0, LIMITS.title)
			});
			await goto(resolve('/(member)/a/[id]', { id }));
		});

	const pin = (on: boolean) =>
		run(async () => {
			await client.mutation(api.pins.set, { artifactId: artifact.id, pinned: on });
		});

	// The tile's address, for the people of its workspace: it opens for nobody else.
	const copyLink = () =>
		run(
			async () => {
				const path = resolve('/(member)/a/[id]', { id: artifact.id });
				await navigator.clipboard.writeText(new URL(path, location.origin).href);
				toast({ verb: m.toast_link_copied(), title: artifact.title });
			},
			() => m.link_copy_failed()
		);

	const saveTemplate = () =>
		run(async () => {
			await client.mutation(api.artifacts.copy, { artifactId: artifact.id, as: 'template' });
			toast({ verb: m.toast_template_saved(), title: artifact.title });
		});

	// On the tile's page the panel beside it shows the History; from a row, the tile opens with it.
	const panel = useSidePanel();
	function showHistory() {
		if (panel) return panel.show('history');
		showOnArrival('history');
		void goto(resolve('/(member)/a/[id]', { id: artifact.id }));
	}

	const trash = () =>
		run(async () => {
			const { id, title } = artifact;
			await client.mutation(api.artifacts.trash, { artifactId: id });
			toast({
				verb: m.toast_trashed(),
				title,
				action: {
					label: m.action_undo(),
					onClick: () =>
						void client.mutation(api.artifacts.restore, { artifactId: id }).catch((e) => {
							toast({ title: errorText(codeOf(e)), variant: 'butter' });
						})
				}
			});
			ontrashed?.();
		});

	// The same actions, in the menu's order, as ⌘K lists them. Rename opens its dialog at once
	// (in the menu it waits for the menu to close).
	const actions = $derived.by((): ScreenAction[] => {
		const rename: ScreenAction = {
			id: 'rename',
			label: m.action_rename(),
			icon: PencilSimple,
			run: () => (renaming = true),
			takesFocus: true
		};
		const toTrash: ScreenAction = {
			id: 'trash',
			label: m.action_trash(),
			icon: Trash,
			run: () => void trash(),
			destructive: true
		};
		if (artifact.template) return [rename, toTrash];
		return [
			rename,
			{
				id: 'move',
				label: m.action_move(),
				icon: FolderSimple,
				named: true,
				ways: [
					{
						id: NONE,
						label: m.move_none(),
						current: !artifact.projectId,
						run: () => void move(NONE)
					},
					...(projects.data ?? []).map((project) => ({
						id: project.id,
						label: project.name,
						current: project.id === artifact.projectId,
						run: () => void move(project.id)
					}))
				]
			},
			{
				id: 'pin',
				label: pinned ? m.action_unpin() : m.action_pin(),
				icon: pinned ? PushPinSlash : PushPin,
				run: () => void pin(!pinned),
				disabled: pins.isLoading
			},
			{
				id: 'copy-link',
				label: m.action_copy_link(),
				icon: LinkSimple,
				run: () => void copyLink()
			},
			{ id: 'duplicate', label: m.action_duplicate(), icon: Copy, run: () => void duplicate() },
			{
				id: 'save-template',
				label: m.action_save_template(),
				icon: BookmarkSimple,
				run: () => void saveTemplate()
			},
			{
				id: 'history',
				label: m.action_version_history(),
				icon: ClockCounterClockwise,
				run: showHistory
			},
			toTrash
		];
	});
</script>

<DropdownMenu bind:open>
	<DropdownMenuTrigger>
		{#snippet child({ props })}
			<Button
				{...props}
				bind:ref={trigger}
				variant="quiet"
				size="icon-sm"
				aria-label={m.menu_more({ title: artifact.title })}
			>
				<DotsThree weight="bold" aria-hidden="true" />
			</Button>
		{/snippet}
	</DropdownMenuTrigger>
	<DropdownMenuContent
		side="bottom"
		align="end"
		onCloseAutoFocus={(event) => {
			if (next !== 'rename') return;
			event.preventDefault();
			next = null;
			renaming = true;
		}}
	>
		<DropdownMenuItem onSelect={() => (next = 'rename')}>
			<PencilSimple aria-hidden="true" />{m.action_rename()}
		</DropdownMenuItem>
		{#if !artifact.template}
			<DropdownMenuSub>
				<DropdownMenuSubTrigger>
					<FolderSimple aria-hidden="true" />{m.action_move()}
				</DropdownMenuSubTrigger>
				<!-- In the page's own layer: left inside the menu, the menu's surface (it clips, for
				     its fading edges) cuts the sub-menu off, and nothing of it shows. -->
				<Portal>
					<DropdownMenuSubContent>
						<DropdownMenuRadioGroup value={artifact.projectId ?? NONE} onValueChange={move}>
							<DropdownMenuRadioItem value={NONE}>{m.move_none()}</DropdownMenuRadioItem>
							{#each projects.data ?? [] as project (project.id)}
								<DropdownMenuRadioItem value={project.id}>{project.name}</DropdownMenuRadioItem>
							{/each}
						</DropdownMenuRadioGroup>
					</DropdownMenuSubContent>
				</Portal>
			</DropdownMenuSub>
			<DropdownMenuItem onSelect={() => pin(!pinned)} disabled={pins.isLoading}>
				{#if pinned}
					<PushPinSlash aria-hidden="true" />{m.action_unpin()}
				{:else}
					<PushPin aria-hidden="true" />{m.action_pin()}
				{/if}
			</DropdownMenuItem>
			<DropdownMenuItem onSelect={copyLink}>
				<LinkSimple aria-hidden="true" />{m.action_copy_link()}
			</DropdownMenuItem>
			<DropdownMenuItem onSelect={duplicate}>
				<Copy aria-hidden="true" />{m.action_duplicate()}
			</DropdownMenuItem>
			<DropdownMenuItem onSelect={saveTemplate}>
				<BookmarkSimple aria-hidden="true" />{m.action_save_template()}
			</DropdownMenuItem>
			<DropdownMenuItem onSelect={showHistory}>
				<ClockCounterClockwise aria-hidden="true" />{m.action_version_history()}
			</DropdownMenuItem>
		{/if}
		<DropdownMenuSeparator />
		<DropdownMenuItem variant="destructive" onSelect={trash}>
			<Trash aria-hidden="true" />{m.action_trash()}
		</DropdownMenuItem>
	</DropdownMenuContent>
</DropdownMenu>

<NameDialog
	bind:open={renaming}
	title={m.action_rename()}
	label={m.field_title()}
	action={m.action_save()}
	value={artifact.title}
	maxlength={LIMITS.title}
	returnFocus={() => trigger}
	onsave={rename}
/>
