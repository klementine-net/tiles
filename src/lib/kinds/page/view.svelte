<script lang="ts">
	import { untrack } from 'svelte';
	import { Store } from '@klementine/svelte-draw/core';
	import { useQuery } from 'convex-svelte';
	import AppWindow from 'phosphor-svelte/lib/AppWindow';
	import SignOut from 'phosphor-svelte/lib/SignOut';
	import { api } from '#convex/_generated/api.js';
	import AskAgent from '#lib/components/ask-agent.svelte';
	import { INLINE_FONTS } from '#lib/inline-fonts.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import LiveFrame from '#lib/live/frame.svelte';
	import { hueName } from '#lib/live/presence.svelte.js';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { offerExport } from '#lib/tile-export.svelte.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { themeOf, type Push, type Reply } from './bridge.js';
	import { toPageFile } from './file.js';
	import { FRAME_SANDBOX, frameDocument } from './frame.js';
	import { PageHost } from './host.js';
	import { kitStyles, readTokens, type KitTokens } from './kit.js';
	import { isDark, onLeave, onLook } from './look.js';
	import { SOURCE_ID, type PageRecord } from './model.js';
	import { pageSync } from './sync-rules.js';

	/**
	 * One page: a small app whose screen an agent writes as HTML. The HTML is untrusted script,
	 * so it runs in a frame of its own, apart from the app (frame.ts says what that holds and
	 * what it does not), and it asks this view for its data by message (bridge.ts). What the
	 * page keeps are records of the tile like any other, so everyone with it open sees a change
	 * at once and it has a history. The frame around it (live-frame.svelte) holds the bar at the
	 * foot and the states; this adds the page, the line for the agent while it has no screen,
	 * and its ways to export (for the tile menu). Its HTML is the agent's to change, never
	 * typed here.
	 */
	let { id }: { id: string } = $props();

	const store = new Store<PageRecord>();
	let changes = $state(0);
	$effect(() => store.listen(() => changes++));
	const live = useLive(() => id, { store, ...pageSync });

	const html = $derived.by(() => {
		void changes;
		const source = store.get(SOURCE_ID);
		return source?.type === 'source' ? source.html : '';
	});

	// Who is looking, as the page is told: their name and their colour here.
	const account = useQuery(api.account.me, {});
	const hue = useQuery(api.presence.hue, () => ({ artifactId: id }));

	// ── The frame ──────────────────────────────────────────────────────────────────────────────

	// The app's colours as they are now. Not reactive on purpose: a change of appearance is told
	// to the running page (below) instead of loading it anew.
	let tokens: KitTokens | undefined;
	let frame = $state<HTMLIFrameElement | null>(null);
	/** The page tried to leave its frame (a link, a redirect): the frame no longer shows it. */
	let left = $state(false);

	/**
	 * The document the frame is given, built when a frame is put on the screen (a new page, new
	 * HTML, shown again): from the HTML as it is and the app's appearance as it is
	 * then, so a frame that comes back after a change of appearance comes back in the new one.
	 */
	function frameDoc(source: string): string {
		tokens = readTokens();
		return frameDocument(source, {
			styles: kitStyles(tokens, INLINE_FONTS),
			lang: getLocale(),
			dark: isDark()
		});
	}
	// New HTML starts in its frame again.
	$effect(() => {
		void html;
		left = false;
	});
	// The browser refuses to load another address in the frame (hooks.server.ts): the tile then
	// says what happened instead.
	$effect(() => onLeave(() => (left = true)));

	/** The viewer's colour as a plain colour, since the frame has none of the app's tokens. */
	function personColour(): string {
		const probe = document.createElement('span');
		probe.style.display = 'none';
		probe.style.color = `var(--person-${hueName(hue.data ?? 0)}-ink)`;
		document.body.append(probe);
		const colour = getComputedStyle(probe).color;
		probe.remove();
		return colour;
	}

	const post = (message: Reply | Push) => frame?.contentWindow?.postMessage(message, '*');
	const host = new PageHost({
		store,
		post,
		me: () => ({ name: account.data?.name ?? '', hue: personColour() })
	});

	// The frame is told who is looking and what the page holds: when it says hello, and again
	// when the name, the colour or the appearance turns out to be another (the script in the
	// frame takes a second one and tells its listeners only what differs).
	$effect(() => {
		void account.data?.name;
		void hue.data;
		host.greet();
	});
	$effect(() => {
		void frame;
		host.newFrame();
	});
	// What the page says. Only this frame's window is listened to.
	$effect(() => {
		const hear = (event: MessageEvent) => {
			if (frame && event.source === frame.contentWindow) host.hear(event.data);
		};
		window.addEventListener('message', hear);
		return () => window.removeEventListener('message', hear);
	});
	// What changes in the page's data, from anyone, is told to the page.
	$effect(() => host.follow());
	// The app's appearance changes (the setting, or the system's): the running page follows. The
	// viewer's colour is another in the other appearance.
	$effect(() =>
		onLook(() => {
			tokens = readTokens();
			post(themeOf(isDark(), tokens));
			host.greet();
		})
	);

	// ── Export ─────────────────────────────────────────────────────────────────────────────────

	const title = () => live.head?.title ?? m.kind_page();

	/** The page whole: its HTML and what it keeps. */
	function downloadPage() {
		const file = toPageFile(
			title(),
			untrack(() => store.snapshot())
		);
		downloadFile(
			`${fileName(title(), 'page')}.page.json`,
			JSON.stringify(file, null, '\t'),
			'application/json'
		);
	}

	/** Its HTML alone, for an editor. */
	function downloadHtml() {
		downloadFile(`${fileName(title(), 'page')}.html`, html, 'text/html');
	}

	// Its ways to export, for the tile menu (Export) and ⌘K.
	offerExport(() => ({
		ready: live.loaded,
		ways: [
			{ id: 'file', label: m.page_download_file(), run: downloadPage },
			{ id: 'html', label: m.page_download_html(), run: downloadHtml, disabled: !html.trim() }
		]
	}));
</script>

<LiveFrame
	{live}
	errorTitle={m.page_error_title()}
	contentErrorTitle={m.page_content_error_title()}
>
	{#if !html.trim()}
		<!-- empty: no screen yet; an agent writes it, and the line that tells it which tile -->
		<div class="stage">
			<AskAgent
				icon={AppWindow}
				title={m.page_empty_title()}
				description={m.page_empty_body()}
				words={m.page_empty_words({ title: title(), id })}
			/>
		</div>
	{:else if left}
		<!-- left: the page tried to go to another address; said here, with the way back -->
		<div class="stage">
			<Empty role="alert" class="py-16">
				<EmptyHeader>
					<EmptyMedia variant="icon" tint="cream"><SignOut aria-hidden="true" /></EmptyMedia>
					<EmptyTitle>{m.page_left_title()}</EmptyTitle>
					<EmptyDescription>{m.page_left_body()}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button size="sm" onclick={() => (left = false)}>{m.page_show_again()}</Button>
				</EmptyContent>
			</Empty>
		</div>
	{:else}
		<!-- data: the page, in its frame -->
		{#key html}
			<iframe
				bind:this={frame}
				class="frame"
				title={title()}
				sandbox={FRAME_SANDBOX}
				referrerpolicy="no-referrer"
				srcdoc={frameDoc(html)}
			></iframe>
		{/key}
	{/if}
</LiveFrame>

<style>
	.frame {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		/* The frame paints its own ground; until it has, the app's shows through. */
		background: transparent;
	}
	.stage {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		overflow-y: auto;
		padding: 24px;
	}
</style>
