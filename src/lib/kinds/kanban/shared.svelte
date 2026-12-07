<script lang="ts">
	import { untrack } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { Empty, EmptyHeader, EmptyTitle } from '#lib/registry/ui/empty/index.js';
	import type { SharedViewProps } from '../shared-views.js';
	import Board from './board.svelte';
	import { ReadingEditor } from './reading.js';
	import { readBoard } from './sync-rules.js';

	/** A kanban's copy: the board, to look at. Its columns fold and open; nothing else changes. */
	let { title, records }: SharedViewProps = $props();

	const editor = new ReadingEditor({ records: readBoard(untrack(() => records)) });
</script>

{#snippet empty()}
	<!-- empty: the copy of a kanban without a column says so -->
	<Empty class="py-12">
		<EmptyHeader><EmptyTitle>{m.kanban_empty_title()}</EmptyTitle></EmptyHeader>
	</Empty>
{/snippet}

<!-- data: the columns and their cards, to read -->
<div class="kanban"><Board {editor} label={title} {empty} /></div>

<style>
	.kanban {
		position: absolute;
		inset: 0;
		display: flex;
	}
</style>
