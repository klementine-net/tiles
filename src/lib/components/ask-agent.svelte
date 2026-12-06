<script lang="ts">
	import CopyBlock from '#lib/components/copy-block.svelte';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import type { ActionIcon } from '#lib/screen-actions.js';

	/**
	 * An empty tile of a kind an agent fills (a dashboard, a page): it says so, and gives the line
	 * to tell the agent, with its Copy key, since nothing can be pushed to an agent. The kind's
	 * line names the tile by its id, so the agent fills this one and makes no other.
	 */
	let {
		icon: Icon,
		title,
		description,
		words
	}: {
		icon: ActionIcon;
		title: string;
		/** What will appear here, and that the line below is for the agent. */
		description: string;
		/** The line to copy for the agent. */
		words: string;
	} = $props();

	const id = $props.id();
</script>

<Empty class="py-16">
	<EmptyHeader>
		<EmptyMedia variant="icon" tint="cream"><Icon aria-hidden="true" /></EmptyMedia>
		<EmptyTitle>{title}</EmptyTitle>
		<EmptyDescription id="{id}-what">{description}</EmptyDescription>
	</EmptyHeader>
	<EmptyContent class="max-w-sm">
		<CopyBlock words text={words} describedby="{id}-what" class="w-full items-center" />
	</EmptyContent>
</Empty>
