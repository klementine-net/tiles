<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Printer from 'phosphor-svelte/lib/Printer';
	import { provideStillTables } from '#lib/live/still-tables.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { SharedViewProps } from '../shared-views.js';
	import DeckPrint from './deck-print.svelte';
	import { slideTitle } from './markdown.js';
	import { inOrder } from './model.js';
	import Slide from './slide.svelte';
	import { slidesSync } from './sync-rules.js';

	/** A deck's copy: its slides one under the other, read by scrolling. */
	let { records, offer }: SharedViewProps = $props();

	provideStillTables();
	const slides = inOrder(
		untrack(() => records).flatMap(({ id, json }) => slidesSync.read(json, id) ?? [])
	);
	const nameOf = (text: string, n: number) => {
		const words = slideTitle(text);
		return words ? m.slides_slide_n_title({ n, title: words }) : m.slides_slide_n({ n });
	};

	let printer = $state<{ print(): Promise<void> } | null>(null);
	onMount(() =>
		offer?.([
			{
				id: 'pdf',
				label: m.slides_download_pdf(),
				icon: Printer,
				run: () => void printer?.print()
			}
		])
	);
</script>

<ol>
	{#each slides as slide, i (slide.id)}
		<li aria-label={nameOf(slide.text, i + 1)}><Slide text={slide.text} data={slide.data} /></li>
	{/each}
</ol>

<DeckPrint bind:this={printer} {slides} />

<style>
	ol {
		display: flex;
		flex-direction: column;
		gap: 16px;
		width: min(100%, 60rem);
		margin: 0 auto;
		padding: 16px 0 48px;
		list-style: none;
	}
	li {
		border-radius: 16px;
		box-shadow: var(--shadow-line);
		overflow: hidden;
	}
	@media (width < 40rem) {
		li {
			border-radius: 10px;
		}
	}
</style>
