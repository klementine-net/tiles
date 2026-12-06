<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Store } from '@klementine/svelte-draw/core';
	import FileHtml from 'phosphor-svelte/lib/FileHtml';
	import SignOut from 'phosphor-svelte/lib/SignOut';
	import Warning from 'phosphor-svelte/lib/Warning';
	import { INLINE_FONTS } from '#lib/inline-fonts.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import type { SharedViewProps } from '../shared-views.js';
	import { BRIDGE, themeOf } from './bridge.js';
	import { frameDocument, FRAME_SANDBOX } from './frame.js';
	import { PageHost } from './host.js';
	import { kitStyles, readTokens } from './kit.js';
	import { isDark, onLeave, onLook } from './look.js';
	import { SOURCE_ID, type PageRecord } from './model.js';
	import { FRAME_READY, STRANGER_FRAME } from './stranger-frame.js';
	import { pageSync } from './sync-rules.js';

	/**
	 * A page's copy: the page running in a frame that reaches nothing (stranger-frame.ts), with what
	 * it held when the copy was made. What a visitor changes is kept in this window and nowhere
	 * else.
	 *
	 * Before any of it runs, a dialog warns: somebody made this page, nobody checked it, enter
	 * nothing private. It names no sender, because a copy carries none and anyone can send one: a
	 * name in a warning would be whatever the sender typed. Only „I understand“ starts the page;
	 * until then there is no frame at all. Escape or a press beside the dialog is not a yes: the
	 * same words then stand where the page would, with the same key. It is asked again every time
	 * the link is opened: nothing is kept about a visitor.
	 */
	let { title, records, offer }: SharedViewProps = $props();

	/** The visitor read what this is and said so. Only then is the page started. */
	let understood = $state(false);
	/** The notice as a dialog. Closed without a yes, it stands in the page's place instead. */
	let asking = $state(true);
	let restKey = $state<HTMLButtonElement | null>(null);
	function understand() {
		understood = true;
		asking = false;
	}

	const store = new Store<PageRecord>(
		untrack(() => records).flatMap(({ id, json }) => pageSync.read(json, id) ?? [])
	);
	const source = store.get(SOURCE_ID);
	const html = source?.type === 'source' ? source.html : '';

	let frame = $state<HTMLIFrameElement | null>(null);
	/** The page tried to leave its frame: the frame no longer shows it. */
	let left = $state(false);

	const host = new PageHost({
		store,
		post: (message) => frame?.contentWindow?.postMessage(message, '*'),
		me: () => ({ name: m.shared_guest(), hue: readTokens()['ink-2'] })
	});

	/**
	 * The frame loaded something: the page itself, or where it went. A browser that stops it on the
	 * way does not always say so to this page (`onLeave`), so the frame is asked whether the page is
	 * still in it; what does not answer is something else.
	 */
	let asked: ReturnType<typeof setTimeout> | undefined;
	function loaded() {
		clearTimeout(asked);
		asked = setTimeout(() => (left = true), 1500);
		frame?.contentWindow?.postMessage({ bridge: BRIDGE, event: 'there' }, '*');
	}

	onMount(() => {
		offer?.(
			html.trim()
				? [
						{
							id: 'html',
							label: m.page_download_html(),
							icon: FileHtml,
							run: () => downloadFile(`${fileName(title, 'page')}.html`, html, 'text/html')
						}
					]
				: []
		);
		const hear = (event: MessageEvent) => {
			// Only this page's own frame, which has an origin that is nobody's.
			if (!frame || event.source !== frame.contentWindow || event.origin !== 'null') return;
			// Whatever the page says, it is there.
			clearTimeout(asked);
			if (event.data !== FRAME_READY) return host.hear(event.data);
			// The frame is there (also after the page in it loaded itself anew): the page starts in it.
			host.newFrame();
			frame.contentWindow?.postMessage(
				{
					tiles: 'document',
					html: frameDocument(html, {
						styles: kitStyles(readTokens(), INLINE_FONTS),
						lang: getLocale(),
						dark: isDark()
					})
				},
				'*'
			);
		};
		window.addEventListener('message', hear);
		const stops = [
			() => window.removeEventListener('message', hear),
			() => clearTimeout(asked),
			host.follow(),
			onLeave(() => (left = true)),
			onLook(() => {
				frame?.contentWindow?.postMessage(themeOf(isDark(), readTokens()), '*');
				host.greet();
			})
		];
		return () => stops.forEach((stop) => stop());
	});
</script>

<div class="shared-page">
	<div class="stage">
		{#if !understood}
			<!-- not started: nothing of the page runs before the visitor says they understand -->
			{#if !asking}
				<!-- the dialog was closed without a yes: the same words in the page's place -->
				<Empty role="note" class="py-16">
					<EmptyHeader>
						<EmptyMedia variant="icon" tint="butter"><Warning aria-hidden="true" /></EmptyMedia>
						<EmptyTitle>{m.shared_page_notice_title()}</EmptyTitle>
						<EmptyDescription>{m.shared_page_notice_body()}</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button bind:ref={restKey} size="sm" variant="primary" onclick={understand}>
							{m.shared_page_understand()}
						</Button>
					</EmptyContent>
				</Empty>
			{/if}
		{:else if left}
			<!-- left: the page tried to go to another address; said here, with the way back -->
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
		{:else}
			<iframe
				bind:this={frame}
				src={STRANGER_FRAME}
				{title}
				sandbox={FRAME_SANDBOX}
				referrerpolicy="no-referrer"
				onload={loaded}
			></iframe>
		{/if}
	</div>
</div>

<!-- The warning, said before the page: outside the frame, so nothing in the page can write it. -->
<Dialog bind:open={asking}>
	<DialogContent
		onCloseAutoFocus={(event) => {
			// No key opened it: the focus goes on to the page, or to the key that starts it.
			event.preventDefault();
			(understood ? frame : restKey)?.focus();
		}}
	>
		<DialogHeader>
			<!-- a warning, in the colour the app cautions in -->
			<EmptyMedia variant="icon" tint="butter"><Warning aria-hidden="true" /></EmptyMedia>
			<DialogTitle>{m.shared_page_notice_title()}</DialogTitle>
			<DialogDescription>{m.shared_page_notice_body()}</DialogDescription>
		</DialogHeader>
		<DialogFooter>
			<Button variant="primary" onclick={understand}>{m.shared_page_understand()}</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>

<style>
	.shared-page {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
	}
	.stage {
		position: relative;
		display: grid;
		flex: 1;
		place-items: center;
		min-height: 0;
		overflow-y: auto;
	}
	iframe {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		background: transparent;
	}
	@media print {
		.shared-page {
			position: static;
		}
	}
</style>
