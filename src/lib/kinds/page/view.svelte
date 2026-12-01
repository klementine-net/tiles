<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { Store } from '@klementine/svelte-draw/core';
	import { useQuery } from 'convex-svelte';
	import AppWindow from 'phosphor-svelte/lib/AppWindow';
	import Code from 'phosphor-svelte/lib/Code';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import SignOut from 'phosphor-svelte/lib/SignOut';
	import { api } from '#convex/_generated/api.js';
	import { INLINE_FONTS } from '#lib/inline-fonts.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { ArtifactError } from '#lib/live/error.js';
	import LiveFrame from '#lib/live/frame.svelte';
	import TileAction from '#lib/live/tile-action.svelte';
	import { hueName } from '#lib/live/presence.svelte.js';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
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
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import { toast, toaster } from '#lib/registry/ui/toast/index.js';
	import {
		answer,
		changeOf,
		initOf,
		readRequest,
		reply,
		requestId,
		themeOf,
		Gate,
		type Push,
		type Reply
	} from './bridge.js';
	import { examplePage } from './example.js';
	import { toPageFile } from './file.js';
	import { FRAME_SANDBOX, frameDocument, isHello } from './frame.js';
	import { kitStyles, readTokens, type KitTokens } from './kit.js';
	import {
		checkHtml,
		itemChars,
		itemId,
		PAGE_LIMITS,
		SOURCE_ID,
		type ItemRecord,
		type PageRecord
	} from './model.js';
	import { pageSync } from './sync-rules.js';

	/**
	 * One page: a small app whose screen an agent (or a person) writes as HTML. The HTML is
	 * untrusted script, so it runs in a frame of its own, apart from the app (frame.ts says what
	 * that holds and what it does not), and it asks this view for its data by message
	 * (bridge.ts). What
	 * the page keeps are records of the tile like any other, so everyone with it open sees a
	 * change at once and it has a history. The frame around it (live-frame.svelte) holds the
	 * bar and the states; this adds the page, „Edit HTML“ and Download.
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
	const items = () =>
		store.snapshot().filter((record): record is ItemRecord => record.type === 'item');

	// Who is looking, as the page is told: their name and their colour here.
	const account = useQuery(api.account.me, {});
	const hue = useQuery(api.presence.hue, () => ({ artifactId: id }));
	const me = () => ({
		name: account.data?.name ?? '',
		hue: `var(--person-${hueName(hue.data ?? 0)}-ink)`
	});

	// ── The frame ──────────────────────────────────────────────────────────────────────────────

	const isDark = () =>
		(document.documentElement.dataset.theme ??
			(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
	// The app's colours as they are now. Not reactive on purpose: a change of appearance is told
	// to the running page (below) instead of loading it anew.
	let tokens: KitTokens | undefined;
	let frame = $state<HTMLIFrameElement | null>(null);
	/** The page tried to leave its frame (a link, a redirect): the frame no longer shows it. */
	let left = $state(false);

	/**
	 * The document the frame is given, built when a frame is put on the screen (a new page, back
	 * from the editor, shown again): from the HTML as it is and the app's appearance as it is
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
	// The browser refuses to load another address in the frame (the app's frame policy,
	// hooks.server.ts) and says so to this page. The frame is then on the browser's error page,
	// so the tile says what happened instead. There is one frame on this screen, so the refusal
	// is its.
	$effect(() => {
		const refused = (event: SecurityPolicyViolationEvent) => {
			if (event.effectiveDirective === 'frame-src') left = true;
		};
		document.addEventListener('securitypolicyviolation', refused);
		return () => document.removeEventListener('securitypolicyviolation', refused);
	});

	const post = (message: Reply | Push) => frame?.contentWindow?.postMessage(message, '*');
	// Every message of the frame passes the first gate before it is looked at; a write passes
	// the second as well.
	const messages = new Gate(60, 120);
	const writes = new Gate();
	const TOO_FAST = 'Too many at once. Try again in a moment.';

	// What the page holds in all, kept as it changes: how many items, and their characters.
	const held = { items: 0, chars: 0 };

	/** The viewer's colour as a plain colour, since the frame has none of the app's tokens. */
	function personColour(): string {
		const probe = document.createElement('span');
		probe.style.display = 'none';
		probe.style.color = me().hue;
		document.body.append(probe);
		const colour = getComputedStyle(probe).color;
		probe.remove();
		return colour;
	}

	// The frame is told who is looking and what the page holds: when it says hello, and again
	// when the name, the colour or the appearance turns out to be another (the script in the
	// frame takes a second one and tells its listeners only what differs).
	let greeted = false;
	const greet = () => post(initOf({ ...me(), hue: personColour() }, items()));
	$effect(() => {
		void account.data?.name;
		void hue.data;
		if (greeted) greet();
	});
	$effect(() => {
		void frame;
		greeted = false;
	});

	// What the page says. Only this frame's window is listened to, and nothing it sends is
	// trusted: each message is counted before it is looked at, and the bridge checks a request
	// before anything is changed.
	$effect(() => {
		function hear(event: MessageEvent) {
			if (!frame || event.source !== frame.contentWindow) return;
			const message: unknown = event.data;
			if (!messages.allow()) {
				const re = requestId(message);
				if (re !== null) post(reply.fail(re, 'too_fast', TOO_FAST));
				return;
			}
			if (isHello(message)) {
				greeted = true;
				greet();
				return;
			}
			try {
				const request = readRequest(message);
				if (!request) return;
				if (!writes.allow()) {
					post(reply.fail(request.id, 'too_fast', TOO_FAST));
					return;
				}
				const now = store.get(itemId(request.collection, request.key));
				const { put, remove } = answer(now?.type === 'item' ? now : undefined, request, held);
				// A change the page asks for is a person's change: it goes the way every change goes.
				if (put) store.put([put], 'user');
				if (remove) store.remove([remove], 'user');
				post(reply.ok(request.id, null));
			} catch (e) {
				const re = requestId(message);
				if (re === null) return;
				if (e instanceof ArtifactError) post(reply.fail(re, e.code, e.message));
				else post(reply.fail(re, 'internal', 'The tile could not answer.'));
			}
		}
		window.addEventListener('message', hear);
		return () => window.removeEventListener('message', hear);
	});

	// What changes in the page's data, from anyone, is told to the page, and counted.
	$effect(() => {
		const all = items();
		held.items = all.length;
		held.chars = all.reduce((sum, item) => sum + itemChars(item), 0);
		return store.listen((diff) => {
			for (const record of Object.values(diff.added)) {
				if (record.type !== 'item') continue;
				held.items += 1;
				held.chars += itemChars(record);
				post(changeOf(record, false));
			}
			for (const [was, record] of Object.values(diff.updated)) {
				if (was.type === 'item') held.chars -= itemChars(was);
				if (record.type !== 'item') continue;
				held.chars += itemChars(record);
				post(changeOf(record, false));
			}
			for (const record of Object.values(diff.removed)) {
				if (record.type !== 'item') continue;
				held.items -= 1;
				held.chars -= itemChars(record);
				post(changeOf(record, true));
			}
		});
	});

	// The app's appearance changes (the setting, or the system's): the running page follows.
	$effect(() => {
		const retheme = () => {
			tokens = readTokens();
			post(themeOf(isDark(), tokens));
			// The viewer's colour is another in the other appearance.
			if (greeted) greet();
		};
		const watcher = new MutationObserver(retheme);
		watcher.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});
		const media = matchMedia('(prefers-color-scheme: dark)');
		media.addEventListener('change', retheme);
		return () => {
			watcher.disconnect();
			media.removeEventListener('change', retheme);
		};
	});

	// ── Writing the HTML ───────────────────────────────────────────────────────────────────────

	let editing = $state(false);
	let draft = $state('');
	/** The HTML as it was when editing began: if it differs now, someone else changed the page. */
	let base = $state('');
	let problem = $state<string | null>(null);
	const moved = $derived(editing && html !== base);

	/** Opens the editor on `start`; `from` is the HTML that text was begun from (the page's now). */
	async function edit(start = html, from = html) {
		draft = start;
		base = from;
		problem = null;
		editing = true;
		// The caret goes where the writing happens: the key that opened the editor is gone by then.
		await tick();
		document.getElementById('page-html')?.focus();
	}

	function save() {
		// Nothing typed: nothing is written, also not over what someone else saved meanwhile.
		if (draft === base) {
			editing = false;
			return;
		}
		try {
			const next = checkHtml(draft);
			if (next !== html) store.put([{ id: SOURCE_ID, type: 'source', html: next }], 'user');
			editing = false;
		} catch {
			problem = m.page_html_too_long({
				count: draft.length.toLocaleString(getLocale()),
				max: PAGE_LIMITS.html.toLocaleString(getLocale())
			});
		}
	}

	// Leaving the editor drops what was typed; the toast brings it back, with the note of what
	// it was begun from, so a page that changed meanwhile still says so. The toast goes with
	// this screen: its Undo has nowhere to open once the tile is left.
	let discarded: number | undefined;
	function cancel() {
		const typed = draft;
		const from = base;
		editing = false;
		if (typed === from) return;
		discarded = toast({
			verb: m.page_discarded(),
			title: title(),
			action: { label: m.action_undo(), onClick: () => void edit(typed, from) }
		});
	}
	$effect(() => () => {
		if (discarded !== undefined) toaster.dismiss(discarded);
	});

	function startExample() {
		const example = examplePage({
			title: m.page_example_title(),
			hint: m.page_example_hint(),
			placeholder: m.page_example_placeholder(),
			add: m.page_example_add(),
			empty: m.page_example_empty(),
			remove: m.page_example_remove()
		});
		store.put([{ id: SOURCE_ID, type: 'source', html: example }], 'user');
	}

	// ── Download ───────────────────────────────────────────────────────────────────────────────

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
</script>

<LiveFrame
	{live}
	errorTitle={m.page_error_title()}
	contentErrorTitle={m.page_content_error_title()}
>
	{#snippet actions()}
		{#if !editing}
			<TileAction
				id="edit-html"
				label={m.page_edit_html()}
				icon={Code}
				onselect={() => void edit()}
				disabled={!live.loaded}
				takesFocus
			/>
		{/if}
		<TileAction
			id="download"
			label={m.action_download()}
			icon={DownloadSimple}
			ways={[
				{ id: 'file', label: m.page_download_file(), run: downloadPage },
				{
					id: 'html',
					label: m.page_download_html(),
					run: downloadHtml,
					disabled: !html.trim()
				}
			]}
			disabled={!live.loaded}
		/>
	{/snippet}
	{#if editing}
		<!-- writing: the page's HTML as text; nothing changes for anyone until it is saved -->
		<form
			class="editor"
			onsubmit={(event) => {
				event.preventDefault();
				save();
			}}
		>
			<label class="sr-only" for="page-html">{m.page_html_label()}</label>
			<Textarea
				id="page-html"
				bind:value={draft}
				class="source"
				resizable={false}
				spellcheck={false}
				autocapitalize="off"
				autocomplete="off"
				placeholder={m.page_html_placeholder()}
				aria-describedby="page-html-hint"
				aria-invalid={problem ? true : undefined}
			/>
			<div class="foot">
				<p id="page-html-hint" class="hint" role={problem || moved ? 'alert' : undefined}>
					{#if problem}{problem}{:else if moved}{m.page_changed_meanwhile()}{:else}{m.page_html_hint()}{/if}
				</p>
				<Button type="button" size="sm" onclick={cancel}>{m.action_cancel()}</Button>
				<Button type="submit" size="sm" variant="primary">{m.action_save()}</Button>
			</div>
		</form>
	{:else if !html.trim()}
		<!-- empty: no screen yet; what a page is, and two ways to the first one that need no agent -->
		<div class="stage">
			<Empty class="py-16">
				<EmptyHeader>
					<EmptyMedia variant="icon" tint="cream"><AppWindow aria-hidden="true" /></EmptyMedia>
					<EmptyTitle>{m.page_empty_title()}</EmptyTitle>
					<EmptyDescription>{m.page_empty_body()}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent class="flex-row flex-wrap justify-center">
					<Button variant="primary" size="sm" onclick={startExample}
						>{m.page_start_example()}</Button
					>
					<Button size="sm" onclick={() => void edit('')}>{m.page_write_html()}</Button>
				</EmptyContent>
			</Empty>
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
	.editor {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 24px 16px;
	}
	.editor :global(.source) {
		flex: 1;
		min-height: 0;
		resize: none;
		font-family: var(--font-mono);
		font-size: var(--text-label);
		line-height: 1.6;
		tab-size: 2;
		white-space: pre;
		overflow: auto;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.hint {
		flex: 1;
		min-width: 0;
		margin: 0;
		color: var(--cream-ink2);
		font-size: var(--text-caption);
	}
	.hint[role='alert'] {
		color: var(--cream-ink);
		font-weight: 600;
	}
	@media (width < 40rem) {
		.editor {
			padding: 12px;
		}
		.foot {
			flex-wrap: wrap;
		}
		.hint {
			flex-basis: 100%;
		}
	}
</style>
