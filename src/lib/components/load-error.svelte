<script lang="ts">
	import type { Snippet } from 'svelte';
	import CloudSlash from 'phosphor-svelte/lib/CloudSlash';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * Something could not be loaded: say so, say what to do, offer the way out (a reload, or the
	 * caller's own retry). The Empty part with `role="alert"`: a failed load is not the person's
	 * fault, so no red and no frame.
	 */
	let {
		title,
		description = m.error_load_description(),
		action
	}: {
		title: string;
		description?: string;
		/** Replaces the Reload key (a retry in place). */
		action?: Snippet;
	} = $props();
</script>

<Empty role="alert" class="py-12">
	<EmptyHeader>
		<EmptyMedia variant="icon" tint="sky"><CloudSlash aria-hidden="true" /></EmptyMedia>
		<EmptyTitle>{title}</EmptyTitle>
		<EmptyDescription>{description}</EmptyDescription>
	</EmptyHeader>
	<EmptyContent>
		{#if action}
			{@render action()}
		{:else}
			<Button variant="secondary" size="sm" onclick={() => location.reload()}
				>{m.error_reload()}</Button
			>
		{/if}
	</EmptyContent>
</Empty>
