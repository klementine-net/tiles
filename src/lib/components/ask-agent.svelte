<script lang="ts">
	import type { Snippet } from 'svelte';
	import PromptKey from '#lib/components/prompt-key.svelte';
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
	 * An empty tile that an agent fills (a dashboard, a page) or may fill (a kanban, a deck): it
	 * says what the tile is for and has the key that copies the prompt for the agent
	 * (prompt-key.svelte), since nothing can be pushed to an agent. The prompt names the tile by
	 * its id, so the agent fills this one and makes no other. `children` is a person's own key to
	 * fill it, where the screen has no other (a deck's „Add slide“): it stands first.
	 *
	 * @example
	 * <AskAgent icon={ChartBar} title="Ask your agent to fill this dashboard" {description} {words} />
	 */
	let {
		icon: Icon,
		title,
		description,
		words,
		children
	}: {
		icon: ActionIcon;
		title: string;
		/** What the tile is for, and what to do with the prompt. */
		description: string;
		/** The prompt the key copies for the agent. */
		words: string;
		/** A person's own key, before the prompt's. */
		children?: Snippet;
	} = $props();

	const id = $props.id();
</script>

<!-- The Empty part keeps its words to 20rem, the measure of one short sentence. These are three
     sentences, so they get a reader's measure (32rem: three lines, not seven). -->
<Empty class="py-16">
	<EmptyHeader class="max-w-lg">
		<EmptyMedia variant="icon" tint="cream"><Icon aria-hidden="true" /></EmptyMedia>
		<EmptyTitle class="max-w-none">{title}</EmptyTitle>
		<EmptyDescription id="{id}-what" class="max-w-none">{description}</EmptyDescription>
	</EmptyHeader>
	<EmptyContent class="max-w-lg">
		{@render children?.()}
		<PromptKey {words} describedby="{id}-what" />
	</EmptyContent>
</Empty>
