<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';

	/**
	 * A list screen's heading (Home's greeting, a project's name, the Trash): one centred line
	 * at the top of the column, standing by itself, with more room under it than there is
	 * between the sections that follow. It is the screen's `h1`; nothing stands above it, and no
	 * line under it. `loading`: the name is on its way; a placeholder holds its room. `lead`:
	 * what stands before the line, in its line (Home's greeting has Klementine's face there);
	 * it is not part of the heading's words. Beside a lead the heading's lines begin at it,
	 * so two lines read as said by it; the two together are centred.
	 *
	 * @example
	 * <PageTitle>{project.name}</PageTitle>
	 */
	let {
		loading = false,
		lead,
		children
	}: { loading?: boolean; lead?: Snippet; children?: Snippet } = $props();
</script>

{#if loading}
	<div class="title" aria-hidden="true"><Skeleton class="mx-auto h-9 w-56 max-w-full" /></div>
{:else}
	<div class="title">
		{#if lead}<span class="lead">{@render lead()}</span>{/if}
		<h1 class="text-display">{@render children?.()}</h1>
	</div>
{/if}

<style>
	.title {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 44px 0 48px;
	}
	h1 {
		margin: 0;
		min-width: 0;
		text-align: center;
		text-wrap: balance;
		/* A long name without a space breaks instead of pushing the column wider. */
		overflow-wrap: anywhere;
	}
	.lead {
		display: flex;
		flex: none;
	}
	.lead + h1 {
		text-align: start;
	}
	/* A phone's width has no room for a line beside what leads it: the lead stands above the
	   heading, in the middle, and the lines are centred under it. */
	@media (max-width: 560px) {
		.title {
			flex-direction: column;
			gap: 12px;
		}
		.lead + h1 {
			text-align: center;
		}
	}
</style>
