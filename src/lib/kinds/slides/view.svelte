<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import { Store } from '@klementine/svelte-draw/core';
	import { useQuery } from 'convex-svelte';
	import CaretLeft from 'phosphor-svelte/lib/CaretLeft';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import Play from 'phosphor-svelte/lib/Play';
	import Plus from 'phosphor-svelte/lib/Plus';
	import PresentationChart from 'phosphor-svelte/lib/PresentationChart';
	import X from 'phosphor-svelte/lib/X';
	import { api } from '#convex/_generated/api.js';
	import CommentPin from '#lib/comments/comment-pin.svelte';
	import type { Note } from '#lib/comments/note.js';
	import { pointDetail, pointOf } from '#lib/comments/place.js';
	import { usePlacing } from '#lib/comments/placing.svelte.js';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import LiveFrame from '#lib/live/frame.svelte';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { offerExport } from '#lib/tile-export.svelte.js';
	import { bringPictures, picturesOf as pictureFiles } from '#lib/pictures/files.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import { usePictures } from '#lib/pictures/use-pictures.js';
	import { usePlace } from '#lib/place.svelte.js';
	import { offerActions } from '#lib/screen-actions.svelte.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { watchClose } from '#lib/registry/ui/close-watcher/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { Field, FieldDescription, FieldLabel } from '#lib/registry/ui/field/index.js';
	import { inertOutside } from '#lib/registry/ui/inert-outside/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { makeRoom, moveBy } from '../keys.js';
	import { useReorder } from '../reorder.svelte.js';
	import { DECK_ENDING, toDeckFile } from './deck.js';
	import DeckPrint from './deck-print.svelte';
	import FigureDialog from './figure-dialog.svelte';
	import { parseSlide, slideTitle } from './markdown.js';
	import { inOrder, slideId, SLIDES_LIMITS, type SlideData, type SlideRecord } from './model.js';
	import { docOf, held, picturesOf, textOf } from './prose.js';
	import Slide from './slide.svelte';
	import SlideEditor from './slide-editor.svelte';
	import { slidesSync } from './sync-rules.js';
	import ToolBar from './tool-bar.svelte';

	/**
	 * One deck: slides the team and its agents write in place. A slide is written (a heading,
	 * points, a statement) and laid out from what is written; it can carry a chart or a table
	 * that reads rows of its own or a sheet's range, live. Above the deck its row of tools, flat;
	 * on the left the slides in their order; in the middle the one being worked on, which is its
	 * own editor (a press on it puts the caret there), and under it its speaker notes. What a
	 * person changes is saved as they go; what anyone else changes shows up without a reload.
	 * „Present“ shows the deck over the whole screen. The frame around it (live-frame.svelte)
	 * holds the bar and the states.
	 */
	let { id }: { id: string } = $props();

	const store = new Store<SlideRecord>();
	let changes = $state(0);
	$effect(() => store.listen(() => changes++));
	const slides = $derived.by(() => {
		void changes;
		return inOrder(store.snapshot());
	});
	const live = useLive(() => id, { store, ...slidesSync });

	// The slide being worked on: this person's own place in the deck. When it goes (someone
	// removed it), the one that took its place is the one.
	let picked = $state<string | null>(null);
	let lastIndex = 0;
	const index = $derived.by(() => {
		const at = slides.findIndex((slide) => slide.id === picked);
		return at >= 0 ? at : Math.min(lastIndex, slides.length - 1);
	});
	const slide = $derived(index >= 0 ? slides[index] : undefined);
	$effect(() => {
		if (index >= 0) lastIndex = index;
	});
	// It is always held by its id, never by its place alone: a slide someone else puts in front
	// of it must not move what this person types into another slide.
	$effect(() => {
		if (slide && picked !== slide.id) picked = slide.id;
	});
	const full = $derived(slides.length >= SLIDES_LIMITS.slides);
	const title = () => live.head?.title ?? m.kind_slides();
	const nameOf = (one: SlideRecord, n: number) => {
		const words = slideTitle(one.text);
		return words ? m.slides_slide_n_title({ n, title: words }) : m.slides_slide_n({ n });
	};

	// ── Comments ───────────────────────────────────────────────────────────────────────────────
	// A comment is on a slide (the one being worked on is what a new one would be on), on a place
	// of a slide (kept as the slide and the point, as parts of its width and height:
	// comments/place.ts), or on the whole deck. A slide's open threads show as a pin on it: in
	// the strip all of them as one, on the stage those on the slide in its corner and each of
	// the others at its place. The show has no pins.
	const room = useRoom();
	const notes = useQuery(api.notes.list, () => ({ artifactId: id }));
	const pins = $derived.by(() => {
		const bySlide: Record<string, Note[]> = {};
		for (const note of notes.data ?? []) {
			if (note.parentId || !note.on) continue;
			(bySlide[note.on.record] ??= []).push(note);
		}
		return bySlide;
	});
	$effect(() =>
		room.point({
			picked: () => (slide ? { record: slide.id, about: nameOf(slide, index + 1) } : null),
			show: (on) => {
				if (store.get(on.record)) picked = on.record;
			},
			has: (on) => {
				void changes;
				return !live.loaded || store.get(on.record) !== undefined;
			},
			name: (on) => {
				const at = slides.findIndex((one) => one.id === on.record);
				if (at < 0) return undefined;
				const name = nameOf(slides[at], at + 1);
				return pointOf(on.detail) ? m.comment_place_on({ thing: name }) : name;
			}
		})
	);
	// The tools' comment key asks for a comment on the slide and lets the next press on the
	// stage say where on it the comment goes instead.
	const placing = usePlacing(() => notes.data?.length ?? -1);
	/** A press on the stage while a place is chosen. */
	function placeComment(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (event.button !== 0 || !slide) return;
		event.preventDefault();
		const box = event.currentTarget.getBoundingClientRect();
		const part = (value: number) => Math.min(1, Math.max(0, value));
		placing.put({
			record: slide.id,
			about: m.comment_place_on({ thing: nameOf(slide, index + 1) }),
			detail: pointDetail(
				{
					x: part((event.clientX - box.left) / box.width),
					y: part((event.clientY - box.top) / box.height)
				},
				4
			)
		});
	}
	/** The stage's size on the screen: pins that would lie on each other are one. */
	let stage = $state({ width: 0, height: 0 });
	/** A pin at this place would lie on the one in the slide's corner (the styles of `.at`). */
	function inCorner(at: { x: number; y: number }) {
		const left = Math.min(Math.max(2, at.x * stage.width - 4), stage.width - 34);
		const top = Math.min(Math.max(2, at.y * stage.height - 20), stage.height - 26);
		return stage.width > 0 && Math.abs(left - (stage.width - 36)) < 24 && Math.abs(top - 12) < 24;
	}
	/**
	 * The pins of the slide on the stage: `whole` in its corner (the comments on the slide, and
	 * those at a place a pin there would cover), the others where they are.
	 */
	const onStage = $derived.by(() => {
		const whole: Note[] = [];
		const placed: { key: string; x: number; y: number; threads: Note[] }[] = [];
		for (const note of (slide && pins[slide.id]) || []) {
			const at = pointOf(note.on?.detail);
			if (!at || inCorner(at)) {
				whole.push(note);
				continue;
			}
			if (note.status === 'resolved') continue;
			const near = placed.find(
				(pin) => Math.hypot((pin.x - at.x) * stage.width, (pin.y - at.y) * stage.height) < 24
			);
			if (near) near.threads.push(note);
			else placed.push({ key: note.id, x: at.x, y: at.y, threads: [note] });
		}
		return { whole, placed };
	});
	// The place a comment was asked for and is not sent yet: a pin without a number stands there.
	const drafted = $derived.by(() => {
		const on = room.picked;
		return (on && slide && on.record === slide.id && pointOf(on.detail)) || null;
	});

	let overflowing = $state(false);
	/** The editor of the slide being worked on, while that slide is written on itself. */
	let editor = $state<Editor | null>(null);
	// A slide whose Markdown the editor would not write back the same (prose.ts) is changed as
	// text, and never rewritten. Decided when the slide is picked, so the way it is worked on
	// does not change under the hands working on it.
	let asText = $state(false);
	$effect(() => {
		void picked;
		asText = untrack(() => (slide ? !held(slide.text) : false));
	});

	const put = (record: SlideRecord) => store.put([record], 'user');

	/** A new slide behind the one being worked on (or the first one), ready to be written. */
	async function add() {
		const { orders, rekeyed } = makeRoom(slides, index + 1);
		const next: SlideRecord = { id: slideId(), type: 'slide', order: orders[0], text: '' };
		store.put([...rekeyed, next], 'user');
		picked = next.id;
		// The new slide's editor is there a moment after the slide is.
		await tick();
		await tick();
		editor?.commands.focus('end');
	}

	function duplicate(one: SlideRecord) {
		const at = slides.findIndex((s) => s.id === one.id);
		const { orders, rekeyed } = makeRoom(slides, at + 1);
		const copy = { ...one, id: slideId(), order: orders[0] };
		store.put([...rekeyed, copy], 'user');
		picked = copy.id;
	}

	function move(one: SlideRecord, by: -1 | 1) {
		const moved = moveBy(slides, one.id, by);
		if (moved.length > 0) store.put(moved, 'user');
	}

	// Dragging a slide in the strip to another place: the pointer's way to move one.
	const reorder = useReorder({
		type: 'slide',
		records: () => slides,
		axis: () => (matchMedia('(width < 48rem)').matches ? 'x' : 'y'),
		onmove: (moved) => store.put(moved, 'user')
	});

	// Taken out at once; the toast brings it back as it was, in its place, also when the person
	// has left the deck by then.
	function remove(one: SlideRecord, n: number) {
		store.remove([one.id], 'user');
		toast({
			verb: m.toast_removed(),
			title: nameOf(one, n),
			action: {
				label: m.action_undo(),
				onClick: () => {
					void live.change(one.id, (now) => (now ? undefined : one));
					picked = one.id;
				}
			}
		});
	}

	/** The slide with other notes or another figure; a part left out is taken off. */
	const withParts = (
		one: SlideRecord,
		parts: { notes?: string; data?: SlideData }
	): SlideRecord => ({
		id: one.id,
		type: 'slide',
		order: one.order,
		text: one.text,
		...(parts.notes ? { notes: parts.notes } : {}),
		...(parts.data ? { data: parts.data } : {})
	});
	// ── Pictures ───────────────────────────────────────────────────────────────────────────────

	const pictures = usePictures(() => live.head?.workspaceId);
	const src = usePictureSrc();
	/** How many pictures are on their way. */
	let picturing = $state(0);

	/** Keeps the files and writes each into the slide's text, after its words. */
	async function addPictures(one: SlideRecord, files: File[]) {
		for (const file of files) {
			picturing++;
			try {
				const ref = await pictures.add(file);
				const now = store.get(one.id);
				if (!now) return;
				const text = [now.text.trimEnd(), `![](${ref})`].filter(Boolean).join('\n\n');
				if (text.length <= SLIDES_LIMITS.text) put({ ...now, text });
			} catch (error) {
				pictures.failed(error);
			} finally {
				picturing--;
			}
		}
	}
	async function choosePictures(one: SlideRecord) {
		const files = await pictures.choose();
		if (files.length > 0) await addPictures(one, files);
	}
	/** Pictures pasted or dropped onto the slide; anything else is the editor's own business. */
	function takePictures(event: ClipboardEvent | DragEvent, one: SlideRecord) {
		const files = pictureFiles(
			event instanceof DragEvent ? event.dataTransfer : event.clipboardData
		);
		if (files.length === 0) return;
		event.preventDefault();
		event.stopPropagation();
		void addPictures(one, files);
	}
	// A picture is taken off the slide at once; the toast puts it back, unless the slide was
	// written on meanwhile.
	function removePicture(one: SlideRecord, at: number, n: number) {
		const blocks = parseSlide(one.text);
		const kept = picturesOf(blocks).filter((_, i) => i !== at);
		const text = textOf(docOf(blocks), kept);
		put({ ...one, text });
		toast({
			verb: m.toast_removed(),
			title: m.slides_picture_of({ n }),
			action: {
				label: m.action_undo(),
				onClick: () =>
					void live.change(one.id, (now) =>
						now && now.text === text ? { ...now, text: one.text } : undefined
					)
			}
		});
	}

	// The dialog for a slide's figure belongs to the slide it was opened on, whatever the deck
	// does meanwhile.
	let figureOpen = $state(false);
	let figureFor = $state<string | null>(null);
	const openFigure = (one: SlideRecord) => {
		figureFor = one.id;
		figureOpen = true;
	};
	const setData = (data: SlideData) => {
		const one = figureFor ? store.get(figureFor) : undefined;
		if (one) put(withParts(one, { notes: one.notes, data }));
	};
	// A slide's chart or table is taken off at once; the toast puts it back.
	function removeFigure(one: SlideRecord, n: number) {
		const data = one.data;
		if (!data) return;
		put(withParts(one, { notes: one.notes }));
		toast({
			verb: m.toast_removed(),
			title: `${figureName(data)}, ${m.slides_slide_n({ n })}`,
			action: {
				label: m.action_undo(),
				// Back onto the slide as it is now, unless it has another figure by then.
				onClick: () =>
					void live.change(one.id, (now) =>
						now && !now.data ? withParts(now, { notes: now.notes, data }) : undefined
					)
			}
		});
	}
	const figureName = (data: SlideData) =>
		({ table: m.dash_kind_table, bar: m.dash_kind_bar, line: m.dash_kind_line })[data.as]();

	// ── The show ───────────────────────────────────────────────────────────────────────────────

	let presenting = $state(false);
	let show = $state<HTMLElement | null>(null);
	let presentKey = $state<HTMLButtonElement | null>(null);
	// „Present“ is what a deck is for, not something about the tile: its key stands with the
	// deck's tools at the top, not in the bar at the foot. Quick find (⌘K) is told here, first
	// among the deck's actions, as the bar's keys tell it themselves.
	const place = usePlace();
	const presentable = $derived(live.loaded && slides.length > 0);
	offerActions({
		heading: () => place.filed?.title ?? '',
		actions: () => [
			{
				id: 'present',
				label: m.slides_present(),
				icon: Play,
				run: () => void present(),
				disabled: !presentable,
				takesFocus: true
			}
		]
	});
	const step = (by: -1 | 1) => {
		const next = slides[index + by];
		if (next) picked = next.id;
	};
	async function present() {
		if (!slide) return;
		picked = slide.id;
		presenting = true;
		await tick();
		show?.focus();
		// The whole screen where the browser gives it; the show works without it too.
		await show?.requestFullscreen?.().catch(() => undefined);
	}

	async function end() {
		if (!presenting) return;
		presenting = false;
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
		// Once the show is gone the page takes the focus again: back to the key that began it.
		await tick();
		presentKey?.focus();
	}

	// Escape and the phone's back end the show; so does leaving the full screen. While it runs,
	// the keyboard is the show's, wherever the focus is.
	$effect(() => {
		if (!presenting) return;
		const left = () => {
			if (!document.fullscreenElement) void end();
		};
		document.addEventListener('fullscreenchange', left);
		window.addEventListener('keydown', showKeys, true);
		window.addEventListener('click', showClicks, true);
		const unwatch = watchClose(() => void end());
		return () => {
			document.removeEventListener('fullscreenchange', left);
			window.removeEventListener('keydown', showKeys, true);
			window.removeEventListener('click', showClicks, true);
			unwatch();
		};
	});
	// A deck someone emptied has nothing to show: the show ends instead of waiting unseen.
	$effect(() => {
		if (presenting && !slide) void end();
	});

	/**
	 * A key of the show pressed with the pointer (also one that rests, at either end of the
	 * deck) hands the focus back to the show, so Space goes on forwards afterwards instead of
	 * pressing „Previous“ again. Pressed from the keyboard (`detail` is 0), a key keeps it.
	 */
	function showClicks(event: MouseEvent) {
		if (event.detail > 0) queueMicrotask(() => show?.focus());
	}

	function showKeys(event: KeyboardEvent) {
		// Nothing typed during the show reaches the app under it (its shortcuts, its search).
		event.stopPropagation();
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		// Enter and Space press the key that has the focus (End, Back, Next); elsewhere they step on.
		const onKey = event.target instanceof Element && event.target.closest('button') !== null;
		if (onKey && (event.key === ' ' || event.key === 'Enter')) return;
		if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(event.key)) step(1);
		else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(event.key)) step(-1);
		else if (event.key === 'Home' && slides[0]) picked = slides[0].id;
		else if (event.key === 'End' && slides.at(-1)) picked = slides.at(-1)!.id;
		else if (event.key === 'Escape') void end();
		else return;
		event.preventDefault();
	}

	/** The deck as a Markdown file that opens without us. */
	async function download() {
		const now = slides;
		const files = await bringPictures(JSON.stringify(now), src);
		downloadFile(
			`${fileName(title(), 'slides')}${DECK_ENDING}`,
			toDeckFile(title(), now, files),
			'text/markdown'
		);
	}

	let printer = $state<{ print(): Promise<void> } | null>(null);

	// Its ways to export, for the tile menu (Export) and ⌘K.
	offerExport(() => ({
		ready: live.loaded,
		ways: [
			{ id: 'deck', label: m.slides_download_deck(), run: () => void download() },
			{
				id: 'pdf',
				label: m.slides_download_pdf(),
				run: () => void printer?.print(),
				disabled: slides.length === 0
			}
		]
	}));
</script>

<LiveFrame
	{live}
	errorTitle={m.slides_error_title()}
	contentErrorTitle={m.slides_content_error_title()}
>
	{#snippet tools()}
		<!-- the deck's tools, flat in the tile's head; they rest while there is no slide -->
		<ToolBar
			editor={slide && !asText ? editor : null}
			figure={!!slide?.data}
			picturing={picturing > 0}
			first={index <= 0}
			last={index === slides.length - 1}
			full={full || !slide}
			none={!slide}
			onpicture={() => slide && void choosePictures(slide)}
			onfigure={() => slide && openFigure(slide)}
			onfigureremove={() => slide && removeFigure(slide, index + 1)}
			oncomment={placing.key}
			placing={placing.on}
			onduplicate={() => slide && duplicate(slide)}
			onmove={(by) => slide && move(slide, by)}
			onremove={() => slide && remove(slide, index + 1)}
			bind:presentKey
			{presentable}
			onpresent={() => void present()}
		/>
	{/snippet}
	{#if !slide}
		<!-- empty: no slides yet; what a deck is made of, and the way to the first slide -->
		<div class="blank">
			<Empty class="py-16">
				<EmptyHeader>
					<EmptyMedia variant="icon" tint="cream"
						><PresentationChart aria-hidden="true" /></EmptyMedia
					>
					<EmptyTitle>{m.slides_empty_title()}</EmptyTitle>
					<EmptyDescription>{m.slides_empty_body()}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button variant="primary" size="sm" onclick={add}>
						<Plus aria-hidden="true" />{m.slides_add()}
					</Button>
				</EmptyContent>
			</Empty>
		</div>
	{:else}
		<!-- data: the slides on the left, the one being worked on in the middle, its text under it -->
		<div class="deck">
			<nav class="strip" aria-label={m.slides_strip()}>
				<ol>
					{#each slides as one, i (one.id)}
						<li
							animate:glide
							in:arrive
							out:leave
							data-drop={reorder.over?.id === one.id ? reorder.over.side : undefined}
							{...reorder.target(one.id)}
						>
							<span class="number" aria-hidden="true">{i + 1}</span>
							<!-- The miniature is a picture of the slide; the key over it carries its name.
							     It can be dragged to another place in the strip. -->
							<div
								class="thumb"
								data-dragging={reorder.dragging === one.id || undefined}
								{...reorder.source(one.id)}
							>
								<Slide text={one.text} data={one.data} compact />
								<button
									type="button"
									class="pick"
									aria-current={one.id === slide.id ? 'true' : undefined}
									aria-label={nameOf(one, i + 1)}
									onclick={() => (picked = one.id)}
								></button>
								<div class="pin"><CommentPin threads={pins[one.id] ?? []} /></div>
							</div>
						</li>
					{/each}
				</ol>
				<Button size="xs" variant="quiet" class="add" onclick={add} disabled={full}>
					<Plus aria-hidden="true" />{m.slides_add()}
				</Button>
			</nav>
			<div class="main">
				<!-- pictures pasted or dropped on the slide are kept; anything else is the editor's -->
				<div
					class="stage"
					bind:clientWidth={stage.width}
					bind:clientHeight={stage.height}
					onpastecapture={(event) => takePictures(event, slide)}
					ondropcapture={(event) => takePictures(event, slide)}
				>
					{#key slide.id}
						{#if asText}
							<!-- a slide the editor cannot hold: drawn here, changed as text under it -->
							<Slide text={slide.text} data={slide.data} bind:overflowing />
						{:else}
							<SlideEditor
								text={slide.text}
								data={slide.data}
								label={nameOf(slide, index + 1)}
								bind:editor
								bind:overflowing
								onwrite={(text) => {
									const now = store.get(slide.id);
									if (now) put({ ...now, text });
								}}
								onremovepicture={(at) => removePicture(slide, at, index + 1)}
							/>
						{/if}
					{/key}
					<div class="pin"><CommentPin threads={onStage.whole} /></div>
					{#each onStage.placed as pin (pin.key)}
						<div class="at" style:--x="{pin.x * 100}%" style:--y="{pin.y * 100}%">
							<CommentPin threads={pin.threads} />
						</div>
					{/each}
					{#if drafted}
						<div class="at" style:--x="{drafted.x * 100}%" style:--y="{drafted.y * 100}%">
							<CommentPin draft />
						</div>
					{/if}
					{#if placing.on}
						<!-- a place for a comment is being chosen: the slide takes one press, and nothing else -->
						<div class="placing" role="presentation" onpointerdown={placeComment}></div>
					{/if}
				</div>
				<div class="work">
					{#if placing.on}<p class="where" role="status">{m.comment_place_hint()}</p>{/if}
					{#if overflowing}
						<!-- too full: what is beyond the slide's edge is cut off in the show -->
						<p class="over" role="status">{m.slides_overflow()}</p>
					{/if}
					{#if asText}
						<Field>
							<FieldLabel for="slide-text">{m.slides_field_text()}</FieldLabel>
							<Textarea
								id="slide-text"
								value={slide.text}
								oninput={(event) => put({ ...slide, text: event.currentTarget.value })}
								autogrow
								class="max-h-72 min-h-28"
								maxlength={SLIDES_LIMITS.text}
								aria-describedby="slide-text-hint"
							/>
							<FieldDescription id="slide-text-hint">{m.slides_as_text()}</FieldDescription>
						</Field>
					{/if}
					<Textarea
						id="slide-notes"
						aria-label={m.slides_field_notes()}
						value={slide.notes ?? ''}
						oninput={(event) =>
							put(withParts(slide, { notes: event.currentTarget.value, data: slide.data }))}
						autogrow
						rows={2}
						class="max-h-48 min-h-16"
						maxlength={SLIDES_LIMITS.notes}
						placeholder={m.slides_notes_placeholder()}
					/>
				</div>
			</div>
		</div>
	{/if}
</LiveFrame>

{#if live.head && slide}
	<FigureDialog
		bind:open={figureOpen}
		data={slide.data}
		workspaceId={live.head.workspaceId}
		self={id}
		onsave={setData}
	/>
{/if}

<DeckPrint bind:this={printer} {slides} />

{#if presenting && slide}
	<!-- The show: the slide over the whole screen. Keys step through it; the corner ends it. -->
	<div
		bind:this={show}
		class="show"
		role="dialog"
		aria-modal="true"
		aria-label={m.slides_present_label({ title: title() })}
		data-state="open"
		tabindex="-1"
		{@attach inertOutside()}
	>
		<div class="screen"><Slide text={slide.text} data={slide.data} /></div>
		<Button class="end" size="icon" variant="quiet" aria-label={m.slides_end()} onclick={end}>
			<X aria-hidden="true" />
		</Button>
		<div class="steps">
			<Button
				size="icon-sm"
				variant="quiet"
				aria-label={m.slides_previous()}
				disabled={index === 0}
				focusableWhenDisabled
				onclick={() => step(-1)}
			>
				<CaretLeft aria-hidden="true" />
			</Button>
			<span aria-live="polite">{m.slides_count({ n: index + 1, total: slides.length })}</span>
			<Button
				size="icon-sm"
				variant="quiet"
				aria-label={m.slides_next()}
				disabled={index === slides.length - 1}
				focusableWhenDisabled
				onclick={() => step(1)}
			>
				<CaretRight aria-hidden="true" />
			</Button>
		</div>
	</div>
{/if}

<style>
	.blank {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		overflow-y: auto;
		padding: 24px;
	}
	.deck {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: 216px minmax(0, 1fr);
	}
	.strip {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 12px 24px 8px;
		border-right: 1px solid var(--cream-edge);
		overflow-y: auto;
	}
	ol {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: 20px minmax(0, 1fr);
		gap: 6px;
	}
	/* Where a dragged slide would land: a line on that side of the one under the pointer. */
	li {
		position: relative;
	}
	li[data-drop]::after {
		content: '';
		position: absolute;
		left: 26px;
		right: 0;
		height: 2px;
		border-radius: 2px;
		background: var(--focus-ring);
	}
	li[data-drop='before']::after {
		top: -6px;
	}
	li[data-drop='after']::after {
		bottom: -6px;
	}
	.thumb[data-dragging] {
		opacity: 0.4;
	}
	.number {
		padding-top: 4px;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
	.thumb {
		position: relative;
		border-radius: 8px;
		box-shadow: var(--shadow-line);
		overflow: hidden;
		transition: scale var(--dur-quick) var(--ease-settle);
	}
	/* Pressed, it gives a little, as every key does. */
	.thumb:has(.pick:active) {
		scale: 0.98;
		transition-duration: var(--dur-press);
	}
	.pick {
		all: unset;
		position: absolute;
		inset: 0;
		border-radius: inherit;
		cursor: pointer;
	}
	/* The slide being worked on: the ink ring, as a current row is marked everywhere. */
	.thumb:has(.pick[aria-current='true']) {
		box-shadow: 0 0 0 2px var(--cream-ink);
	}
	.thumb:has(.pick:focus-visible) {
		outline: 2px solid var(--focus-ring);
		outline-offset: 3px;
	}
	.strip :global(.add) {
		align-self: flex-start;
		margin-left: 22px;
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: 20px;
		min-width: 0;
		padding: 20px 28px 40px;
		overflow-y: auto;
	}
	/* The slide, as large as the room allows while its text stays in view under it. */
	.stage {
		flex: none;
		width: min(100%, max(22rem, (100dvh - 18rem) * 16 / 9));
		margin: 0 auto;
		position: relative;
		border-radius: 16px;
		box-shadow: var(--shadow-line);
		overflow: hidden;
	}
	.work {
		display: flex;
		flex-direction: column;
		gap: 12px;
		width: min(100%, max(22rem, (100dvh - 18rem) * 16 / 9));
		margin: 0 auto;
	}
	/* A slide's comments: a pin at its top right corner, in the strip and on the stage. */
	.pin {
		position: absolute;
		top: 6px;
		right: 6px;
		z-index: 1;
	}
	.stage .pin {
		top: 12px;
		right: 12px;
	}
	/* A pin at a place of the slide: its corner points at the place, and it stays whole at the
	   slide's edges. */
	.at {
		position: absolute;
		z-index: 1;
		left: clamp(2px, var(--x) - 4px, 100% - 34px);
		top: clamp(2px, var(--y) - 20px, 100% - 26px);
	}
	/* Over the slide and its pins while a place is chosen. */
	.placing {
		position: absolute;
		inset: 0;
		z-index: 2;
		cursor: crosshair;
		touch-action: none;
	}
	.where {
		margin: 0;
		text-align: center;
		color: var(--cream-ink3);
		font-size: var(--text-label);
	}
	.over {
		margin: 0;
		color: var(--cream-ink2);
		font-size: var(--text-label);
	}

	/* A phone: the slides in a row along the top, the slide, its text. */
	@media (width < 48rem) {
		.deck {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto minmax(0, 1fr);
		}
		.strip {
			flex-direction: row;
			align-items: center;
			padding: 10px 12px;
			border-right: 0;
			border-bottom: 1px solid var(--cream-edge);
			overflow: auto hidden;
		}
		ol {
			flex-direction: row;
		}
		li {
			grid-template-columns: minmax(0, 1fr);
			width: 104px;
		}
		.number {
			display: none;
		}
		li[data-drop]::after {
			top: 0;
			bottom: 0;
			left: auto;
			right: auto;
			width: 2px;
			height: auto;
		}
		li[data-drop='before']::after {
			left: -6px;
		}
		li[data-drop='after']::after {
			right: -6px;
		}
		.strip :global(.add) {
			flex: none;
			align-self: center;
			margin-left: 0;
		}
		.main {
			padding: 12px 12px 32px;
		}
		.stage {
			width: 100%;
		}
	}

	.show {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		background: var(--surface);
		outline: none;
	}
	/* The slide fills the screen as far as 16:9 goes. */
	.screen {
		width: min(100vw, 100dvh * 16 / 9);
	}
	.show :global(.end) {
		position: absolute;
		top: 12px;
		left: 12px;
	}
	.steps {
		position: absolute;
		right: 16px;
		bottom: 12px;
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		font-variant-numeric: tabular-nums;
	}
</style>
