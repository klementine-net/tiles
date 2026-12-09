<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import CaretLeft from 'phosphor-svelte/lib/CaretLeft';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import GearSix from 'phosphor-svelte/lib/GearSix';
	import House from 'phosphor-svelte/lib/House';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import Moon from 'phosphor-svelte/lib/Moon';
	import Plus from 'phosphor-svelte/lib/Plus';
	import SidebarSimple from 'phosphor-svelte/lib/SidebarSimple';
	import SquaresFour from 'phosphor-svelte/lib/SquaresFour';
	import Sun from 'phosphor-svelte/lib/Sun';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { api } from '#convex/_generated/api.js';
	import { useAccount } from '#lib/account.svelte.js';
	import NameDialog from '#lib/components/name-dialog.svelte';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import WorkspaceSwitch from '#lib/components/workspace-switch.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Avatar, AvatarFallback, AvatarImage } from '#lib/registry/ui/avatar/index.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Kbd } from '#lib/registry/ui/kbd/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { keyCaps } from '#lib/shell/key-caps.js';
	import { userOf, type Viewer } from '#lib/viewer.js';
	import { appearance } from '../appearance.svelte.js';
	import { overlays } from '../overlays.svelte.js';
	import { railActs } from '../rail-acts.js';
	import { rail } from '../rail.svelte.js';
	import { openSettings } from '../settings.js';
	import { updates } from '../updates.svelte.js';
	import RailDrop from './rail-drop.svelte';
	import RailTile from './rail-tile.svelte';
	import RailTileList from './rail-tile-list.svelte';

	/**
	 * The rail: the
	 * wordmark with the key that hides the rail, the workspace, then the keys (Search opens ⌘K,
	 * Settings its dialog) and the place Home. Below them, scrolling by themselves, the person's
	 * pinned tiles and the workspace's tiles: the way to all of them, the folders (each a place
	 * that opens here to what is filed in it; „+“ names a new one), then the tiles filed in
	 * none, changed last first. At the foot the Trash, and the account by its initial with the
	 * appearance key. A tile dragged from a list or from here onto a folder is filed there, onto
	 * the Trash goes to the trash (rail-drop).
	 *
	 * In the desktop window the rail is the window's own, beside the tabs (rail-acts.ts): its
	 * places open in the tab in front (Ctrl or ⌘ click, or the middle button: in a new tab),
	 * its keys act on that tab, its head is where the window is taken by, and it carries Back
	 * and Forward, which a browser would offer.
	 */
	let { viewer }: { viewer: Viewer } = $props();

	const account = useAccount();
	const client = useConvexClient();
	const workspaceId = $derived(
		account.state.status === 'ready' ? account.state.workspaceId : undefined
	);
	const pins = useQuery(api.pins.list, () => (workspaceId ? { workspaceId } : 'skip'));
	const projects = useQuery(api.projects.list, () => (workspaceId ? { workspaceId } : 'skip'));
	let naming = $state(false);

	const me = useQuery(api.account.me, () => (account.state.status === 'ready' ? {} : 'skip'));
	const user = $derived(userOf(viewer, me.data?.name));
	const name = $derived(user?.name || user?.email || '');
	const acts = railActs();
	const current = (href: string) =>
		(acts ? acts.path() : page.url.pathname) === href ? 'page' : undefined;
	const find = () => (acts ? acts.find() : (overlays.find = true));
	const settings = () => (acts ? acts.settings() : openSettings());

	/** A place of the rail pressed where the rail acts on a tab: the link does not go by itself. */
	function place(event: MouseEvent) {
		if (!acts || (event.button !== 0 && event.button !== 1)) return;
		const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
		if (!link || link.origin !== location.origin) return;
		event.preventDefault();
		const tab = event.button === 1 || event.ctrlKey || event.metaKey;
		acts.go(link.pathname + link.search + link.hash, { tab, background: tab && !event.shiftKey });
	}
	const findCaps = $derived(keyCaps('Mod+K')[0]);
	const hideCaps = $derived(keyCaps('Mod+\\')[0].join(' '));

	async function createProject(projectName: string) {
		if (!workspaceId) return;
		const id = await client.mutation(api.projects.create, { workspaceId, name: projectName });
		const href = resolve('/(member)/p/[id]', { id });
		if (acts) acts.go(href, { tab: false, background: false });
		else await goto(href);
	}

	// Dragging the edge sets the width; the arrow keys do the same from the keyboard.
	let dragging = $state(false);
	function startResize(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		const handle = event.currentTarget as HTMLElement;
		handle.setPointerCapture(event.pointerId);
		dragging = true;
		const left = handle.parentElement!.getBoundingClientRect().left;
		const move = (e: PointerEvent) => rail.resize(e.clientX - left);
		const end = () => {
			dragging = false;
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', end);
			handle.removeEventListener('pointercancel', end);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', end);
		handle.addEventListener('pointercancel', end);
	}
	function resizeKey(event: KeyboardEvent) {
		const step = event.shiftKey ? 48 : 16;
		if (event.key === 'ArrowLeft') rail.resize(rail.width - step);
		else if (event.key === 'ArrowRight') rail.resize(rail.width + step);
		else if (event.key === 'Home') rail.resize(0);
		else if (event.key === 'End') rail.resize(Infinity);
		else return;
		event.preventDefault();
	}
</script>

<!-- The links inside are what is pressed (Enter on one is a click); the handlers on the rail
     only decide where a pressed link opens. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<nav
	class="rail"
	aria-label={m.sidebar_label()}
	data-dragging={dragging || undefined}
	data-window={acts ? '' : undefined}
	data-system-keys={acts?.systemKeys || undefined}
	onclick={place}
	onauxclick={place}
>
	<div class="head" data-tauri-drag-region>
		<div class="wordmark" data-tauri-drag-region>{m.brand()}</div>
		{#if acts}
			<div class="history">
				<Button
					variant="quiet"
					size="icon-sm"
					class="text-cream-ink-3"
					aria-label={m.history_back()}
					onclick={acts.back}><CaretLeft aria-hidden="true" /></Button
				>
				<Button
					variant="quiet"
					size="icon-sm"
					class="text-cream-ink-3"
					aria-label={m.history_forward()}
					onclick={acts.forward}><CaretRight aria-hidden="true" /></Button
				>
			</div>
		{/if}
		<ToolHint label={m.rail_hide()} shortcut={hideCaps}>
			{#snippet control(props)}
				<Button
					{...props}
					variant="quiet"
					size="icon-sm"
					class="text-cream-ink-3"
					aria-label={m.rail_hide()}
					aria-keyshortcuts="Control+\ Meta+\"
					onclick={() => rail.toggle(true)}><SidebarSimple aria-hidden="true" /></Button
				>
			{/snippet}
		</ToolHint>
	</div>
	<div class="workspace"><WorkspaceSwitch /></div>
	<!-- ⌘K opens over the page (quick-find.svelte), so Search is a key, not a place -->
	<button
		type="button"
		class="nav-item"
		aria-haspopup="dialog"
		aria-keyshortcuts="Meta+K Control+K"
		onclick={find}
	>
		<MagnifyingGlass size={18} aria-hidden="true" />{m.find_key()}
		<span class="caps" aria-hidden="true"
			>{#each findCaps as cap (cap)}<Kbd>{cap}</Kbd>{/each}</span
		>
	</button>
	<a class="nav-item" href={resolve('/')} aria-current={current(resolve('/'))}>
		<House size={18} aria-hidden="true" />{m.home_title()}
	</a>
	<!-- Settings opens over the page (settings-dialog.svelte), so it is a key, not a place -->
	<button
		type="button"
		class="nav-item"
		aria-haspopup="dialog"
		aria-expanded={page.state.settings !== undefined}
		onclick={settings}
	>
		<GearSix size={18} aria-hidden="true" />{m.nav_settings()}
		{#if updates.latest}
			<!-- a newer version is out: Settings › General says which, and where its download is -->
			<span class="news"><span class="sr-only">{m.update_mark()}</span></span>
		{/if}
	</button>

	<div class="lists">
		{#if workspaceId}
			{#if pins.error}
				<!-- error: the pinned tiles could not be read; the rest of the rail works -->
				<p class="section-head">{m.rail_pinned()}</p>
				<p role="alert" class="quiet-line">{m.rail_pinned_error()}</p>
			{:else if pins.data && pins.data.length > 0}
				<!-- data: the person's pinned tiles; none pinned: no section (the tile menu pins) -->
				<p class="section-head" id="rail-pinned">{m.rail_pinned()}</p>
				<ul aria-labelledby="rail-pinned">
					{#each pins.data as tile (tile.id)}
						<li animate:glide in:arrive out:leave>
							<RailTile {tile} {workspaceId} {current} />
						</li>
					{/each}
				</ul>
			{/if}

			<div class="section-head">
				<span id="rail-tiles">{m.rail_tiles()}</span>
				<Button
					variant="quiet"
					size="icon-sm"
					class="size-6 text-cream-ink-3"
					aria-label={m.project_new()}
					onclick={() => (naming = true)}><Plus aria-hidden="true" /></Button
				>
			</div>
			{@const all = resolve('/(member)/tiles')}
			<a class="nav-item sub" href={all} aria-current={current(all)}>
				<SquaresFour size={16} aria-hidden="true" />{m.all_tiles_title()}
			</a>
			{#if projects.isLoading}
				<!-- loading: the rows' geometry -->
				<div class="flex flex-col gap-1.5 px-2.5 py-1" aria-hidden="true">
					<Skeleton class="h-5 w-3/4" />
					<Skeleton class="h-5 w-1/2" />
				</div>
			{:else if projects.error}
				<!-- error: the folders could not be read; All tiles still lists every tile -->
				<p role="alert" class="quiet-line">{m.rail_projects_error()}</p>
			{:else if projects.data.length > 0}
				<!-- data: by name; each is a place, opens here to its tiles, and takes a dragged
				     tile. None yet: no rows („+“ above names the first) -->
				<ul aria-label={m.projects_title()}>
					{#each projects.data as project (project.id)}
						{@const href = resolve('/(member)/p/[id]', { id: project.id })}
						{@const open = rail.open.includes(project.id)}
						<li animate:glide in:arrive out:leave>
							<RailDrop target={{ kind: 'project', id: project.id, name: project.name }}>
								<div class="nav-item sub folder">
									<button
										type="button"
										class="fold"
										aria-expanded={open}
										aria-controls="rail-folder-{project.id}"
										aria-label={m.rail_folder_tiles({ name: project.name })}
										onclick={() => rail.fold(project.id)}
									>
										<CaretRight size={14} aria-hidden="true" />
									</button>
									<a {href} aria-current={current(href)}>
										<span class="truncate">{project.name}</span>
									</a>
								</div>
							</RailDrop>
							{#if open}
								<div class="filed" id="rail-folder-{project.id}">
									<RailTileList
										{workspaceId}
										projectId={project.id}
										count={12}
										more={href}
										{current}
									/>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			<RailTileList {workspaceId} count={8} more={all} {current} />
		{/if}
	</div>

	<RailDrop target={{ kind: 'trash' }}>
		<a
			class="nav-item"
			href={resolve('/(member)/trash')}
			aria-current={current(resolve('/(member)/trash'))}
		>
			<Trash size={18} aria-hidden="true" />{m.trash_title()}
		</a>
	</RailDrop>
	<div class="foot">
		{#if user}
			<Avatar size="sm" variant="cream" aria-hidden="true">
				{#if user.picture}<AvatarImage src={user.picture} alt="" />{/if}
				<AvatarFallback>{name.trim().charAt(0).toUpperCase()}</AvatarFallback>
			</Avatar>
			<span class="truncate">{name}</span>
		{/if}
		<Button
			variant="quiet"
			size="icon-sm"
			class="ml-auto"
			aria-label={m.theme_toggle()}
			aria-pressed={appearance.dark}
			onclick={() => appearance.set(appearance.dark ? 'light' : 'dark')}
			>{#if appearance.dark}<Sun aria-hidden="true" />{:else}<Moon
					aria-hidden="true"
				/>{/if}</Button
		>
	</div>
	<!-- The edge: drag it, or focus it and use the arrow keys, to set the rail's width. A
	     focusable separator is ARIA's window splitter, an interactive control. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="edge"
		role="separator"
		tabindex="0"
		aria-orientation="vertical"
		aria-label={m.rail_resize()}
		aria-valuemin={184}
		aria-valuemax={360}
		aria-valuenow={rail.width}
		onpointerdown={startResize}
		onkeydown={resizeKey}
		ondblclick={() => rail.resize(216)}
	></div>
</nav>

<NameDialog
	bind:open={naming}
	title={m.project_new()}
	label={m.project_name()}
	action={m.project_create()}
	maxlength={LIMITS.projectName}
	onsave={createProject}
/>

<style>
	.rail {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 14px 12px 14px;
		border-right: 1px solid var(--cream-edge);
		min-height: 0;
		min-width: 0;
	}
	.rail[data-dragging] {
		user-select: none;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 0 0 10px 10px;
	}
	.wordmark {
		font-weight: 600;
		font-size: 19px;
		letter-spacing: -0.04em;
		white-space: nowrap;
		overflow: hidden;
	}
	/* The desktop window: Back and Forward stand before the key that hides the rail, and a
	   Mac's own three buttons lie over the head's start. */
	.history {
		display: flex;
		margin-inline-start: auto;
	}
	.rail[data-system-keys] .head {
		padding-inline-start: 78px;
	}
	/* The desktop window: the head stands in the same strip as the row of tabs beside it
	   (44px, its keys centred in it), so the rail begins higher than in a browser. */
	.rail[data-window] {
		padding-top: 6px;
	}
	.rail[data-window] .head {
		padding-bottom: 12px;
	}
	/* The workspace's name (and switch) sits between the wordmark and the places; empty for
	   a person with one workspace of their own. */
	.workspace:not(:empty) {
		padding-bottom: 8px;
	}
	.rail :global(.nav-item) {
		width: 100%;
		cursor: pointer;
		text-align: left;
		display: flex;
		align-items: center;
		gap: 11px;
		height: 34px;
		padding: 0 10px;
		border-radius: 10px;
		font-size: 14px;
		color: var(--cream-ink2);
		text-decoration: none;
		min-width: 0;
	}
	/* A glyph keeps its size beside a name too long for the rail. */
	.rail :global(.nav-item svg) {
		flex: none;
	}
	.rail :global(.nav-item:hover) {
		color: var(--cream-ink);
	}
	.rail :global(.nav-item:active) {
		background: color-mix(in oklab, var(--surface) 55%, transparent);
	}
	.rail :global(.nav-item[aria-current='page']),
	.folder:has(a[aria-current='page']) {
		background: var(--surface);
		color: var(--cream-ink);
		font-weight: 600;
	}
	.rail :global(.nav-item.sub) {
		height: 30px;
		gap: 10px;
		font-size: 13.5px;
	}
	/* A folder: the key that opens it stands where a tile has its glyph, then its name, which
	   is the way to its page. */
	.rail .nav-item.folder {
		padding: 0;
		gap: 0;
	}
	.fold {
		flex: none;
		display: grid;
		place-items: center;
		width: 36px;
		height: 100%;
		padding: 0 0 0 0;
		border-radius: 10px;
		color: var(--cream-ink3);
		cursor: pointer;
	}
	.fold:hover {
		color: var(--cream-ink);
	}
	.fold :global(svg) {
		transition: rotate var(--dur-quick) var(--ease-settle);
	}
	.fold[aria-expanded='true'] :global(svg) {
		rotate: 90deg;
	}
	.fold:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}
	.folder a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		height: 100%;
		padding-right: 10px;
		color: inherit;
		text-decoration: none;
	}
	.folder a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
		border-radius: 10px;
	}
	/* What is filed in an open folder stands a step in. */
	.filed {
		padding-left: 16px;
	}
	.rail :global(.nav-item.more) {
		color: var(--cream-ink3);
		padding-left: 36px;
	}
	@media (prefers-reduced-motion: reduce) {
		.fold :global(svg) {
			transition: none;
		}
	}
	/* At full strength: faded, the caps' letters fell below the contrast small text needs. */
	.caps {
		margin-left: auto;
		display: flex;
		gap: 2px;
	}
	/* A newer version is out: a quiet dot at the row's end, in the row's own ink. */
	.news {
		margin-left: auto;
		flex: none;
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: currentColor;
	}
	/* Pinned and Tiles: the part of the rail that grows, scrolling by itself. */
	.lists {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		margin: 6px -12px 6px;
		padding: 0 12px;
	}
	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 28px;
		margin-top: 12px;
		padding: 0 4px 0 10px;
		font-size: 12.5px;
		color: var(--cream-ink3);
	}
	.rail :global(.quiet-line) {
		padding: 2px 10px 6px;
		font-size: 13px;
		color: var(--cream-ink3);
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 4px 0 10px;
		font-size: 13.5px;
	}
	/* The edge's hit area is 9px wide over the border; a line shows while it is hovered or held. */
	.edge {
		position: absolute;
		top: 0;
		bottom: 0;
		right: -5px;
		width: 9px;
		cursor: col-resize;
		touch-action: none;
		z-index: 1;
	}
	.edge::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: 3px;
		width: 3px;
		border-radius: 2px;
		background: var(--focus-ring);
		opacity: 0;
		transition: opacity var(--dur-press, 80ms) ease-out;
	}
	.edge:hover::after,
	.rail[data-dragging] .edge::after,
	.edge:focus-visible::after {
		opacity: 1;
	}
	.edge:focus-visible {
		outline: none;
	}
</style>
