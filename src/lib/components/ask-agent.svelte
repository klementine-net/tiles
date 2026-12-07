<script lang="ts">
	import { Copier } from '#lib/clipboard.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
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
	 * An empty tile that an agent fills (a dashboard, a page) or may fill (a kanban): it says what
	 * the tile is for and has one key that copies the prompt for the agent, since nothing can be
	 * pushed to an agent. The prompt names the tile by its id, so the agent fills this one and
	 * makes no other. An id is nothing a person reads, so the prompt is not on the screen; it
	 * comes to stand there only when the browser refuses the clipboard, to be selected and copied
	 * by hand.
	 *
	 * @example
	 * <AskAgent icon={ChartBar} title="Ask your agent to fill this dashboard" {description} {words} />
	 */
	let {
		icon: Icon,
		title,
		description,
		words
	}: {
		icon: ActionIcon;
		title: string;
		/** What the tile is for, and what to do with the prompt. */
		description: string;
		/** The prompt the key copies for the agent. */
		words: string;
	} = $props();

	const id = $props.id();
	const copier = new Copier();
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
		{#if copier.failed}
			<!-- the clipboard refused: the prompt itself, one click selects all of it -->
			<p class="w-full rounded-sm bg-cream-sunk p-3 text-body wrap-anywhere select-all">{words}</p>
			<p role="alert" class="w-full text-caption text-danger-ink">{m.copy_failed()}</p>
		{/if}
		<Button
			size="sm"
			variant="secondary"
			aria-describedby="{id}-what"
			onclick={() => copier.copy(words)}
		>
			{copier.copied ? m.action_copied() : m.ask_agent_copy()}
		</Button>
	</EmptyContent>
</Empty>
