<script lang="ts">
	import { page } from '$app/state';
	import LinkBreak from 'phosphor-svelte/lib/LinkBreak';
	import LoadError from '#lib/components/load-error.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { SHARE_DAYS } from '#lib/share/service.js';
	import SiteFoot from '../components/site-foot.svelte';

	// A link whose copy is gone, one that never was, and any other address say the same: nobody
	// can find out which links exist.
	const missing = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{missing ? m.shared_gone_title() : m.shared_broken_title()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="flex min-h-dvh flex-col">
	<main class="flex flex-1 flex-col justify-center px-5">
		{#if missing}
			<Empty role="status">
				<EmptyHeader>
					<EmptyMedia variant="icon" tint="cream"><LinkBreak aria-hidden="true" /></EmptyMedia>
					<EmptyTitle>{m.shared_gone_title()}</EmptyTitle>
					<EmptyDescription>{m.shared_gone_body({ days: SHARE_DAYS })}</EmptyDescription>
				</EmptyHeader>
			</Empty>
		{:else}
			<LoadError title={m.shared_broken_title()} description={m.shared_broken_body()} />
		{/if}
	</main>
	<SiteFoot />
</div>
