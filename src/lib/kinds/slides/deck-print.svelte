<script lang="ts">
	import { tick } from 'svelte';
	import { inlineFaces } from '#lib/inline-fonts.js';
	import type { SlideRecord } from './model.js';
	import Slide from './slide.svelte';

	/**
	 * The deck on paper, or as a PDF from the browser's print dialog: one slide a page, at the
	 * slide's own size, in light whatever the screen shows. While it prints, every slide is drawn
	 * once more in a layer of its own under <body> (the app's columns clip what is inside them).
	 */
	let { slides }: { slides: SlideRecord[] } = $props();

	let printing = $state(false);
	const PAGE_RULE = 'print-slides-page';

	export async function print() {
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
		// Its pictures too, or their places print empty.
		await Promise.all(
			[...document.querySelectorAll<HTMLImageElement>('.print-layer img')].map((img) =>
				img.decode().catch(() => undefined)
			)
		);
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

{#if printing}
	<!-- The deck for the printer: every slide, one a page, in light. Not seen on the screen. -->
	<div class="print-layer" data-theme="light" aria-hidden="true" {@attach underBody}>
		{#each slides as one (one.id)}
			<div class="print-page"><Slide text={one.text} data={one.data} /></div>
		{/each}
	</div>
{/if}

<style>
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
</style>
