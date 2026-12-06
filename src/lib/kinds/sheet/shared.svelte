<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Table from 'phosphor-svelte/lib/Table';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { SharedViewProps } from '../shared-views.js';
	import { csvFile } from './file.js';
	import SheetGrid from './grid.svelte';
	import { ReadingEditor } from './reading.js';
	import { sheetSync } from './sync-rules.js';

	/** A sheet's copy: the grid, to look around in and to copy from. */
	let { title, records, offer }: SharedViewProps = $props();

	const editor = new ReadingEditor({ locale: () => getLocale() });
	editor.loadDocument(
		untrack(() => records).flatMap(({ id, json }) => sheetSync.read(json, id) ?? []),
		'remote'
	);
	onMount(() =>
		offer?.([
			{
				id: 'csv',
				label: m.sheet_download_csv(),
				icon: Table,
				run: () =>
					downloadFile(`${fileName(title, 'sheet')}.csv`, csvFile(editor.sheet), 'text/csv')
			}
		])
	);

	/**
	 * The grid keeps the focus in a field of its own, for what is typed. Nothing is typed here: no
	 * text goes in. The field is not `readonly`, because then the browser copies nothing from it.
	 */
	const noTyping = (node: HTMLElement) => {
		const refuse = (event: Event) => event.preventDefault();
		node.addEventListener('beforeinput', refuse, true);
		for (const field of node.querySelectorAll('input')) field.setAttribute('aria-readonly', 'true');
		return () => node.removeEventListener('beforeinput', refuse, true);
	};
</script>

<div class="sheet" {@attach noTyping}><SheetGrid {editor} autofocus={false} /></div>

<style>
	.sheet {
		position: absolute;
		inset: 0;
		display: flex;
	}
</style>
