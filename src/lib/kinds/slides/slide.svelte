<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import Figure from './figure.svelte';
	import { parseSlide, slideLayout, slideTitle, type Inline, type ListItem } from './markdown.js';
	import type { SlideData } from './model.js';

	/**
	 * One slide, drawn. A slide is written, not laid out: its text is Markdown, and what is
	 * written picks the layout (a heading alone is a title slide, one quote a statement, a
	 * heading with points a content slide, a table or a chart takes the room under the heading,
	 * pictures stand beside the words or take the slide).
	 * It is always drawn 1280 by 720 and scaled to the width it is given, so the stage, a
	 * thumbnail and the show are the same slide. `compact` is for a thumbnail: nothing in it
	 * takes a press, and a figure shows as its glyph.
	 *
	 * @example
	 * <Slide text={slide.text} data={slide.data} />
	 */
	let {
		text,
		data,
		compact = false,
		overflowing = $bindable()
	}: {
		text: string;
		data?: SlideData;
		compact?: boolean;
		/** True when more is written than the slide holds (what is beyond is cut off). */
		overflowing?: boolean;
	} = $props();

	const WIDTH = 1280;
	const HEIGHT = 720;
	let width = $state(0);
	let page = $state<HTMLElement | null>(null);

	const src = usePictureSrc();
	const blocks = $derived(parseSlide(text));
	const pictures = $derived(blocks.filter((block) => block.type === 'picture'));
	/** Pictures whose file did not come, by reference. */
	let missing = $state<Record<string, true>>({});
	const layout = $derived(slideLayout(blocks, data !== undefined));
	const title = $derived(slideTitle(text));

	$effect(() => {
		void blocks;
		void data;
		void width;
		overflowing = page ? page.scrollHeight > HEIGHT + 1 : false;
	});
</script>

{#snippet run(inline: Inline[])}
	{#each inline as part, i (i)}
		{#if part.href && !compact}
			<!-- An address someone wrote on the slide: it leads outside the app, on purpose. -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				href={part.href}
				target="_blank"
				rel="noreferrer noopener"
				class:bold={part.bold}
				class:italic={part.italic}>{part.text}</a
			>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{:else if part.code}
			<code>{part.text}</code>
		{:else}
			<span class:bold={part.bold} class:italic={part.italic} class:link={!!part.href}
				>{part.text}</span
			>
		{/if}
	{/each}
{/snippet}

<!-- A list's points. A numbered one carries the number written in front of it, not a count. -->
{#snippet points(items: ListItem[])}
	{#each items as item, i (i)}
		<li data-depth={item.depth} data-numbered={item.number !== undefined || undefined}>
			{#if item.number !== undefined}<span class="number">{item.number}.</span>{/if}<span
				>{@render run(item.inline)}</span
			>
		</li>
	{/each}
{/snippet}

<!-- What is written, block by block, and the table or chart under it. -->
{#snippet said()}
	{#each blocks as block, b (b)}
		{#if block.type === 'heading'}
			{#if block.level === 1}
				<h2 class="h1">{@render run(block.inline)}</h2>
			{:else if block.level === 2}
				<h3 class="h2">{@render run(block.inline)}</h3>
			{:else}
				<h4 class="h3">{@render run(block.inline)}</h4>
			{/if}
		{:else if block.type === 'paragraph'}
			<p>{@render run(block.inline)}</p>
		{:else if block.type === 'quote'}
			<blockquote>{@render run(block.inline)}</blockquote>
		{:else if block.type === 'code'}
			<pre><code>{block.text}</code></pre>
		{:else if block.type === 'list' && block.ordered}
			<ol>{@render points(block.items)}</ol>
		{:else if block.type === 'list'}
			<ul>{@render points(block.items)}</ul>
		{/if}
	{/each}
	{#if data}<Figure {data} {compact} label={title || m.slides_figure()} />{/if}
{/snippet}

<!-- The pictures, each whole, as large as the room they are given. -->
{#snippet gallery()}
	<div class="pictures" data-count={Math.min(pictures.length, 4)}>
		{#each pictures as { picture, alt }, i (i)}
			{@const address = src(picture.ref)}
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
		{/each}
	</div>
{/snippet}

<div
	class="fit"
	bind:clientWidth={width}
	inert={compact}
	aria-hidden={compact ? 'true' : undefined}
	data-overflowing={overflowing || undefined}
>
	<div
		bind:this={page}
		class="slide"
		data-layout={layout}
		style:transform="scale({width / WIDTH})"
		style:visibility={width > 0 ? 'visible' : 'hidden'}
	>
		{#if layout === 'empty'}
			<!-- empty: nothing written on it yet -->
			<p class="ghost">{m.slides_slide_empty()}</p>
		{:else}
			{#if layout === 'beside'}<div class="words">{@render said()}</div>
			{:else if layout !== 'picture'}{@render said()}{/if}
			{#if pictures.length > 0}{@render gallery()}{/if}
		{/if}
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
		/* A word longer than the slide is wide breaks instead of leaving it. */
		overflow-wrap: anywhere;
	}
	/* Every block keeps its own height. (Their margins are set block by block below: a rule here
	   would outweigh those and leave the blocks touching.) */
	.slide > :global(*) {
		flex: none;
	}
	/* The room under the last block is the slide's own edge, not the block's. */
	.slide > :global(:last-child) {
		margin-bottom: 0;
	}
	/* A figure takes the room the words leave, and never less than a chart needs: with more
	   words than that, the slide is too full (and says so) instead of the chart lying over them. */
	.slide > :global(.figure) {
		flex: 1 1 0;
		min-height: 220px;
	}
	.h1 {
		margin: 0 0 32px;
		font-size: 54px;
		font-weight: 600;
		letter-spacing: -0.035em;
		line-height: 1.1;
		text-wrap: balance;
	}
	.h2 {
		margin: 8px 0 16px;
		font-size: 38px;
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.2;
	}
	.h3 {
		margin: 8px 0 10px;
		color: var(--cream-ink2);
		font-size: 26px;
		font-weight: 600;
		line-height: 1.3;
	}
	p {
		margin: 0 0 18px;
		max-width: 60ch;
	}
	ul,
	ol {
		display: flex;
		flex-direction: column;
		gap: 14px;
		margin: 0 0 18px;
		padding: 0;
		list-style: none;
	}
	li {
		position: relative;
		padding-left: 40px;
	}
	/* A point's mark: a small quiet block, the same at every size; a number where it is numbered. */
	li:not([data-numbered])::before {
		content: '';
		position: absolute;
		left: 6px;
		top: 0.56em;
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--cream-ink3);
	}
	/* The number as written, in a column as wide as it needs (40px for one or two digits). */
	li[data-numbered] {
		display: grid;
		grid-template-columns: minmax(40px, max-content) minmax(0, 1fr);
		padding-left: 0;
	}
	.number {
		padding-right: 10px;
		color: var(--cream-ink3);
		font-variant-numeric: tabular-nums;
	}
	li[data-depth='1'] {
		margin-left: 40px;
		color: var(--cream-ink2);
		font-size: 26px;
	}
	li[data-depth='2'] {
		margin-left: 80px;
		color: var(--cream-ink2);
		font-size: 24px;
	}
	blockquote {
		margin: 0 0 18px;
		font-size: 44px;
		font-weight: 600;
		letter-spacing: -0.025em;
		line-height: 1.2;
	}
	pre {
		margin: 0 0 18px;
		padding: 20px 24px;
		border-radius: 16px;
		background: var(--cream-recess);
		overflow: hidden;
		/* A line longer than the slide is wide goes on in the next, so none of it is lost unseen. */
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	code {
		font-family: var(--font-mono);
		font-size: 0.8em;
	}
	:not(pre) > code {
		padding: 0.08em 0.3em;
		border-radius: 8px;
		background: var(--cream-recess);
	}
	.bold {
		font-weight: 600;
	}
	.italic {
		font-style: italic;
	}
	a,
	.link {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--cream-ink3);
		text-underline-offset: 0.16em;
	}
	/* An empty slide says so in its middle. */
	.slide[data-layout='empty'] {
		justify-content: center;
	}
	.ghost {
		margin: 0;
		color: var(--cream-ink3);
		font-size: 34px;
	}

	/* A title slide: the heading alone, large, a line under it. */
	.slide[data-layout='title'] {
		justify-content: safe center;
	}
	.slide[data-layout='title'] .h1 {
		margin: 0;
		font-size: 88px;
		letter-spacing: -0.045em;
		line-height: 1.02;
	}
	.slide[data-layout='title'] .h2 {
		margin: 0;
		font-size: 60px;
	}
	.slide[data-layout='title'] p {
		margin: 28px 0 0;
		color: var(--cream-ink2);
		font-size: 34px;
		line-height: 1.3;
	}

	/* A statement: one thing said large, who said it under it. */
	/* `safe`: when more is written than fits, it starts at the top instead of losing its beginning. */
	.slide[data-layout='statement'] {
		justify-content: safe center;
	}
	.slide[data-layout='statement'] blockquote {
		margin: 0;
		font-size: 62px;
		letter-spacing: -0.035em;
		line-height: 1.12;
		text-wrap: balance;
	}
	.slide[data-layout='statement'] p {
		margin: 32px 0 0;
		color: var(--cream-ink2);
		font-size: 28px;
	}

	/* Pictures: each whole and as large as its room. Alone they have the whole slide; under a
	   heading what it leaves; beside words the right half. */
	.pictures {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		gap: 24px;
		min-width: 0;
		min-height: 0;
	}
	.pictures[data-count='4'] {
		grid-auto-flow: row;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: none;
		grid-auto-rows: minmax(0, 1fr);
	}
	.pictures img {
		width: 100%;
		height: 100%;
		min-height: 0;
		object-fit: contain;
	}
	.missing {
		display: grid;
		place-items: center;
		margin: 0;
		padding: 24px;
		max-width: none;
		border-radius: 24px;
		background: var(--cream-recess);
		color: var(--cream-ink2);
		font-size: 26px;
		text-align: center;
	}
	.slide[data-layout='picture'] {
		padding: 0;
	}
	.slide[data-layout='picture'] .pictures,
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
	.words {
		display: flex;
		flex-direction: column;
		justify-content: safe center;
		min-height: 0;
	}
	.words > :global(*) {
		flex: none;
	}
	.words > :global(:last-child) {
		margin-bottom: 0;
	}
	.words > :global(.figure) {
		flex: 1 1 0;
		min-height: 220px;
	}
	.slide[data-layout='beside'] blockquote {
		font-size: 40px;
	}
	/* Two pictures beside words stand one over the other. */
	.slide[data-layout='beside'] .pictures:not([data-count='4']) {
		grid-auto-flow: row;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: none;
		grid-auto-rows: minmax(0, 1fr);
	}
</style>
