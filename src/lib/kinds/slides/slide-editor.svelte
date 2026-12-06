<script lang="ts">
	import { untrack } from 'svelte';
	import { Editor, type Extensions } from '@tiptap/core';
	import StarterKit from '@tiptap/starter-kit';
	import X from 'phosphor-svelte/lib/X';
	import { m } from '#lib/paraglide/messages.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import { editorExtensions } from '#lib/registry/ui/editor/index.js';
	import Figure from './figure.svelte';
	import { parseSlide, slideLayout, slideTitle } from './markdown.js';
	import { SLIDES_LIMITS, type SlideData } from './model.js';
	import { docOf, picturesOf, textOf, type SlideDoc } from './prose.js';

	/**
	 * The slide being worked on: the slide is the editor. It is drawn as every slide is (1280 by
	 * 720, scaled to the width it is given, the layout picked from what is written), and a press
	 * on it puts the caret there. What is kept stays the slide's Markdown (prose.ts): every
	 * change is written back as text, and looking at a slide or moving the caret writes nothing.
	 * What someone else changes on it comes into the editor in place.
	 *
	 * The words are the editor's; a chart or table and the pictures stand beside them as the
	 * slide lays them out, each picture with the key that takes it off. The deck's row of tools
	 * (tool-bar.svelte) works on `editor`.
	 *
	 * @example
	 * <SlideEditor text={slide.text} data={slide.data} label="Slide 2" bind:editor onwrite={save} />
	 */
	let {
		text,
		data,
		label,
		editor = $bindable(null),
		overflowing = $bindable(),
		onwrite,
		onremovepicture
	}: {
		/** The slide's Markdown as it is kept. */
		text: string;
		data?: SlideData;
		/** What the slide is called, for a screen reader (its number and title). */
		label: string;
		/** The editor once it is there; null before and after. */
		editor?: Editor | null;
		/** True when more is written than the slide holds (what is beyond is cut off). */
		overflowing?: boolean;
		/** The slide's Markdown after a change made here. */
		onwrite: (text: string) => void;
		/** A picture's key was pressed: the picture at this place among the slide's pictures. */
		onremovepicture: (index: number) => void;
	} = $props();

	const WIDTH = 1280;
	const HEIGHT = 720;
	let width = $state(0);
	let page = $state<HTMLElement | null>(null);
	let words = $state<HTMLElement | null>(null);

	const src = usePictureSrc();
	const blocks = $derived(parseSlide(text));
	const pictures = $derived(blocks.filter((block) => block.type === 'picture'));
	/** Pictures whose file did not come, by reference. */
	let missing = $state<Record<string, true>>({});
	// Nothing written yet: the heading that waits stands where a title will. Only pictures: the
	// heading waits above them, where it will stand once it is written.
	const layout = $derived.by(() => {
		const picked = slideLayout(blocks, data !== undefined);
		return picked === 'empty' ? 'title' : picked === 'picture' ? 'headed' : picked;
	});
	const title = $derived(slideTitle(text));

	/** The words of an editor's document as Markdown, without the pictures. */
	const said = (from: Editor) => textOf(from.getJSON() as SlideDoc);

	// The house editor's rules (links, the keys, the placeholder) with the blocks a slide knows:
	// no to-dos, no strikethrough, no divider and no line break inside a line, since a slide's
	// Markdown has none of them, and no empty line kept at the end, which would push a title up.
	function extensions(): Extensions {
		return editorExtensions({ placeholder: () => m.slides_title_placeholder() })
			.filter((extension) => extension.name !== 'taskList' && extension.name !== 'taskItem')
			.map((extension) =>
				extension.name === 'starterKit'
					? StarterKit.configure({
							heading: { levels: [1, 2, 3] },
							link: false,
							underline: false,
							strike: false,
							horizontalRule: false,
							hardBreak: false,
							trailingNode: false
						})
					: extension
			);
	}

	// Made on the client only (the editor needs the page), once per slide: the view keys this
	// part by the slide's id.
	$effect(() => {
		const node = words;
		if (!node) return;
		const instance = untrack(
			() =>
				new Editor({
					element: null,
					content: docOf(parseSlide(text)),
					extensions: extensions(),
					editorProps: {
						// A slide's line has no break inside it: a pasted one is a space, not two words run
						// together.
						transformPastedHTML: (html) => html.replace(/<br\s*\/?>/gi, ' '),
						// Read whenever the editor draws, so the name follows the slide's heading.
						attributes: () => ({
							role: 'textbox',
							'aria-multiline': 'true',
							'aria-label': label,
							class: 'slide-words'
						})
					},
					onUpdate: ({ editor: changed }) => {
						const next = textOf(changed.getJSON() as SlideDoc, picturesOf(parseSlide(text)));
						// A slide holds so much: past it nothing more is kept, and the slide says it is full.
						if (next !== text && next.length <= SLIDES_LIMITS.text) onwrite(next);
					}
				})
		);
		// Mounting draws the textbox, which reads its name: untracked, or a new heading (the
		// slide's name) would make the editor anew under the hands writing it.
		untrack(() => instance.mount(node));
		editor = instance;
		return () => {
			editor = null;
			instance.destroy();
		};
	});

	// What is kept changed and the editor shows other words: someone else wrote on this slide
	// (or the Markdown does not hold what was just made here, and the slide shows what it
	// holds). The words come in; the caret stays as near as it can. A change of the pictures
	// alone leaves the editor as it is.
	$effect(() => {
		const incoming = docOf(blocks);
		const instance = untrack(() => editor);
		if (!instance || textOf(incoming) === said(instance)) return;
		const { from, to } = instance.state.selection;
		instance.commands.setContent(incoming, { emitUpdate: false });
		if (instance.isFocused) {
			const end = instance.state.doc.content.size;
			instance.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
		}
	});

	$effect(() => {
		void blocks;
		void data;
		void width;
		overflowing = page ? page.scrollHeight > HEIGHT + 1 : false;
	});

	// A press on the slide's free room puts the caret at the end of the words, as on a page.
	function press(event: PointerEvent) {
		if (event.target !== event.currentTarget || !editor) return;
		event.preventDefault();
		editor.commands.focus('end');
	}
</script>

<!-- The pictures, each whole, as large as the room they are given, each with its key. -->
{#snippet gallery()}
	<div class="pictures" data-count={Math.min(pictures.length, 4)}>
		{#each pictures as { picture, alt }, i (i)}
			{@const address = src(picture.ref)}
			<div class="picture">
				{#if address && !missing[picture.ref]}
					<img
						src={address}
						{alt}
						width={picture.w}
						height={picture.h}
						draggable="false"
						onerror={() => (missing[picture.ref] = true)}
					/>
				{:else}
					<!-- missing: its file is not there any more -->
					<p class="missing">{alt || m.err_picture_not_found()}</p>
				{/if}
				<button
					type="button"
					class="off"
					aria-label={m.picture_remove()}
					title={m.picture_remove()}
					onclick={() => onremovepicture(i)}
				>
					<X aria-hidden="true" />
				</button>
			</div>
		{/each}
	</div>
{/snippet}

<div class="fit" bind:clientWidth={width} data-overflowing={overflowing || undefined}>
	<!-- svelte-ignore a11y_no_static_element_interactions (the textbox inside is what is focused) -->
	<div
		bind:this={page}
		class="slide"
		data-layout={layout}
		style:transform="scale({width / WIDTH})"
		style:visibility={width > 0 ? 'visible' : 'hidden'}
		onpointerdown={press}
	>
		<!-- One structure for every layout, so the editor stays what it is while the layout
		     changes under the words being typed: the column is a box only beside pictures. -->
		<div class="column">
			<div
				class="words"
				bind:this={words}
				data-last={(!data && layout !== 'headed') || undefined}
			></div>
			{#if data}<Figure {data} label={title || m.slides_figure()} />{/if}
		</div>
		{#if pictures.length > 0}{@render gallery()}{/if}
	</div>
</div>

<style>
	.fit {
		position: relative;
		width: 100%;
		aspect-ratio: 16 / 9;
		overflow: hidden;
		background: var(--surface);
	}
	/* The slide's own measures are slide.svelte's: the stage, a thumbnail and the show are one slide. */
	.slide {
		position: absolute;
		top: 0;
		left: 0;
		width: 1280px;
		height: 720px;
		transform-origin: 0 0;
		display: flex;
		flex-direction: column;
		padding: 76px 96px 72px;
		overflow: hidden;
		color: var(--cream-ink);
		font-size: 30px;
		line-height: 1.4;
		text-align: left;
		overflow-wrap: anywhere;
		cursor: text;
	}
	/* The words and a figure stand in the slide's own column; beside pictures they get a
	   column of their own. */
	.column {
		display: contents;
	}
	.words {
		flex: none;
		min-width: 0;
	}
	.column > :global(.figure) {
		flex: 1 1 0;
		min-height: 220px;
		cursor: default;
	}
	.words :global(.slide-words) {
		outline: none;
		caret-color: var(--sky-ink);
	}
	.words :global(.slide-words ::selection) {
		background: var(--sky-sunk);
	}
	/* The room under the last block is the slide's own edge, where nothing follows the words. */
	.words[data-last] :global(.slide-words > :last-child) {
		margin-bottom: 0;
	}
	.words :global(h1) {
		margin: 0 0 32px;
		font-size: 54px;
		font-weight: 600;
		letter-spacing: -0.035em;
		line-height: 1.1;
		text-wrap: balance;
	}
	.words :global(h2) {
		margin: 8px 0 16px;
		font-size: 38px;
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.2;
	}
	.words :global(h3) {
		margin: 8px 0 10px;
		color: var(--cream-ink2);
		font-size: 26px;
		font-weight: 600;
		line-height: 1.3;
	}
	.words :global(p) {
		margin: 0 0 18px;
		max-width: 60ch;
	}
	.words :global(ul),
	.words :global(ol) {
		display: flex;
		flex-direction: column;
		gap: 14px;
		margin: 0 0 18px;
		padding: 0;
		list-style: none;
	}
	.words :global(ul > li) {
		position: relative;
		padding-left: 40px;
	}
	/* Numbers are the list's own, so one that starts at 3 counts from 3. */
	.words :global(ol) {
		padding-left: 40px;
		list-style: decimal;
	}
	.words :global(ol > li::marker) {
		color: var(--cream-ink3);
		font-variant-numeric: tabular-nums;
	}
	.words :global(li > p) {
		margin: 0;
		max-width: none;
	}
	/* A point's mark: a small quiet block; a number where it is numbered. */
	.words :global(ul > li::before) {
		content: '';
		position: absolute;
		left: 6px;
		top: 0.56em;
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--cream-ink3);
	}
	/* Points under a point: a step in, quieter and smaller, as the slide draws them. */
	.words :global(li > ul),
	.words :global(li > ol) {
		margin: 14px 0 0;
		color: var(--cream-ink2);
		font-size: 26px;
	}
	.words :global(li li > ul),
	.words :global(li li > ol) {
		font-size: 24px;
	}
	.words :global(blockquote) {
		margin: 0 0 18px;
		font-size: 44px;
		font-weight: 600;
		letter-spacing: -0.025em;
		line-height: 1.2;
	}
	.words :global(blockquote > p) {
		margin: 0;
		max-width: none;
	}
	.words :global(pre) {
		margin: 0 0 18px;
		padding: 20px 24px;
		border-radius: 16px;
		background: var(--cream-recess);
		overflow: hidden;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.words :global(code) {
		font-family: var(--font-mono);
		font-size: 0.8em;
	}
	.words :global(:not(pre) > code) {
		padding: 0.08em 0.3em;
		border-radius: 8px;
		background: var(--cream-recess);
	}
	.words :global(strong) {
		font-weight: 600;
	}
	.words :global(a) {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--cream-ink3);
		text-underline-offset: 0.16em;
	}
	/* The heading that waits on an empty slide. */
	.words :global(.slide-words > .is-editor-empty:first-child::before) {
		content: attr(data-placeholder);
		float: inline-start;
		height: 0;
		color: var(--cream-ink3);
		pointer-events: none;
		user-select: none;
	}

	/* A title slide: the heading alone, large, a line under it. */
	.slide[data-layout='title'] {
		justify-content: safe center;
	}
	.slide[data-layout='title'] .words :global(h1) {
		margin: 0;
		font-size: 88px;
		letter-spacing: -0.045em;
		line-height: 1.02;
	}
	.slide[data-layout='title'] .words :global(h2) {
		margin: 0;
		font-size: 60px;
	}
	.slide[data-layout='title'] .words :global(p) {
		margin: 28px 0 0;
		color: var(--cream-ink2);
		font-size: 34px;
		line-height: 1.3;
	}

	/* A statement: one thing said large, who said it under it. */
	.slide[data-layout='statement'] {
		justify-content: safe center;
	}
	.slide[data-layout='statement'] .words :global(blockquote) {
		margin: 0;
		font-size: 62px;
		letter-spacing: -0.035em;
		line-height: 1.12;
		text-wrap: balance;
	}
	.slide[data-layout='statement'] .words :global(.slide-words > p) {
		margin: 32px 0 0;
		color: var(--cream-ink2);
		font-size: 28px;
	}

	/* Pictures: each whole and as large as its room, as the slide draws them. */
	.pictures {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		gap: 24px;
		min-width: 0;
		min-height: 0;
		cursor: default;
	}
	.pictures[data-count='4'] {
		grid-auto-flow: row;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: none;
		grid-auto-rows: minmax(0, 1fr);
	}
	.picture {
		position: relative;
		min-width: 0;
		min-height: 0;
	}
	.picture img {
		width: 100%;
		height: 100%;
		min-height: 0;
		object-fit: contain;
	}
	.missing {
		display: grid;
		place-items: center;
		height: 100%;
		margin: 0;
		padding: 24px;
		border-radius: 24px;
		background: var(--cream-recess);
		color: var(--cream-ink2);
		font-size: 26px;
		text-align: center;
	}
	/* The key that takes a picture off: there when the picture is pointed at or has the focus. */
	.off {
		position: absolute;
		top: 12px;
		right: 12px;
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		border-radius: 9999px;
		background: var(--surface);
		box-shadow: var(--shadow-line);
		color: var(--cream-ink);
		cursor: pointer;
		opacity: 0;
		transition: opacity var(--dur-quick) var(--ease-settle);
	}
	.off :global(svg) {
		width: 28px;
		height: 28px;
	}
	.picture:hover .off,
	.off:focus-visible {
		opacity: 1;
	}
	.off:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 3px;
	}
	@media (hover: none) {
		.off {
			opacity: 1;
		}
	}
	.slide[data-layout='headed'] .pictures {
		flex: 1 1 0;
	}
	.slide[data-layout='headed'] {
		padding-bottom: 56px;
	}
	.slide[data-layout='beside'] {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		gap: 56px;
		padding-right: 56px;
	}
	.slide[data-layout='beside'] .column {
		display: flex;
		flex-direction: column;
		justify-content: safe center;
		min-height: 0;
	}
	.slide[data-layout='beside'] .words :global(blockquote) {
		font-size: 40px;
	}
	.slide[data-layout='beside'] .pictures:not([data-count='4']) {
		grid-auto-flow: row;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: none;
		grid-auto-rows: minmax(0, 1fr);
	}
</style>
