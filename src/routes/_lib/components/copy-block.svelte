<script lang="ts">
	import { Copier } from '#lib/clipboard.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';

	/**
	 * Text to take elsewhere with its Copy key: a command, in the code face, or with `words` a
	 * sentence to say to an agent, in the app's own. One click into the text selects all of it, so
	 * it can be copied by hand where the browser refuses.
	 * `describedby` names the words above it that say what it is; `key` is the Copy key.
	 */
	let {
		text,
		words = false,
		describedby,
		key = $bindable(null)
	}: {
		text: string;
		words?: boolean;
		describedby: string;
		key?: HTMLButtonElement | null;
	} = $props();

	const copier = new Copier();
</script>

<div class="flex flex-col items-start gap-1.5">
	<svelte:element
		this={words ? 'p' : 'code'}
		class={[
			'block w-full rounded-sm bg-cream-sunk p-3 wrap-anywhere whitespace-pre-wrap select-all',
			words ? 'text-body' : 'font-mono text-caption'
		]}>{text}</svelte:element
	>
	<Button
		bind:ref={key}
		size="sm"
		variant="secondary"
		aria-describedby={describedby}
		onclick={() => copier.copy(text)}
	>
		{copier.copied ? m.action_copied() : m.action_copy()}
	</Button>
	{#if copier.failed}
		<p role="alert" class="text-caption text-danger-ink">{m.copy_failed()}</p>
	{/if}
</div>
