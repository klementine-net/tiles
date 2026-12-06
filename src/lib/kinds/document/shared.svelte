<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Printer from 'phosphor-svelte/lib/Printer';
	import { m } from '#lib/paraglide/messages.js';
	import { Editor, EditorContent } from '#lib/registry/ui/editor/index.js';
	import type { ActionWay } from '#lib/screen-actions.js';
	import type { SharedViewProps } from '../shared-views.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import './picture.css';
	import { pictureNode } from './picture-node.js';
	import { pictureWords } from './picture-words.js';
	import { blocksToProse } from './prose.js';
	import { placedBlocks } from './records.js';
	import { documentSync } from './sync-rules.js';

	/** A document's copy: the paper, to read. */
	let { title, records, offer }: SharedViewProps = $props();

	const extensions = [pictureNode({ src: usePictureSrc(), words: pictureWords() })];
	const value = blocksToProse(
		placedBlocks(
			untrack(() => records).flatMap(({ id, json }) => documentSync.read(json, id) ?? [])
		)
	);
	const pdf: ActionWay = {
		id: 'pdf',
		label: m.slides_download_pdf(),
		icon: Printer,
		run: () => window.print()
	};
	onMount(() => offer?.([pdf]));
</script>

<article class="paper">
	<h1>{title}</h1>
	<Editor {value} {extensions} readonly><EditorContent aria-label={m.doc_writer_label()} /></Editor>
</article>

<style>
	.paper {
		width: min(100%, 39.5rem);
		margin: 0 auto;
		padding: 32px 0 64px;
	}
	h1 {
		margin: 0 0 28px;
		font-weight: 600;
		font-size: 2rem;
		letter-spacing: -0.04em;
		line-height: 1.1;
		/* A title without a space (a long compound, an address) breaks instead of leaving the paper. */
		overflow-wrap: anywhere;
	}
	@media print {
		.paper {
			width: auto;
			padding: 0;
		}
	}
</style>
