<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SidebarSimple from 'phosphor-svelte/lib/SidebarSimple';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Toaster } from '#lib/registry/ui/toast/index.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { inTab, tell } from '#lib/desktop/bridge.js';
	import { THEME_KEY } from '#lib/shell/appearance.js';
	import { keyCaps } from '#lib/shell/key-caps.js';
	import PageChange from '#lib/shell/page-change.svelte';
	import ShortcutsSheet from '#lib/shell/shortcuts-sheet.svelte';
	import { provideScreenActions } from '#lib/screen-actions.svelte.js';
	import { createShortcuts } from '#lib/shell/shortcuts.svelte.js';
	import type { Viewer } from '#lib/viewer.js';
	import { appearance } from '../appearance.svelte.js';
	import { overlays } from '../overlays.svelte.js';
	import { rail } from '../rail.svelte.js';
	import { openSettings } from '../settings.js';
	import ConnectionNote from './connection-note.svelte';
	import QuickFind from './quick-find.svelte';
	import Rail from './rail.svelte';
	import SettingsDialog from './settings/settings-dialog.svelte';
	import TabPage from './tab-page.svelte';

	/**
	 * The window: the rail at the left (its width set by its edge,
	 * hidden and shown with ⌘\ or its key, both kept on this device), the screen beside it (each
	 * page brings its own bar and columns), and what opens over them: ⌘K, the `?` sheet, the
	 * Settings dialog, the connection note and the Toaster. Under 860px the rail hides; the bar's
	 * back caret is the way.
	 *
	 * As a tab of the desktop window (`embedded`, or found out in the browser where the server
	 * could not know) the page has no rail: the window's own stands beside all tabs. The key
	 * that hides the rail is passed on to the window.
	 */
	let {
		viewer,
		invites,
		embedded = false,
		children
	}: {
		viewer: Viewer;
		/** Whether this server can invite people into a workspace (+layout.server.ts). */
		invites: boolean;
		/** The page is loaded into a tab of the desktop window (hooks.server.ts). */
		embedded?: boolean;
		children: Snippet;
	} = $props();

	// The server knows from the request; a browser that does not say is asked once the page runs.
	let inFrame = $state(false);
	const tab = $derived(embedded || inFrame);

	onMount(() => {
		inFrame = inTab();
		rail.load();
		appearance.load();
		// The appearance chosen in another tab of the desktop window (or another window) is followed.
		const stored = (event: StorageEvent) => {
			if (event.key === THEME_KEY) appearance.sync();
		};
		window.addEventListener('storage', stored);
		return () => window.removeEventListener('storage', stored);
	});

	// What the open screen offers to do with what it shows; ⌘K lists it.
	provideScreenActions();

	createShortcuts(() => [
		{
			keys: 'Mod+K',
			label: m.shortcut_find(),
			group: m.shortcuts_navigation(),
			run: () => (overlays.find = !overlays.find)
		},
		{
			keys: ['G', 'H'],
			label: m.shortcut_go_home(),
			group: m.shortcuts_navigation(),
			run: () => void goto(resolve('/'))
		},
		{
			keys: ['G', 'A'],
			label: m.shortcut_go_tiles(),
			group: m.shortcuts_navigation(),
			run: () => void goto(resolve('/(member)/tiles'))
		},
		{
			keys: ['G', 'T'],
			label: m.shortcut_go_trash(),
			group: m.shortcuts_navigation(),
			run: () => void goto(resolve('/(member)/trash'))
		},
		{
			keys: ['G', 'S'],
			label: m.shortcut_go_settings(),
			group: m.shortcuts_navigation(),
			run: () => openSettings()
		},
		{
			keys: 'Mod+\\',
			label: m.shortcut_toggle_rail(),
			group: m.shortcuts_navigation(),
			run: () => (tab ? tell({ type: 'key', key: 'rail' }) : rail.toggle())
		}
	]);
</script>

<TooltipProvider>
	<div
		class="app"
		data-rail={tab ? 'none' : rail.hidden ? 'hidden' : 'shown'}
		style:--rail-width="{rail.width}px"
	>
		<!-- With a keyboard, the first Tab offers the way past the rail (a dozen stops) to the
		     screen itself; it shows only while it has the focus. -->
		<Button
			variant="secondary"
			size="sm"
			class="skip"
			onclick={() => document.getElementById('content')?.focus()}>{m.skip_to_content()}</Button
		>
		{#if !tab}<div class="rail-slot" inert={rail.hidden}><Rail {viewer} /></div>{/if}
		{#if rail.hidden && !tab}
			<!-- the rail is hidden: the key that brings it back, where its own key was -->
			<div class="show-rail">
				<ToolHint label={m.rail_show()} shortcut={keyCaps('Mod+\\')[0].join(' ')}>
					{#snippet control(props)}
						<Button
							{...props}
							variant="quiet"
							size="icon-sm"
							class="text-cream-ink-3"
							aria-label={m.rail_show()}
							aria-keyshortcuts="Control+\ Meta+\"
							onclick={() => rail.toggle(false)}><SidebarSimple aria-hidden="true" /></Button
						>
					{/snippet}
				</ToolHint>
			</div>
		{/if}
		<!-- The page comes in from the rail's side; `g` chords switch at once. -->
		<main id="content" class="screen" tabindex="-1">
			<PageChange class="flex min-h-0 min-w-0 flex-1 flex-col">{@render children()}</PageChange>
		</main>
		<QuickFind />
		<ShortcutsSheet bind:open={() => overlays.shortcuts, (open) => (overlays.shortcuts = open)} />
		<SettingsDialog {viewer} {invites} />
		<ConnectionNote />
		<TabPage />
		<div class="fixed bottom-4 left-1/2 z-40 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2">
			<Toaster aria-label={m.toasts_label()} class="inset-x-0" />
		</div>
	</div>
</TooltipProvider>

<style>
	.app {
		position: relative;
		display: grid;
		grid-template-columns: var(--rail-width, 216px) minmax(0, 1fr);
		height: 100dvh;
		background: var(--canvas-ground);
		color: var(--cream-ink);
	}
	.rail-slot {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
	}
	.rail-slot > :global(nav) {
		flex: 1;
	}
	.app > .screen {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	/* The screen takes the focus from „Skip to content“ so the next Tab starts inside it; a ring
	   around the whole screen would say nothing. */
	.app > .screen:focus {
		outline: none;
	}
	.app > :global(.skip) {
		position: absolute;
		top: 12px;
		left: 12px;
		z-index: 50;
	}
	.app > :global(.skip:not(:focus-visible)) {
		clip-path: inset(50%);
		width: 1px;
		height: 1px;
		padding: 0;
		overflow: hidden;
		white-space: nowrap;
	}
	/* A tab of the desktop window: no rail here, the screen is all there is. */
	.app[data-rail='none'] {
		grid-template-columns: minmax(0, 1fr);
	}
	/* The window's rail carries Search and Settings, however narrow the tab's page is: Home's
	   own keys for a screen without a rail stay away. */
	.app[data-rail='none'] :global(.settings-key) {
		display: none;
	}
	/* Hidden: the screen takes the whole width; a row of tools at a screen's top (a tile's)
	   leaves room for the key that shows the rail, which sits in that row's line. */
	.app[data-rail='hidden'] {
		grid-template-columns: 0 minmax(0, 1fr);
		--screen-lead: 40px;
		/* A tile without tools at its top keeps a row free for the key (live/frame.svelte). */
		--screen-lead-row: 44px;
	}
	.app[data-rail='hidden'] .rail-slot {
		visibility: hidden;
	}
	/* In the line of a 44px row of tools: the key is 32px. */
	.show-rail {
		position: absolute;
		top: 6px;
		left: 12px;
		z-index: 2;
	}
	@media (max-width: 860px) {
		.app,
		.app[data-rail='hidden'] {
			grid-template-columns: minmax(0, 1fr);
			--screen-lead: 0px;
			--screen-lead-row: 0px;
		}
		.rail-slot,
		.show-rail {
			display: none;
		}
	}
</style>
