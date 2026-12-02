<script lang="ts">
	import { tick } from 'svelte';
	import { Store } from '@klementine/svelte-draw/core';
	import ArrowDown from 'phosphor-svelte/lib/ArrowDown';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import CaretLeft from 'phosphor-svelte/lib/CaretLeft';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import ChartLine from 'phosphor-svelte/lib/ChartLine';
	import Copy from 'phosphor-svelte/lib/Copy';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import Play from 'phosphor-svelte/lib/Play';
	import Plus from 'phosphor-svelte/lib/Plus';
	import Table from 'phosphor-svelte/lib/Table';
	import PresentationChart from 'phosphor-svelte/lib/PresentationChart';
	import Trash from 'phosphor-svelte/lib/Trash';
	import X from 'phosphor-svelte/lib/X';
	import { inlineFaces } from '#lib/inline-fonts.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import LiveFrame from '#lib/live/frame.svelte';
	import TileAction from '#lib/live/tile-action.svelte';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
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
	import FigureDialog from './figure-dialog.svelte';
	import { slideTitle } from './markdown.js';
	import { inOrder, slideId, SLIDES_LIMITS, type SlideData, type SlideRecord } from './model.js';
	import Slide from './slide.svelte';
	import { slidesSync } from './sync-rules.js';

	/**
	 * One deck: slides the team and its agents write in place. A slide is written as text (a
	 * heading, points, a statement) and drawn from it; it can carry a chart or a table that
	 * reads rows of its own or a sheet's range, live. On the left the slides in their order, in
	 * the middle the one being worked on, under it its text, its figure and its notes. What a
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

	let textField = $state<HTMLTextAreaElement | null>(null);
	let overflowing = $state(false);

	const put = (record: SlideRecord) => store.put([record], 'user');

	/** A new slide behind the one being worked on (or the first one), ready to be written. */
	async function add() {
		const { orders, rekeyed } = makeRoom(slides, index + 1);
		const next: SlideRecord = { id: slideId(), type: 'slide', order: orders[0], text: '' };
		store.put([...rekeyed, next], 'user');
		picked = next.id;
		await tick();
		textField?.focus();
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
	const FIGURE_ICONS = { table: Table, bar: ChartBar, line: ChartLine };

	// ── The show ───────────────────────────────────────────────────────────────────────────────

	let presenting = $state(false);
	let show = $state<HTMLElement | null>(null);
	let presentKey = $state<HTMLButtonElement | null>(null);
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
	function download() {
		downloadFile(
			`${fileName(title(), 'slides')}${DECK_ENDING}`,
			toDeckFile(title(), slides),
			'text/markdown'
		);
	}

	// ── Print ──────────────────────────────────────────────────────────────────────────────────

	/**
	 * The deck on paper, or as a PDF from the browser's print dialog: one slide a page, at the
	 * slide's own size, in light whatever the screen shows. While it prints, every slide is drawn
	 * once more in a layer of its own under <body> (the app's columns clip what is inside them).
	 */
	let printing = $state(false);
	const PAGE_RULE = 'print-slides-page';

	async function print() {
		if (printing) return;
		printing = true;
		const rule = document.createElement('style');
		rule.id = PAGE_RULE;
		// A page is a slide; and the app's face travels as data, since a face that is fetched was
		// found missing once the page is laid out for paper.
		rule.textContent = '@page { size: 1280px 720px; margin: 0; }' + inlineFaces('Tiles Print');
		document.head.append(rule);
		document.documentElement.classList.add('print-slides');
		await tick();
		// A figure that reads a sheet is on its way for a moment: wait for it, a few seconds at most.
		for (let waited = 0; waited < 4000; waited += 100) {
			if (!document.querySelector('.print-layer [data-waiting]')) break;
			await new Promise((done) => setTimeout(done, 100));
		}
		// The slides' faces are loaded before the page is laid out for paper, or it prints in a
		// stand-in face.
		await document.fonts.ready;
		window.print();
	}

	// The dialog is closed (printed or not): the layer goes.
	$effect(() => {
		const done = () => {
			printing = false;
			document.getElementById(PAGE_RULE)?.remove();
			document.documentElement.classList.remove('print-slides');
		};
		window.addEventListener('afterprint', done);
		return () => {
			window.removeEventListener('afterprint', done);
			done();
		};
	});

	/** Moves the layer under <body>, out of the app's columns. */
	const underBody = (node: HTMLElement) => {
		document.body.append(node);
		return () => node.remove();
	};
</script>

<LiveFrame
	{live}
	errorTitle={m.slides_error_title()}
	contentErrorTitle={m.slides_content_error_title()}
>
	{#snippet actions()}
		<TileAction
			bind:ref={presentKey}
			id="present"
			label={m.slides_present()}
			icon={Play}
			weight="fill"
			variant="primary"
			onselect={() => void present()}
			disabled={!live.loaded || slides.length === 0}
			takesFocus
		/>
		<TileAction
			id="download"
			label={m.action_download()}
			icon={DownloadSimple}
			ways={[
				{ id: 'deck', label: m.slides_download_deck(), run: download },
				{
					id: 'pdf',
					label: m.slides_download_pdf(),
					run: () => void print(),
					disabled: slides.length === 0
				}
			]}
			disabled={!live.loaded}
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
							</div>
						</li>
					{/each}
				</ol>
				<Button size="xs" variant="quiet" class="add" onclick={add} disabled={full}>
					<Plus aria-hidden="true" />{m.slides_add()}
				</Button>
			</nav>
			<div class="main">
				<div class="stage">
					{#key slide.id}<Slide text={slide.text} data={slide.data} bind:overflowing />{/key}
				</div>
				<div class="work">
					<div class="head">
						<p class="count" aria-live="polite">
							{m.slides_count({ n: index + 1, total: slides.length })}
						</p>
						<Button
							size="icon-sm"
							variant="quiet"
							aria-label={m.action_move_earlier()}
							title={m.action_move_earlier()}
							disabled={index === 0}
							onclick={() => move(slide, -1)}
						>
							<ArrowUp aria-hidden="true" />
						</Button>
						<Button
							size="icon-sm"
							variant="quiet"
							aria-label={m.action_move_later()}
							title={m.action_move_later()}
							disabled={index === slides.length - 1}
							onclick={() => move(slide, 1)}
						>
							<ArrowDown aria-hidden="true" />
						</Button>
						<Button
							size="icon-sm"
							variant="quiet"
							aria-label={m.action_duplicate()}
							title={m.action_duplicate()}
							disabled={full}
							onclick={() => duplicate(slide)}
						>
							<Copy aria-hidden="true" />
						</Button>
						<Button
							size="icon-sm"
							variant="quiet"
							aria-label={m.slides_remove()}
							title={m.slides_remove()}
							onclick={() => remove(slide, index + 1)}
						>
							<Trash aria-hidden="true" />
						</Button>
					</div>
					<Field>
						<FieldLabel for="slide-text">{m.slides_field_text()}</FieldLabel>
						<Textarea
							id="slide-text"
							bind:ref={textField}
							value={slide.text}
							oninput={(event) => put({ ...slide, text: event.currentTarget.value })}
							autogrow
							class="max-h-72 min-h-28"
							maxlength={SLIDES_LIMITS.text}
							placeholder={m.slides_text_placeholder()}
							aria-describedby="slide-text-hint"
						/>
						<FieldDescription id="slide-text-hint" role={overflowing ? 'status' : undefined}>
							{overflowing ? m.slides_overflow() : m.slides_text_hint()}
						</FieldDescription>
					</Field>
					<div class="figure-row">
						{#if slide.data}
							{@const FigureIcon = FIGURE_ICONS[slide.data.as]}
							<p class="figure-name">
								<FigureIcon aria-hidden="true" />{m.slides_figure_on({
									kind: figureName(slide.data)
								})}
							</p>
							<Button size="xs" variant="secondary" onclick={() => openFigure(slide)}
								>{m.action_edit()}</Button
							>
							<Button
								size="xs"
								variant="quiet"
								aria-label={m.slides_figure_remove()}
								onclick={() => removeFigure(slide, index + 1)}>{m.action_remove()}</Button
							>
						{:else}
							<Button size="xs" variant="secondary" onclick={() => openFigure(slide)}>
								<ChartBar aria-hidden="true" />{m.slides_figure_add()}
							</Button>
						{/if}
					</div>
					<Field>
						<FieldLabel for="slide-notes">{m.slides_field_notes()}</FieldLabel>
						<Textarea
							id="slide-notes"
							value={slide.notes ?? ''}
							oninput={(event) =>
								put(withParts(slide, { notes: event.currentTarget.value, data: slide.data }))}
							autogrow
							class="max-h-48"
							maxlength={SLIDES_LIMITS.notes}
							placeholder={m.slides_notes_placeholder()}
						/>
					</Field>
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

{#if printing}
	<!-- The deck for the printer: every slide, one a page, in light. Not seen on the screen. -->
	<div class="print-layer" data-theme="light" aria-hidden="true" {@attach underBody}>
		{#each slides as one (one.id)}
			<div class="print-page"><Slide text={one.text} data={one.data} /></div>
		{/each}
	</div>
{/if}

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
		width: min(100%, max(22rem, (100dvh - 22rem) * 16 / 9));
		margin: 0 auto;
		border-radius: 16px;
		box-shadow: var(--shadow-line);
		overflow: hidden;
	}
	.work {
		display: flex;
		flex-direction: column;
		gap: 16px;
		width: min(100%, 54rem);
		margin: 0 auto;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.count {
		flex: 1;
		margin: 0;
		color: var(--cream-ink2);
		font-size: var(--text-label);
		font-variant-numeric: tabular-nums;
	}
	.figure-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.figure-name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin: 0 4px 0 0;
		color: var(--cream-ink2);
		font-size: var(--text-label);
	}
	.figure-name :global(svg) {
		width: 16px;
		height: 16px;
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

	/* On the screen the print layer is laid out at a slide's size, out of sight. */
	.print-layer {
		position: fixed;
		top: 0;
		left: -200vw;
		width: 1280px;
		pointer-events: none;
		font-family: 'Tiles Print', var(--font-sans);
	}
	.print-page {
		width: 1280px;
		height: 720px;
		overflow: hidden;
		break-inside: avoid;
	}
	/* A page each; no break behind the last, or an empty page follows it. */
	.print-page:not(:last-child) {
		break-after: page;
	}
	@media print {
		/* The app never scrolls its window; on paper the deck runs over as many pages as it has. */
		:global(html.print-slides),
		:global(html.print-slides body) {
			height: auto;
			overflow: visible;
			background: white;
		}
		/* The app's own root carries `display: contents` on the element itself, hence !important. */
		:global(html.print-slides body > *:not(.print-layer)) {
			display: none !important;
		}
		.print-layer {
			position: static;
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
