<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import CornersIn from 'phosphor-svelte/lib/CornersIn';
	import House from 'phosphor-svelte/lib/House';
	import PushPinSimple from 'phosphor-svelte/lib/PushPinSimple';
	import Minus from 'phosphor-svelte/lib/Minus';
	import Plus from 'phosphor-svelte/lib/Plus';
	import Square from 'phosphor-svelte/lib/Square';
	import X from 'phosphor-svelte/lib/X';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import { HOME, tabTitle, type Tab } from '#lib/desktop/tabs.js';
	import FullNameHint from '#lib/components/full-name-hint.svelte';
	import TabMenu from './tab-menu.svelte';
	import { aside, dragged, nudge, pressed, type Drag } from '@klementine/hyades/tabs';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { keyCaps } from '#lib/shell/key-caps.js';
	import { motionEase, motionMs } from '#lib/utils.js';

	/**
	 * The desktop window's row of tabs. One of a set, so a tab is flat: its name on the window's
	 * ground, and the one in front stands on a surface, as the rail's current place does. Each
	 * tab names its page; × closes it, „+“ opens a new one on Home.
	 *
	 * Keyboard: the row is one stop. The arrow keys, Home and End bring another tab to the front
	 * and keep the focus in the row; Enter or Space goes into the page; Delete closes the tab.
	 * The × is for the pointer; Delete and the close key do the same from the keyboard.
	 *
	 * A tab is dragged to another place with the pointer (the rules are plain numbers,
	 * @klementine/hyades/tabs): it comes to the front and follows the pointer, the others step
	 * aside, Escape puts it back. The window's keys move the tab in front the same way
	 * (Ctrl or ⌘ with Shift and Page Up or Page Down), so nothing here needs a pointer.
	 *
	 * A right-click on a tab opens its menu (a tile's: the tile menu with „Pin tab“), a double
	 * click on a tile's tab renames the tile, and the pointer resting on a name that is cut off
	 * shows it whole. Pinned tabs stand first, with a pin and no ×.
	 *
	 * In the desktop app the row is also the window's title bar (`title`): its free room moves
	 * the window, and it carries the keys a title bar has, at its end. On a Mac the system's
	 * own three buttons stay, so the row only leaves them room at its start.
	 */
	let {
		tabs,
		active,
		onactivate,
		onclose,
		onmove,
		onnew,
		onenter,
		onpin,
		ongo,
		title,
		lead
	}: {
		tabs: Tab[];
		active: string;
		/** Bring a tab to the front. `keep`: the focus stays in the row (the arrow keys). */
		onactivate: (id: string, keep: boolean) => void;
		onclose: (id: string) => void;
		/** A tab dragged to another place; `index` counts the row without it. */
		onmove: (id: string, index: number) => void;
		onnew: () => void;
		/** Go into the page of the tab in front. */
		onenter: () => void;
		/** Pins a tab or unpins it, from its right-click menu (`from`: that tab). */
		onpin: (url: string, from?: string) => void;
		/** Show a page of the app in this tab (an export asked for from its menu). */
		ongo: (id: string, url: string) => void;
		/** Set where the row is the window's title bar (the desktop app); null in a browser. */
		title: {
			/** The system draws its own buttons over the row's start (a Mac whose rail is hidden). */
			systemKeys: boolean;
			/** The row carries the window's keys itself (everywhere but on a Mac). */
			ownKeys: boolean;
			maximized: boolean;
			onminimize: () => void;
			onmaximize: () => void;
			onclose: () => void;
		} | null;
		/** What stands before the tabs (the key that shows a hidden rail). */
		lead?: Snippet;
	} = $props();

	const name = (tab: Tab) => tabTitle(tab.title, m.brand()) || m.tabs_untitled();
	const closeCaps = keyCaps('Mod+W')
		.map((step) => step.join(' '))
		.join(' ');
	const newCaps = keyCaps('Mod+T')
		.map((step) => step.join(' '))
		.join(' ');

	let row = $state<HTMLElement | null>(null);

	// More tabs than fit: the row scrolls inside itself. The tab in front is always in view
	// (at once: it follows a key as well as a press), a plain wheel moves the row sideways,
	// and an end where tabs go on fades out, so the row never looks complete when it is not.
	let more = $state({ start: false, end: false });
	// The row's order as one word. A tab that only changes its name or its address gives a new
	// list in the same order, and that is no reason to move the row.
	const order = $derived(tabs.map((t) => t.id).join(' '));
	// The same for the tab in front: read as it is handed in, it counts as new with every
	// new list, also when it is the same tab.
	const shown = $derived(active);
	function measure() {
		if (!row) return;
		// A few pixels are no tab: an end fades only where something real goes on behind it.
		const start = row.scrollLeft > 4;
		const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 4;
		if (start !== more.start || end !== more.end) more = { start, end };
	}
	$effect(() => {
		const ids = order.split(' ');
		row?.querySelector(`#tab-${shown}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		// The first and the last tab take the row to its very end, not to a pixel before it.
		if (row && ids[0] === shown) row.scrollLeft = 0;
		else if (row && ids.at(-1) === shown) row.scrollLeft = row.scrollWidth;
		// Not a reason to run again: what `measure` finds changes as the person scrolls, and
		// that must not pull the row back to the tab in front.
		untrack(measure);
	});
	$effect(() => {
		if (!row) return;
		const watch = new ResizeObserver(measure);
		watch.observe(row);
		return () => watch.disconnect();
	});
	// ── Dragging a tab to another place ────────────────────────────────────────────────────
	// The pointer is held by the tab, so the drag goes on while it is over a page under the
	// row. Pointer events, not the browser's drag and drop: on Windows that one does not
	// reach a page in a Tauri window while the shell's handler for dropped files is on,
	// which is Tauri's default (its note on `dragDropEnabled`).
	let drag = $state.raw<Drag | null>(null);
	const stood = $derived(drag ? aside(drag) : {});
	let held: { pointer: number; x: number; tab: HTMLElement } | null = null;
	let carrying = 0;
	/** The click that ends a drag (or follows Escape) is no press on the tab. */
	let skipClick = false;
	/** A place on the screen as a place along the row's own content. */
	const along = (x: number) => (row ? x - row.getBoundingClientRect().left + row.scrollLeft : x);

	function down(event: PointerEvent, tab: Tab) {
		skipClick = false;
		if (event.button !== 0 || !row || tabs.length < 2) return;
		// A tab still gliding into its place is there now: what is measured is where tabs stand.
		for (const el of row.querySelectorAll('.tab')) {
			for (const glide of el.getAnimations()) glide.finish();
		}
		const edge = row.getBoundingClientRect().left - row.scrollLeft;
		const boxes = [...row.querySelectorAll<HTMLElement>('.tab')].map((el, i) => {
			const box = el.getBoundingClientRect();
			return { id: tabs[i].id, start: box.left - edge, size: box.width };
		});
		const el = event.currentTarget as HTMLElement;
		el.setPointerCapture(event.pointerId);
		held = { pointer: event.pointerId, x: event.clientX, tab: el };
		drag = pressed(tab.id, along(event.clientX), boxes);
	}
	function follow() {
		if (!drag || !held) return;
		const was = drag.moving;
		drag = dragged(drag, along(held.x));
		if (drag.moving && !was) {
			// A drag now, no longer a press: the tab comes to the front, as a pressed tab does.
			onactivate(drag.id, true);
			carry();
		}
	}
	/** Near an end of a row that scrolls, the row is carried along under the held tab. */
	function carry() {
		cancelAnimationFrame(carrying);
		carrying = requestAnimationFrame(() => {
			if (!drag?.moving || !held || !row) return;
			const box = row.getBoundingClientRect();
			const by = row.scrollWidth > row.clientWidth ? nudge(held.x, box.left, box.right) : 0;
			if (by) {
				row.scrollLeft += by;
				follow();
			}
			carry();
		});
	}
	function settle() {
		cancelAnimationFrame(carrying);
		if (held?.tab.hasPointerCapture(held.pointer)) held.tab.releasePointerCapture(held.pointer);
		held = null;
		drag = null;
	}
	function up(event: PointerEvent) {
		if (!drag || !held || event.pointerId !== held.pointer) return;
		const done = drag;
		const el = held.tab.closest<HTMLElement>('.tab');
		const from = el?.getBoundingClientRect().left ?? 0;
		settle();
		// A press that never moved: the click that follows brings the tab to the front.
		if (!done.moving) return;
		skipClick = true;
		onmove(done.id, done.index);
		onenter();
		if (el) void tick().then(() => land(el, from));
	}
	/** A tab let go glides the rest of the way from the pointer to its place, above the others. */
	function land(el: HTMLElement, from: number) {
		const by = from - el.getBoundingClientRect().left;
		if (!by || prefersReducedMotion.current) return;
		el.animate(
			[
				{ transform: `translateX(${by}px)`, zIndex: 1 },
				{ transform: 'none', zIndex: 1 }
			],
			{ duration: motionMs(el, '--dur-quick', 140), easing: motionEase(el, '--ease-settle') }
		);
	}
	// Escape puts a dragged tab back where it was.
	const dragging = $derived(drag?.moving ?? false);
	$effect(() => {
		if (!dragging) return;
		const back = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			skipClick = true;
			settle();
		};
		window.addEventListener('keydown', back, true);
		return () => window.removeEventListener('keydown', back, true);
	});

	// A tab that changed its place is said, for whoever does not see the row: the tab in
	// front, since a move always brings its tab there.
	let said = $state('');
	let known = '';
	$effect(() => {
		const now = order;
		const was = known;
		known = now;
		if (!was || was === now) return;
		if (was.split(' ').sort().join(' ') !== now.split(' ').sort().join(' ')) return;
		untrack(() => {
			const at = tabs.findIndex((t) => t.id === active);
			if (at === -1) return;
			said = m.tabs_moved({ title: name(tabs[at]), position: at + 1, count: tabs.length });
		});
	});

	function wheel(event: WheelEvent) {
		if (!row || row.scrollWidth <= row.clientWidth) return;
		// A wheel that turns up and down moves the row; a pad that already slides sideways is left alone.
		if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) row.scrollLeft += event.deltaY;
	}

	function keys(event: KeyboardEvent, tab: Tab) {
		const at = tabs.findIndex((t) => t.id === tab.id);
		const to =
			event.key === 'ArrowRight'
				? tabs[(at + 1) % tabs.length]
				: event.key === 'ArrowLeft'
					? tabs[(at - 1 + tabs.length) % tabs.length]
					: event.key === 'Home'
						? tabs[0]
						: event.key === 'End'
							? tabs[tabs.length - 1]
							: null;
		if (to) {
			event.preventDefault();
			onactivate(to.id, true);
			queueMicrotask(() => row?.querySelector<HTMLElement>(`#tab-${to.id}`)?.focus());
		} else if (event.key === 'Delete') {
			event.preventDefault();
			onclose(tab.id);
			queueMicrotask(() => row?.querySelector<HTMLElement>('[role="tab"][tabindex="0"]')?.focus());
		} else if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onenter();
		}
	}
</script>

<div class="strip" data-tauri-drag-region data-system-keys={title?.systemKeys || undefined}>
	{@render lead?.()}
	<div
		class="tabs"
		role="tablist"
		aria-label={m.tabs_label()}
		bind:this={row}
		data-more-start={more.start || undefined}
		data-more-end={more.end || undefined}
		data-reordering={drag?.moving || undefined}
		onscroll={measure}
		onwheel={wheel}
	>
		{#each tabs as tab (tab.id)}
			{@const front = tab.id === active}
			{@const lift = drag?.moving ? (tab.id === drag.id ? drag.offset : (stood[tab.id] ?? 0)) : 0}
			<TabMenu
				{tab}
				name={name(tab)}
				pinned={!!tab.pinned}
				onpin={() => onpin(tab.url, tab.id)}
				onopen={(url) => ongo(tab.id, url)}
			>
				{#snippet children(menu, rename)}
					<div
						{...menu}
						class="tab group"
						role="presentation"
						data-front={front || undefined}
						data-pinned={tab.pinned || undefined}
						data-dragged={(drag?.moving && tab.id === drag.id) || undefined}
						style:transform={lift ? `translateX(${lift}px)` : undefined}
					>
						<FullNameHint name={name(tab)}>
							{#snippet children(hint)}
								<button
									{...hint}
									type="button"
									role="tab"
									id="tab-{tab.id}"
									class="name text-tab"
									aria-selected={front}
									aria-controls="panel-{tab.id}"
									aria-keyshortcuts="Delete"
									tabindex={front ? 0 : -1}
									onclick={(event) => {
										(hint.onclick as ((e: MouseEvent) => void) | undefined)?.(event);
										if (skipClick) skipClick = false;
										else onactivate(tab.id, false);
									}}
									ondblclick={rename}
									onpointerdown={(event) => {
										(hint.onpointerdown as ((e: PointerEvent) => void) | undefined)?.(event);
										down(event, tab);
									}}
									onpointermove={(event) => {
										(hint.onpointermove as ((e: PointerEvent) => void) | undefined)?.(event);
										if (!held || event.pointerId !== held.pointer) return;
										held.x = event.clientX;
										follow();
									}}
									onpointerup={(event) => {
										(hint.onpointerup as ((e: PointerEvent) => void) | undefined)?.(event);
										up(event);
									}}
									onpointercancel={settle}
									onlostpointercapture={settle}
									onauxclick={(event) => event.button === 1 && !tab.pinned && onclose(tab.id)}
									onkeydown={(event) => keys(event, tab)}
								>
									{#if tab.pinned}<PushPinSimple
											class="size-3.5 shrink-0 text-cream-ink-3"
											role="img"
											aria-label={m.tabs_pinned()}
										/>{/if}
									{#if tab.url === HOME}<House class="size-4 shrink-0" aria-hidden="true" />{/if}
									<span class="label" data-name>{name(tab)}</span>
								</button>
							{/snippet}
						</FullNameHint>
						{#if !tab.pinned}
							<!-- For the pointer: Delete on the tab and the close key do the same from the keyboard. A pinned tab has none: it stays. -->
							<Button
								variant="quiet"
								size="icon-sm"
								class="absolute end-1 size-6 text-cream-ink-3 opacity-0 group-hover:opacity-100 group-data-[front]:opacity-100 [&_svg]:size-3.5"
								tabindex={-1}
								aria-hidden="true"
								title="{m.tabs_close()} ({closeCaps})"
								onclick={() => onclose(tab.id)}
							>
								<X aria-hidden="true" />
							</Button>
						{/if}
					</div>
				{/snippet}
			</TabMenu>
		{/each}
	</div>
	<!-- a tab's new place, said for whoever does not see the row -->
	<p class="sr-only" aria-live="polite">{said}</p>
	<ToolHint label={m.tabs_new()} shortcut={newCaps}>
		{#snippet control(props)}
			<Button
				{...props}
				variant="quiet"
				size="icon-sm"
				class="shrink-0 text-cream-ink-2"
				aria-label={m.tabs_new()}
				onclick={onnew}
			>
				<Plus aria-hidden="true" />
			</Button>
		{/snippet}
	</ToolHint>
	<!-- The row's free room: in the desktop app, the place to take the window by. -->
	<div class="room" data-tauri-drag-region></div>
	{#if title?.ownKeys}
		<div class="keys" role="group" aria-label={m.window_keys()}>
			<Button
				variant="quiet"
				size="icon-sm"
				class="text-cream-ink-2"
				aria-label={m.window_minimize()}
				onclick={title.onminimize}
			>
				<Minus aria-hidden="true" />
			</Button>
			<Button
				variant="quiet"
				size="icon-sm"
				class="text-cream-ink-2"
				aria-label={title.maximized ? m.window_restore() : m.window_maximize()}
				onclick={title.onmaximize}
			>
				{#if title.maximized}<CornersIn aria-hidden="true" />{:else}<Square
						aria-hidden="true"
					/>{/if}
			</Button>
			<Button
				variant="quiet"
				size="icon-sm"
				class="text-cream-ink-2"
				aria-label={m.window_close()}
				onclick={title.onclose}
			>
				<X aria-hidden="true" />
			</Button>
		</div>
	{/if}
</div>

<style>
	/* 44px of window chrome on the app's ground; the pages' own rail and bar start under it,
	   past a fine line that sets the row off from the page (the line is inside the 44px). */
	.strip {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		height: 44px;
		padding: 0 8px;
		border-bottom: 1px solid var(--cream-edge);
		background: var(--canvas-ground);
		color: var(--cream-ink2);
	}
	/* A Mac's own three buttons lie over the row's start. */
	.strip[data-system-keys] {
		padding-inline-start: 78px;
	}
	.room {
		flex: 1;
		align-self: stretch;
		min-width: 24px;
	}
	.keys {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	/* Every tab is as wide as the next, whatever its title: 220px while there is room, then they
	   share what there is and shrink to a floor; past that the row scrolls sideways. */
	.tabs {
		display: flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tabs::-webkit-scrollbar {
		display: none;
	}
	/* Where tabs go on past an end of the row, that end fades out. */
	.tabs[data-more-start] {
		mask-image: linear-gradient(to right, transparent, black 28px);
	}
	.tabs[data-more-end] {
		mask-image: linear-gradient(to left, transparent, black 28px);
	}
	.tabs[data-more-start][data-more-end] {
		mask-image: linear-gradient(
			to right,
			transparent,
			black 28px,
			black calc(100% - 28px),
			transparent
		);
	}
	.tab {
		position: relative;
		display: flex;
		align-items: center;
		flex: 0 1 220px;
		/* The row is as wide as its tabs, and WebKit (the desktop window) takes that from each
		   tab's `width`, not from its `flex-basis`: without it the row was as wide as the uncut
		   titles, and a long one left a gap between the last tab and the „+“. */
		width: 220px;
		/* its floor; `flex-shrink` alone would let a scrolling row squeeze it to nothing */
		min-width: 104px;
		height: 34px;
		border-radius: 10px;
		/* The ×'s hit area is larger than the ×: it ends at the tab's edge. Past it, it made the
		   row 2px longer than its tabs, and the row moved by that with the last tab in front. */
		overflow: clip;
	}
	.tab:hover {
		color: var(--cream-ink);
	}
	/* While a tab is dragged the others step aside with a short move; the dragged one is at
	   the pointer at once, above them. Let go, it glides into its place (`land`); put back with
	   Escape, every tab is in its place at once. */
	.tabs[data-reordering] .tab {
		transition: transform var(--dur-quick) cubic-bezier(0.2, 0, 0, 1);
	}
	.tabs[data-reordering] .tab[data-dragged] {
		z-index: 1;
		transition: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.tabs[data-reordering] .tab {
			transition: none;
		}
	}
	.tab[data-front] {
		background: var(--surface);
		color: var(--cream-ink);
	}
	.name {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0 32px 0 10px;
		border-radius: inherit;
		color: inherit;
		text-align: start;
		cursor: default;
	}
	.name:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* A pinned tab has no ×: its name has the room up to its end. */
	.tab[data-pinned] .name {
		padding-inline-end: 10px;
	}
	/* The × (a Button, placed by its classes) sits on the tab's end: always there on the tab in
	   front, on the others when pointed at. */
</style>
