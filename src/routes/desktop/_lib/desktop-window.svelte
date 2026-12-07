<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import SidebarSimple from 'phosphor-svelte/lib/SidebarSimple';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import { DESKTOP_PATH, fromTab, tellTab, type TabKey } from '#lib/desktop/bridge.js';
	import { provideTabPins } from '#lib/desktop/tab-pins.svelte.js';
	import { shellWindow, type ShellWindow } from '#lib/desktop/shell.js';
	import {
		activated,
		brought,
		closed,
		HOME,
		kept,
		moved,
		opened,
		ordered,
		ownPath,
		pinnedPage,
		pinnedPaths,
		reported,
		restored,
		shifted,
		stepped,
		TABS_KEY,
		tabTitle,
		type Tabs
	} from '#lib/desktop/tabs.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Toaster } from '#lib/registry/ui/toast/index.js';
	import { TooltipProvider } from '#lib/registry/ui/tooltip/index.js';
	import { THEME_KEY } from '#lib/shell/appearance.js';
	import { keyCaps } from '#lib/shell/key-caps.js';
	import { isMac } from '#lib/shell/shortcuts.svelte.js';
	import type { Viewer } from '#lib/viewer.js';
	import { appearance } from '../../_lib/appearance.svelte.js';
	import Rail from '../../_lib/components/rail.svelte';
	import { provideRailActs } from '../../_lib/rail-acts.js';
	import { rail } from '../../_lib/rail.svelte.js';
	import TabStrip from './tab-strip.svelte';

	/**
	 * The desktop window. At the left, full height, the rail: the window's own, one for all
	 * tabs. Beside it the row of tabs, which is also the window's title bar, and under the row
	 * one page of the app per tab, each in a frame of its own and without a rail
	 * (src/lib/desktop/tabs.ts has the tabs' rules). A frame is made when its tab first comes
	 * to the front and stays until the tab is closed, so a page keeps its scroll place, what
	 * was typed and its Undo while another tab is in front. The tabs are kept on this device.
	 *
	 * The rail acts on the tab in front: a place opens there (or in a tab of its own), Search
	 * and Settings open over that tab's page, and the rail marks where that tab is.
	 *
	 * Back and Forward undo the last move in the window, and the tab it happened in comes to
	 * the front, so they never change a page nobody is looking at.
	 *
	 * This page itself never goes anywhere: whatever asks it to (a link, a `goto`) is shown in
	 * the tab in front instead. A window that left this page would have no title bar.
	 */
	let { viewer, children }: { viewer: Viewer; children: Snippet } = $props();

	// Null until the kept tabs are read: that needs the browser.
	let win = $state<Tabs | null>(null);
	// The tabs that have a frame, and the address each frame was first given. A frame moves on
	// by itself afterwards; giving it its tab's newer address would load the page a second time.
	let framed = $state<{ id: string; first: string }[]>([]);
	// Each tab's frame while it exists, by the tab's id. Looked up when a message arrives or the
	// keys are handed over; nothing on screen is drawn from it, so it is a plain record.
	const frames: Record<string, HTMLIFrameElement> = {};
	// A tab's page hears the window once it runs, and says where it is first. What the window
	// has for a page before that (a place, Search) waits for it: the last thing asked wins.
	const ready: Record<string, true> = {};
	const waiting: Record<string, Parameters<typeof tellTab>[1]> = {};
	function say(id: string, message: Parameters<typeof tellTab>[1]) {
		if (ready[id]) tellTab(frames[id], message);
		else waiting[id] = message;
	}
	// The desktop app's window, whose title bar the row of tabs is; null in a browser.
	let shell = $state<ShellWindow | null>(null);
	let maximized = $state(false);
	let mac = $state(false);

	const front = $derived(win?.tabs.find((t) => t.id === win?.active) ?? null);
	const title = $derived(front ? tabTitle(front.title, m.brand()) : '');
	const frontPath = $derived((front?.url ?? HOME).split(/[?#]/)[0]);

	function apply(changed: Tabs) {
		if (changed === win) return;
		// The pinned tabs stay at the start, whatever moved (a tab dragged among them).
		const next = ordered(changed);
		win = next;
		// A closed tab's frame goes; the tab in front gets one if it has none yet.
		framed = framed.filter((f) => next.tabs.some((t) => t.id === f.id));
		if (!framed.some((f) => f.id === next.active)) {
			const tab = next.tabs.find((t) => t.id === next.active);
			if (tab) framed = [...framed, { id: tab.id, first: tab.url }];
		}
		try {
			localStorage.setItem(TABS_KEY, kept(next));
		} catch {
			// No storage (a private window): the tabs last as long as the window.
		}
	}

	/** The keys go to the page in front. */
	async function enter() {
		await tick();
		if (win) frames[win.active]?.contentWindow?.focus();
	}

	function activate(id: string, keep = false) {
		if (!win) return;
		apply(activated(win, id));
		if (!keep) void enter();
	}

	function close(id: string) {
		if (!win) return;
		apply(closed(win, id));
		void enter();
	}

	function open(url: string, o: { after?: string; background?: boolean } = {}) {
		if (!win) return;
		apply(opened(win, url, o));
		if (!o.background) void enter();
	}

	/**
	 * Pins the tab on this page (opening one), or unpins it: the tile menu's „Pin tab“. `from`:
	 * the tab whose menu it was (a tab's own, or one in the page it shows), pinned itself where
	 * it shows this page.
	 */
	function pin(url: string, from?: string) {
		if (!win) return;
		const was = win.active;
		apply(pinnedPage(win, url, from));
		if (win.active !== was) void enter();
	}

	// The tile menu here (the rail, the row of tabs) pins directly; the pages in the tabs are
	// told which pages are pinned, for their own menus.
	provideTabPins({
		pinned: (path) => pins.includes(path),
		toggle: pin
	});
	const pins = $derived(win ? pinnedPaths(win) : []);
	const pinsWord = $derived(pins.join('\n'));
	// Only to pages that listen already (one that starts later hears it then), and never
	// through `say`, whose waiting place holds a page to go to.
	$effect(() => {
		const urls = pinsWord ? pinsWord.split('\n') : [];
		for (const f of untrack(() => framed)) {
			if (ready[f.id]) tellTab(frames[f.id], { type: 'pins', urls });
		}
	});

	/** Shows a page of the app in the tab in front. */
	function show(url: string) {
		if (!win || !ownPath(url)) return;
		say(win.active, { type: 'go', url });
		void enter();
	}

	function key(which: TabKey) {
		if (!win) return;
		if (which === 'new') open(HOME);
		else if (which === 'close') close(win.active);
		else if (which === 'rail') rail.toggle();
		else if (which === 'earlier' || which === 'later') {
			// The tab in front, one place along the row. Pressed in the row, the keys stay with
			// the tab (moving it in the page drops its focus); pressed in a page, with the page.
			const id = win.active;
			const inRow = document.activeElement?.closest('[role="tablist"]') != null;
			apply(shifted(win, id, which === 'later' ? 1 : -1));
			if (inRow) void tick().then(() => document.getElementById(`tab-${id}`)?.focus());
			else void enter();
		} else {
			apply(stepped(win, which === 'next' ? 1 : -1));
			void enter();
		}
	}

	/** A tab dragged to another place in the row (`index` counts the row without it). */
	function move(id: string, index: number) {
		if (win) apply(moved(win, id, index));
	}

	// What the rail's places and keys act on: the tab in front.
	provideRailActs({
		path: () => frontPath,
		go: (href, how) => {
			if (how.tab) open(href, { after: win?.active, background: how.background });
			else show(href);
		},
		find: () => {
			if (win) say(win.active, { type: 'do', what: 'find' });
			void enter();
		},
		settings: () => {
			if (win) say(win.active, { type: 'do', what: 'settings' });
			void enter();
		},
		back: () => history.back(),
		forward: () => history.forward(),
		get systemKeys() {
			return mac && shell !== null;
		}
	});

	// This page stays where it is: a move away is shown in the tab in front instead.
	beforeNavigate((navigation) => {
		const to = navigation.to?.url;
		if (!to || to.pathname === DESKTOP_PATH) return;
		navigation.cancel();
		if (to.origin === location.origin) show(to.pathname + to.search + to.hash);
	});

	/** Remembers a tab's frame while it exists. */
	function frame(node: HTMLIFrameElement, id: string) {
		frames[id] = node;
		return {
			destroy: () => {
				delete frames[id];
				delete ready[id];
				delete waiting[id];
			}
		};
	}

	onMount(() => {
		rail.load();
		appearance.load();
		mac = isMac();
		shell = shellWindow();
		// Whether the window fills the screen changes with its size; the maximise key shows it.
		const sized = () => void shell?.isMaximized().then((is) => (maximized = is));
		sized();
		window.addEventListener('resize', sized);
		let raw: string | null = null;
		try {
			raw = localStorage.getItem(TABS_KEY);
		} catch {
			// no storage: a fresh window
		}
		apply(restored(raw));
		void enter();

		// Only this window's own frames are listened to.
		const heard = (event: MessageEvent) => {
			if (event.origin !== location.origin || !win) return;
			const id = Object.keys(frames).find((tab) => frames[tab].contentWindow === event.source);
			const said = id ? fromTab(event.data) : null;
			if (!id || !said) return;
			if (!ready[id]) {
				ready[id] = true;
				if (waiting[id]) tellTab(frames[id], waiting[id]);
				delete waiting[id];
				tellTab(frames[id], { type: 'pins', urls: pins });
			}
			if (said.type === 'here') {
				apply(reported(win, id, said));
				// Back or Forward moved a tab that is not in front: it comes to the front.
				if (said.traversal && win.active !== id) activate(id);
			} else if (said.type === 'open') {
				open(said.url, { after: id, background: said.background });
			} else if (said.type === 'pin') {
				pin(said.url, id);
			} else {
				key(said.key);
			}
		};
		// The appearance is chosen in a tab's Settings; the window follows it.
		const stored = (event: StorageEvent) => {
			if (event.key === THEME_KEY) appearance.sync();
		};
		// The window's keys while the rail or the row has the keys (a page in front passes
		// its own on): the tab keys, Search, and the key that hides the rail.
		const pressed = (event: KeyboardEvent) => {
			const mod = mac ? event.metaKey : event.ctrlKey;
			if (!mod || event.altKey || event.defaultPrevented) return;
			const k = event.key.toLowerCase();
			const which: TabKey | 'find' | null =
				k === 'pageup' && event.shiftKey
					? 'earlier'
					: k === 'pagedown' && event.shiftKey
						? 'later'
						: k === 't' && !event.shiftKey
							? 'new'
							: k === 'w' && !event.shiftKey
								? 'close'
								: k === '\\'
									? 'rail'
									: k === 'k' && !event.shiftKey
										? 'find'
										: (mac ? k === ']' || k === '}' : k === 'tab' && !event.shiftKey)
											? 'next'
											: (mac ? k === '[' || k === '{' : k === 'tab' && event.shiftKey)
												? 'previous'
												: null;
			if (!which) return;
			event.preventDefault();
			if (which === 'find') {
				if (win) say(win.active, { type: 'do', what: 'find' });
				void enter();
			} else key(which);
		};
		// The shell brought the window forward on a page (a person asked their agent to see it).
		const asked = (event: Event) => {
			const url = (event as CustomEvent<unknown>).detail;
			if (!win || !ownPath(url)) return;
			apply(brought(win, url));
			void enter();
		};
		window.addEventListener('tiles:show', asked);
		window.addEventListener('message', heard);
		window.addEventListener('storage', stored);
		window.addEventListener('keydown', pressed);
		return () => {
			window.removeEventListener('tiles:show', asked);
			window.removeEventListener('message', heard);
			window.removeEventListener('storage', stored);
			window.removeEventListener('keydown', pressed);
			window.removeEventListener('resize', sized);
		};
	});

	const showCaps = keyCaps('Mod+\\')[0].join(' ');
	const failed = $derived(page.status >= 400);
</script>

<svelte:head><title>{title ? `${title} · ${m.brand()}` : m.brand()}</title></svelte:head>

<TooltipProvider>
	<div
		class="window"
		data-rail={rail.hidden ? 'hidden' : 'shown'}
		style:--rail-width="{rail.width}px"
	>
		<div class="rail-slot" inert={rail.hidden}><Rail {viewer} /></div>
		<div class="side">
			{#if !win}
				<!-- loading: the kept tabs are read in the browser; the row's place is held meanwhile -->
				<div class="row" aria-hidden="true"></div>
			{:else}
				<!-- data: the row of tabs, which is the window's title bar -->
				<TabStrip
					tabs={win.tabs}
					active={win.active}
					onactivate={activate}
					onclose={close}
					onmove={move}
					onnew={() => key('new')}
					onenter={() => void enter()}
					onpin={pin}
					ongo={(id, url) => {
						activate(id);
						say(id, { type: 'go', url });
					}}
					title={shell && {
						systemKeys: mac && rail.hidden,
						ownKeys: !mac,
						maximized,
						onminimize: () => void shell?.minimize(),
						onmaximize: () => void shell?.toggleMaximize(),
						onclose: () => void shell?.close()
					}}
				>
					{#snippet lead()}
						{#if rail.hidden}
							<!-- the rail is hidden: the key that brings it back, where the row begins -->
							<ToolHint label={m.rail_show()} shortcut={showCaps}>
								{#snippet control(props)}
									<Button
										{...props}
										variant="quiet"
										size="icon-sm"
										class="shrink-0 text-cream-ink-3"
										aria-label={m.rail_show()}
										aria-keyshortcuts="Control+\ Meta+\"
										onclick={() => rail.toggle(false)}><SidebarSimple aria-hidden="true" /></Button
									>
								{/snippet}
							</ToolHint>
						{/if}
					{/snippet}
				</TabStrip>
			{/if}
			<div class="pages">
				{#if failed}
					<!-- error: this page itself failed; what happened stands where the tabs' pages would -->
					<div class="failed">{@render children()}</div>
				{:else if win}
					{#each framed as f (f.id)}
						{@const tab = win.tabs.find((t) => t.id === f.id)}
						{@const shown = f.id === win.active}
						<iframe
							use:frame={f.id}
							id="panel-{f.id}"
							role="tabpanel"
							aria-labelledby="tab-{f.id}"
							title={(tab && tabTitle(tab.title, m.brand())) || m.tabs_untitled()}
							src={f.first}
							data-shown={shown || undefined}
							inert={!shown}
						></iframe>
					{/each}
				{/if}
			</div>
		</div>
		<!-- What the rail did (a tile filed in a project, moved to the trash) is said here. -->
		<div class="fixed bottom-4 left-1/2 z-40 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2">
			<Toaster aria-label={m.toasts_label()} class="inset-x-0" />
		</div>
	</div>
</TooltipProvider>

<style>
	.window {
		display: grid;
		grid-template-columns: var(--rail-width, 216px) minmax(0, 1fr);
		height: 100dvh;
		background: var(--canvas-ground);
		color: var(--cream-ink);
	}
	.window[data-rail='hidden'] {
		grid-template-columns: 0 minmax(0, 1fr);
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
	.window[data-rail='hidden'] .rail-slot {
		visibility: hidden;
	}
	/* Beside the rail: the row of tabs, and under it the pages. */
	/* The one column is as wide as the room beside the rail and no wider: left to size itself,
	   it grew with the row of tabs and pushed the row's end out of the window. */
	.side {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: 44px minmax(0, 1fr);
		min-width: 0;
		min-height: 0;
	}
	/* The row's room before the tabs are known, with the row's own line. */
	.row {
		height: 44px;
		border-bottom: 1px solid var(--cream-edge);
	}
	/* Every open page keeps its place and size under the row; only the one in front is seen
	   and reached. Hidden by visibility, not by `display`, so a page behind keeps its layout
	   and where it was scrolled. */
	.pages {
		position: relative;
		min-height: 0;
	}
	.failed {
		height: 100%;
		overflow: auto;
		padding: 24px;
	}
	iframe {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		visibility: hidden;
	}
	iframe[data-shown] {
		visibility: visible;
	}
</style>
