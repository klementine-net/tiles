<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick, type Component } from 'svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import Check from 'phosphor-svelte/lib/Check';
	import FolderSimple from 'phosphor-svelte/lib/FolderSimple';
	import FolderSimplePlus from 'phosphor-svelte/lib/FolderSimplePlus';
	import GearSix from 'phosphor-svelte/lib/GearSix';
	import House from 'phosphor-svelte/lib/House';
	import Keyboard from 'phosphor-svelte/lib/Keyboard';
	import Lifebuoy from 'phosphor-svelte/lib/Lifebuoy';
	import SquaresFour from 'phosphor-svelte/lib/SquaresFour';
	import Trash from 'phosphor-svelte/lib/Trash';
	import UploadSimple from 'phosphor-svelte/lib/UploadSimple';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { useAccount } from '#lib/account.svelte.js';
	import NameDialog from '#lib/components/name-dialog.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { KIND, KINDS, type Kind } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		CommandDialog,
		CommandFooter,
		CommandGroup,
		CommandGroupHeading,
		CommandGroupItems,
		CommandInput,
		CommandItem,
		CommandList,
		CommandShortcut
	} from '#lib/registry/ui/command/index.js';
	import { Kbd } from '#lib/registry/ui/kbd/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { Spinner } from '#lib/registry/ui/spinner/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { useScreenActions } from '#lib/screen-actions.svelte.js';
	import { findItems, narrowedTo, type FindItem } from '#lib/screen-actions.ts';
	import type { RegisterableHotkey } from '@tanstack/svelte-hotkeys';
	import { ariaKeys, keyCaps } from '#lib/shell/key-caps.js';
	import { overlays } from '../overlays.svelte.js';
	import { problem } from '../report.svelte.js';
	import { openSettings } from '../settings.js';
	import { chooseFile, importErrorText, importTile } from '../import-tile.js';
	import { startTile } from '../start-tile.js';

	/**
	 * Quick find (⌘K): one field to reach anything. Empty, it offers the tiles changed last,
	 * starting a new one, and the places (Home, Trash, Settings, the shortcuts, a report of a
	 * problem). Typed into, it
	 * finds tiles by their title and by the words inside them (search.find), projects by name,
	 * the actions whose words match, and starts a tile with what was typed as its title (or,
	 * with „Import a file“, from a file). Opened
	 * by ⌘K, the rail's Search key and Home's key on a phone (`overlays.find`).
	 *
	 * First in the list, under its name: what can be done with the thing the screen shows (a
	 * tile, a project, the Trash), exactly as the keys and the menu in that screen's bar offer
	 * it (#lib/screen-actions). An action with several ways (a sheet's Download, „Move to“)
	 * narrows the list to them: the field then says its name, and deleting that goes back.
	 */
	const account = useAccount();
	const client = useConvexClient();
	const workspaceId = $derived(
		account.state.status === 'ready' ? account.state.workspaceId : undefined
	);
	// On a project's page, what is started here is filed in that project.
	const projectId = $derived(
		page.route.id === '/(member)/p/[id]' ? (page.params.id as Id<'projects'>) : undefined
	);

	let query = $state('');
	// What is typed, as the list reads it at once: its own rows (the open screen's actions, the
	// places, the starts) need no answer from anywhere.
	const typed = $derived(query.trim());
	// What is searched for: the same, once typing has paused for a moment.
	let term = $state('');
	$effect(() => {
		const text = typed;
		if (!text) {
			term = '';
			return;
		}
		const wait = setTimeout(() => (term = text), 120);
		return () => clearTimeout(wait);
	});
	// Every opening starts empty (cleared on opening, not on closing, so the list does not
	// change while the dialog fades out).
	let went = false;
	/** The action the list is narrowed to (its ways): chosen here, the field begins with its name. */
	let chosen = $state<{ id: string; label: string } | null>(null);
	let field = $state<HTMLInputElement | null>(null);
	$effect.pre(() => {
		if (!overlays.find) return;
		query = '';
		chosen = null;
		went = false;
	});
	// On close the dialog hands focus back to what had it when ⌘K opened (the rail's Search
	// key), unless ⌘K went somewhere: then the focus stays with the new page or layer.
	function handleCloseAutoFocus(event: Event) {
		if (went) event.preventDefault();
	}

	const open = $derived(overlays.find && workspaceId !== undefined);

	// The open screen's own actions. Whoever needs data to say them (the projects to move to)
	// reads it while this is open.
	const offered = useScreenActions();
	$effect(() => {
		if (offered) offered.asked = open;
	});
	const here = $derived.by(() => {
		const heading = offered?.heading;
		if (!offered || !heading) return null;
		const actions = offered.list;
		const within = narrowedTo(actions, chosen, query);
		const items = findItems(
			actions,
			within ? query : typed,
			(action, way) => m.find_way({ action, way }),
			within
		);
		return { heading, within, items };
	});
	// What it showed stays while it fades out: an action may leave the screen it came from
	// (the trash, a copy), and the list must not change under the closing dialog.
	let hereHeld = $state.raw<typeof here>(null);
	$effect(() => {
		if (overlays.find) hereHeld = here;
	});
	const hereShown = $derived(overlays.find ? here : hereHeld);
	const within = $derived(hereShown?.within);
	const recent = useQuery(api.artifacts.list, () =>
		open && !typed && workspaceId ? { workspaceId } : 'skip'
	);
	// The last list stays while closed (the query is off then), so the dialog fades out with
	// what it showed and opens with it until the fresh one arrives; only in its own workspace.
	let recentHeld = $state<{
		workspaceId: Id<'workspaces'>;
		tiles: NonNullable<typeof recent.data>;
	} | null>(null);
	$effect(() => {
		if (recent.data && workspaceId) recentHeld = { workspaceId, tiles: recent.data };
	});
	const recentShown = $derived(
		recentHeld && recentHeld.workspaceId === workspaceId ? recentHeld.tiles : null
	);
	// Not while the field holds a chosen action's name: that is not something to look for.
	const found = useQuery(api.search.find, () =>
		open && term && !within && workspaceId ? { workspaceId, query: term } : 'skip'
	);
	// The last answer stays while the next one is on its way, so the list does not blink.
	let shown = $state<{ term: string; data: NonNullable<typeof found.data> } | null>(null);
	$effect(() => {
		if (found.data && term) shown = { term, data: found.data };
		if (!term) shown = null;
	});

	// The row Enter does. The Command keeps its own, but the list changes under it (what is
	// typed, an answer arriving), and a row that is gone leaves none chosen: so the first row is
	// chosen again whenever the list changes, unless the person has moved through it since they
	// last typed. While the search has not answered, only the open screen's own rows count:
	// Enter must never start a new tile because the tile looked for was not listed yet.
	let selected = $state('');
	let steered = false;
	const settled = $derived(
		!typed || !!within || shown?.term === typed || (!!found.error && term === typed)
	);
	$effect(() => {
		void query;
		steered = false;
	});
	$effect(() => {
		// what the list is made of
		void [hereShown, typed, shown, recentShown, matching, busy];
		const complete = settled;
		if (!overlays.find) return;
		void tick().then(() => {
			const rows = document.querySelectorAll(
				'#find-list [data-slot="command-item"]:not([data-disabled])'
			);
			const values = Array.from(rows, (row) => row.getAttribute('data-value') ?? '');
			if (steered && values.includes(selected)) return;
			selected = (complete ? values[0] : values.find((value) => value.startsWith('here-'))) ?? '';
		});
	});

	/** A start or an action that is working, by its value; the others wait. */
	let busy = $state<string | null>(null);
	let failure = $state<string | null>(null);
	let naming = $state(false);

	function close() {
		overlays.find = false;
	}
	/** Goes somewhere, then closes; the focus stays with the new page. */
	async function go(to: string) {
		went = true;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass resolve()
		await goto(to);
		close();
	}
	const openTile = (id: Id<'artifacts'>) => go(resolve('/(member)/a/[id]', { id }));
	/** Closes and opens another layer, which takes the focus (so it does not go back). */
	function handOff(open: () => void) {
		went = true;
		close();
		open();
	}
	async function start(kind: Kind, title?: string) {
		if (busy || !workspaceId) return;
		busy = `start-${kind}`;
		failure = null;
		try {
			const id = await startTile(client, { workspaceId, projectId, kind, title });
			await openTile(id);
		} catch (e) {
			failure = errorText(codeOf(e));
		} finally {
			busy = null;
		}
	}
	/** A file the person chooses becomes a tile; ⌘K stays open behind the chooser. */
	async function startFile() {
		if (busy || !workspaceId) return;
		const file = await chooseFile();
		if (!file) return;
		busy = 'start-import';
		failure = null;
		try {
			await openTile(await importTile(client, { workspaceId, projectId, file }));
		} catch (e) {
			failure = importErrorText(e);
		} finally {
			busy = null;
		}
	}
	/** Does one of the open screen's actions, or narrows the list to its ways. */
	function act(item: FindItem) {
		if (!overlays.find || busy) return;
		if (item.narrows) {
			chosen = item.narrows;
			query = `${item.narrows.label} `;
			field?.focus();
			return;
		}
		// What opens a layer of its own (a dialog, the show) keeps the focus it takes.
		went = item.takesFocus;
		close();
		try {
			item.run();
		} catch (e) {
			toast({ title: errorText(codeOf(e)), variant: 'butter' });
		}
	}
	async function createProject(name: string) {
		if (!workspaceId) return;
		const id = await client.mutation(api.projects.create, { workspaceId, name });
		await goto(resolve('/(member)/p/[id]', { id }));
	}

	type Action = {
		id: string;
		label: string;
		icon: Component<{ 'aria-hidden'?: 'true' | true }>;
		keys?: RegisterableHotkey;
		run: () => void;
	};
	const places = $derived<Action[]>([
		{
			id: 'go-home',
			label: m.home_title(),
			icon: House,
			keys: ['G', 'H'],
			run: () => void go(resolve('/'))
		},
		{
			id: 'go-tiles',
			label: m.all_tiles_title(),
			icon: SquaresFour,
			keys: ['G', 'A'],
			run: () => void go(resolve('/(member)/tiles'))
		},
		{
			id: 'go-trash',
			label: m.trash_title(),
			icon: Trash,
			keys: ['G', 'T'],
			run: () => void go(resolve('/(member)/trash'))
		},
		{
			id: 'go-settings',
			label: m.nav_settings(),
			icon: GearSix,
			keys: ['G', 'S'],
			run: () => handOff(() => openSettings())
		},
		{
			id: 'go-shortcuts',
			label: m.shortcuts_title(),
			icon: Keyboard,
			keys: '?',
			run: () => handOff(() => (overlays.shortcuts = true))
		},
		{
			id: 'go-report',
			label: m.report_problem(),
			icon: Lifebuoy,
			run: () => handOff(() => problem.ask())
		}
	]);
	const newProject: Action = {
		id: 'start-project',
		label: m.project_new(),
		icon: FolderSimplePlus,
		run: () => handOff(() => (naming = true))
	};
	const importFile: Action = {
		id: 'start-import',
		label: m.find_import(),
		icon: UploadSimple,
		run: () => void startFile()
	};
	// Typed into: the places, „New project“ and „Import a file“ whose words hold what was typed.
	const matching = $derived(
		typed
			? [...places, newProject, importFile].filter((a) =>
					a.label.toLocaleLowerCase().includes(typed.toLocaleLowerCase())
				)
			: []
	);
</script>

{#snippet caps(keys: RegisterableHotkey)}
	<CommandShortcut>
		{#each keyCaps(keys) as step, i (i)}
			{#each step as cap, j (j)}<Kbd>{cap}</Kbd>{/each}
		{/each}
	</CommandShortcut>
{/snippet}

{#snippet actionItem(action: Action)}
	<CommandItem
		value={action.id}
		onSelect={action.run}
		aria-keyshortcuts={action.keys && ariaKeys(action.keys)}
		disabled={busy !== null}
	>
		<action.icon aria-hidden="true" />{action.label}
		{#if action.keys}{@render caps(action.keys)}{/if}
	</CommandItem>
{/snippet}

{#snippet hereItem(item: FindItem)}
	<CommandItem
		value={item.value}
		onSelect={() => act(item)}
		disabled={item.disabled || busy !== null}
		aria-checked={item.current}
		class={item.destructive
			? 'text-danger-ink data-selected:bg-danger-surface [&>svg]:text-danger-ink'
			: undefined}
	>
		<item.icon aria-hidden="true" /><span class="min-w-0 flex-1 truncate">{item.label}</span>
		{#if item.current}
			<Check aria-hidden="true" class="size-4" />
		{:else if item.narrows}
			<CaretRight aria-hidden="true" class="size-3.5" />
		{/if}
	</CommandItem>
{/snippet}

{#snippet startItem(kind: Kind)}
	{@const Icon = KIND[kind].icon}
	<CommandItem
		value="start-{kind}"
		onSelect={() => start(kind, typed || undefined)}
		disabled={busy !== null}
		aria-busy={busy === `start-${kind}`}
	>
		{#if busy === `start-${kind}`}<Spinner aria-hidden="true" />{:else}<Icon
				aria-hidden="true"
			/>{/if}
		<span class="truncate">{typed ? KIND[kind].startNamed(typed) : KIND[kind].startLabel()}</span>
	</CommandItem>
{/snippet}

{#snippet tileItem(tile: {
	id: Id<'artifacts'>;
	kind: Kind;
	title: string;
	project?: string;
	snippet?: string;
})}
	{@const Icon = KIND[tile.kind].icon}
	<CommandItem value="tile-{tile.id}" onSelect={() => openTile(tile.id)} disabled={busy !== null}>
		<Icon aria-hidden="true" />
		<span class="flex min-w-0 flex-1 flex-col py-1">
			<span class="truncate">{tile.title}</span>
			{#if tile.snippet}
				<span class="truncate text-caption text-cream-ink-3">{tile.snippet}</span>
			{/if}
		</span>
		{#if tile.project}
			<span class="max-w-[40%] shrink-0 truncate text-caption text-cream-ink-3">
				{tile.project}
			</span>
		{/if}
	</CommandItem>
{/snippet}

<!-- Always mounted, so it fades out. What it renders must hold while closed: its queries are
     off then (no data, not loading), and an error thrown here stops the dialog's exit, which
     leaves its veil over the page. No vim bindings: Ctrl+K would mean "previous item" inside,
     and it is the key that opens and closes this dialog (outside a Mac). -->
<CommandDialog
	bind:open={() => overlays.find, (next) => (overlays.find = next)}
	bind:value={selected}
	onCloseAutoFocus={handleCloseAutoFocus}
	aria-label={m.find_title()}
	shouldFilter={false}
	vimBindings={false}
>
	<!-- the field names the list it steers, as a combobox must -->
	<CommandInput
		placeholder={m.find_placeholder()}
		bind:ref={field}
		bind:value={query}
		onkeydown={(event) => {
			if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) steered = true;
			// Narrowed to an action, with nothing typed after its name: one Backspace goes back
			// to the whole list, as taking a chip out of the field would.
			if (event.key === 'Backspace' && within && !query.slice(within.label.length).trim()) {
				event.preventDefault();
				query = '';
				chosen = null;
			}
		}}
		maxlength={100}
		aria-controls="find-list"
	/>
	<CommandList id="find-list">
		{#if failure}
			<!-- a start failed: what happened; the item can be chosen again -->
			<p role="alert" class="px-3 py-2 text-caption text-danger-ink">{failure}</p>
		{/if}
		{#if account.state.status !== 'ready'}
			<!-- no workspace yet: nothing to find in -->
			<p class="px-3 py-8 text-center text-body text-cream-ink-2">{m.find_waiting()}</p>
		{:else}
			{#if hereShown && hereShown.items.length > 0}
				<!-- the open screen's own actions, under its name -->
				<CommandGroup>
					<CommandGroupHeading>
						<span class="block truncate">{hereShown.heading}</span>
					</CommandGroupHeading>
					<CommandGroupItems>
						{#each hereShown.items as item (item.value)}{@render hereItem(item)}{/each}
					</CommandGroupItems>
				</CommandGroup>
			{/if}
			{#if within}
				<!-- narrowed to one action's ways: nothing else is listed -->
				{#if hereShown?.items.length === 0}
					<!-- no results: none of its ways matches what was typed after its name -->
					<p class="px-3 py-4 text-body text-cream-ink-2">
						{m.find_none_within({
							action: within.label,
							query: query.slice(within.label.length).trim()
						})}
					</p>
				{/if}
			{:else if !typed}
				<CommandGroup>
					<CommandGroupHeading>{m.find_recent()}</CommandGroupHeading>
					<CommandGroupItems>
						{#if recent.error}
							<!-- error: the recent tiles could not be read; starting and the places still work -->
							<p role="alert" class="px-3 py-2 text-caption text-cream-ink-2">{m.find_error()}</p>
						{:else if !recentShown}
							<!-- loading (no list read yet): the rows' geometry -->
							<div class="flex flex-col gap-1 px-2.5 py-1" aria-hidden="true">
								<Skeleton class="h-8 w-full" />
								<Skeleton class="h-8 w-full" />
								<Skeleton class="h-8 w-full" />
							</div>
						{:else if recentShown.length === 0}
							<!-- empty: nothing made yet; the starts are right below -->
							<p class="px-3 py-2 text-caption text-cream-ink-3">{m.find_recent_empty()}</p>
						{:else}
							<!-- data: the tiles changed last -->
							{#each recentShown.slice(0, 6) as tile (tile.id)}{@render tileItem(tile)}{/each}
						{/if}
					</CommandGroupItems>
				</CommandGroup>
				<CommandGroup>
					<CommandGroupHeading>{m.find_start()}</CommandGroupHeading>
					<CommandGroupItems>
						{#each KINDS as kind (kind)}{@render startItem(kind)}{/each}
						{@render actionItem(newProject)}
						{@render actionItem(importFile)}
					</CommandGroupItems>
				</CommandGroup>
				<CommandGroup>
					<CommandGroupHeading>{m.find_go()}</CommandGroupHeading>
					<CommandGroupItems>
						{#each places as action (action.id)}{@render actionItem(action)}{/each}
					</CommandGroupItems>
				</CommandGroup>
			{:else}
				{#if !shown && found.isLoading}
					<!-- loading: the first answer for this search is on its way -->
					<p class="flex items-center justify-center gap-2 px-3 py-6 text-body text-cream-ink-2">
						<Spinner aria-hidden="true" />{m.find_searching()}
					</p>
				{:else if found.error}
					<!-- error: search failed; starting a tile with this title still works -->
					<p role="alert" class="px-3 py-4 text-body text-cream-ink-2">{m.find_error()}</p>
				{:else if shown && shown.data.tiles.length === 0 && shown.data.projects.length === 0 && matching.length === 0 && !hereShown?.items.length}
					<!-- no results: nothing matches; it can still be started below -->
					<p class="px-3 py-4 text-body text-cream-ink-2">{m.find_none({ query: shown.term })}</p>
				{:else if shown}
					<!-- data: tiles, then projects, then the actions that match -->
					{#if shown.data.tiles.length > 0}
						<CommandGroup>
							<CommandGroupHeading>{m.find_tiles()}</CommandGroupHeading>
							<CommandGroupItems>
								{#each shown.data.tiles as tile (tile.id)}{@render tileItem(tile)}{/each}
							</CommandGroupItems>
						</CommandGroup>
					{/if}
					{#if shown.data.projects.length > 0}
						<CommandGroup>
							<CommandGroupHeading>{m.projects_title()}</CommandGroupHeading>
							<CommandGroupItems>
								{#each shown.data.projects as project (project.id)}
									<CommandItem
										value="project-{project.id}"
										onSelect={() => void go(resolve('/(member)/p/[id]', { id: project.id }))}
									>
										<FolderSimple aria-hidden="true" /><span class="truncate">{project.name}</span>
									</CommandItem>
								{/each}
							</CommandGroupItems>
						</CommandGroup>
					{/if}
				{/if}
				{#if matching.length > 0}
					<CommandGroup>
						<CommandGroupHeading>{m.find_actions()}</CommandGroupHeading>
						<CommandGroupItems>
							{#each matching as action (action.id)}{@render actionItem(action)}{/each}
						</CommandGroupItems>
					</CommandGroup>
				{/if}
				<CommandGroup>
					<CommandGroupHeading>{m.find_start()}</CommandGroupHeading>
					<CommandGroupItems>
						{#each KINDS as kind (kind)}{@render startItem(kind)}{/each}
					</CommandGroupItems>
				</CommandGroup>
			{/if}
		{/if}
	</CommandList>
	<!-- the keys, where there is a keyboard to press them -->
	<CommandFooter class="pointer-coarse:hidden">
		<span><Kbd>↑</Kbd><Kbd>↓</Kbd> {m.find_choose()}</span>
		<span><Kbd>↵</Kbd> {m.find_open()}</span>
		{#if within}
			<!-- narrowed to one action's ways: the way back to the whole list -->
			<span><Kbd>{m.key_backspace()}</Kbd> {m.find_back()}</span>
		{/if}
		<span><Kbd>{m.key_escape()}</Kbd> {m.find_close()}</span>
	</CommandFooter>
</CommandDialog>

<NameDialog
	bind:open={naming}
	title={m.project_new()}
	label={m.project_name()}
	action={m.project_create()}
	maxlength={LIMITS.projectName}
	onsave={createProject}
/>
