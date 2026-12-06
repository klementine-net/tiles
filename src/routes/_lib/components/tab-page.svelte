<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { hearWindow, inTab, tell, type TabKey } from '#lib/desktop/bridge.js';
	import { heardPins } from '#lib/desktop/tab-pins.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { createShortcuts, isMac } from '#lib/shell/shortcuts.svelte.js';
	import { overlays } from '../overlays.svelte.js';
	import { openSettings } from '../settings.js';

	/**
	 * A page of the app as a tab of the desktop window (src/routes/desktop): it tells the window
	 * where it is and what it is called, asks for a tab of its own when a link is opened with
	 * Ctrl or ⌘ or the middle button, and passes the tab keys on, since the keys are the page's
	 * while it is in front. And it hears the window, whose rail acts on the tab in front: it
	 * goes to the place the rail names, opens Search or Settings when the rail's keys ask, and
	 * learns which pages have a pinned tab (the tile menu's „Pin tab“).
	 * In a browser there is no such window, and this does nothing.
	 */
	let tab = $state(false);
	let mac = $state(false);

	const here = (traversal: boolean) =>
		tell({
			type: 'here',
			url: location.pathname + location.search + location.hash,
			title: document.title,
			traversal
		});

	afterNavigate((navigation) => {
		if (inTab()) here(navigation.type === 'popstate');
	});

	/** The link a click is on, when it leads to a page of this app. */
	function ownLink(event: MouseEvent): string | null {
		const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
		if (!link || link.hasAttribute('download') || link.origin !== location.origin) return null;
		return link.pathname + link.search + link.hash;
	}

	onMount(() => {
		tab = inTab();
		mac = isMac();
		if (!tab) return;

		// The title follows the page a moment after the address does.
		const title = new MutationObserver(() => here(false));
		title.observe(document.head, { childList: true, subtree: true, characterData: true });

		// Ctrl or ⌘ click: a tab behind this one; with Shift, in front. The middle button: behind.
		const click = (event: MouseEvent) => {
			if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return;
			const url = ownLink(event);
			if (!url) return;
			event.preventDefault();
			event.stopPropagation();
			tell({ type: 'open', url, background: !event.shiftKey });
		};
		const middle = (event: MouseEvent) => {
			if (event.button !== 1) return;
			const url = ownLink(event);
			if (!url) return;
			event.preventDefault();
			tell({ type: 'open', url, background: true });
		};
		document.addEventListener('click', click, true);
		document.addEventListener('auxclick', middle, true);
		// The window's rail: a place to go to, or Search or Settings to open over this page.
		const deaf = hearWindow((said) => {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- a path of this app, checked by the bridge
			if (said.type === 'go') void goto(said.url);
			else if (said.type === 'pins') heardPins(said.urls);
			else if (said.what === 'find') overlays.find = true;
			else openSettings();
		});
		return () => {
			deaf();
			title.disconnect();
			document.removeEventListener('click', click, true);
			document.removeEventListener('auxclick', middle, true);
		};
	});

	const key = (which: TabKey) => () => tell({ type: 'key', key: which });

	// In the `?` sheet under their own heading, only where there are tabs.
	createShortcuts(() =>
		tab
			? [
					{ keys: 'Mod+T', label: m.tabs_new(), group: m.tabs_group(), run: key('new') },
					{ keys: 'Mod+W', label: m.tabs_close(), group: m.tabs_group(), run: key('close') },
					{
						keys: mac ? 'Mod+Shift+]' : 'Mod+Tab',
						label: m.tabs_next(),
						group: m.tabs_group(),
						run: key('next')
					},
					{
						keys: mac ? 'Mod+Shift+[' : 'Mod+Shift+Tab',
						label: m.tabs_previous(),
						group: m.tabs_group(),
						run: key('previous')
					},
					{
						keys: 'Mod+Shift+PageUp',
						label: m.tabs_move_earlier(),
						group: m.tabs_group(),
						run: key('earlier')
					},
					{
						keys: 'Mod+Shift+PageDown',
						label: m.tabs_move_later(),
						group: m.tabs_group(),
						run: key('later')
					}
				]
			: []
	);
</script>
