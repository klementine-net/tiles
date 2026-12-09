<script lang="ts">
	import { Copier } from '#lib/clipboard.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';

	/**
	 * „Copy prompt“ among an empty tile's keys: it copies what to say to an agent about the tile.
	 * The prompt names the tile by its id, which is nothing a person reads, so it is not on the
	 * screen. Only where the browser refuses the clipboard does it come to stand there, above the
	 * keys, to be selected and copied by hand. It belongs in an EmptyContent, where the prompt
	 * and the line about it take rows of their own.
	 *
	 * @example
	 * <EmptyContent><PromptKey words={m.slides_empty_words({ title, id })} /></EmptyContent>
	 */
	let {
		words,
		describedby
	}: {
		/** The prompt the key copies. */
		words: string;
		/** The id of the words that say what the prompt is for. */
		describedby?: string;
	} = $props();

	const copier = new Copier();
</script>

{#if copier.failed}
	<!-- the clipboard refused: the prompt itself, one click selects all of it -->
	<p
		class="order-first w-full rounded-sm bg-cream-recess p-3 text-body wrap-anywhere text-cream-ink select-all"
	>
		{words}
	</p>
	<p role="alert" class="order-first w-full text-caption text-danger-ink">{m.copy_failed()}</p>
{/if}
<Button
	size="sm"
	variant="secondary"
	aria-describedby={describedby}
	onclick={() => copier.copy(words)}
>
	{copier.copied ? m.action_copied() : m.action_copy_prompt()}
</Button>
