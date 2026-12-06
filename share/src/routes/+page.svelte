<script lang="ts">
	import { resolve } from '$app/paths';
	import KlementineFace from '#lib/components/klementine-face.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { buttonVariants } from '#lib/registry/ui/button/index.js';
	import SiteFoot from '../components/site-foot.svelte';
</script>

<svelte:head>
	<title>{m.shared_home_title()}</title>
	<meta name="description" content={m.shared_home_body()} />
</svelte:head>

<!-- Someone who cut a link short, or wonders what this address is. -->
<div class="flex min-h-dvh flex-col">
	<main
		class="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-6 px-5 py-12 text-center"
	>
		<KlementineFace class="size-12" />
		<div class="flex flex-col gap-3">
			<h1 class="text-display text-balance">{m.shared_home_title()}</h1>
			<p class="text-body text-balance text-cream-ink-2">{m.shared_home_body()}</p>
		</div>
		<div class="flex flex-wrap justify-center gap-3">
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- another site -->
			<a class={buttonVariants({ variant: 'primary' })} href="https://klementine.net/tiles"
				>{m.shared_home_see()}</a
			>
			<a class={buttonVariants({})} href={resolve('/how')}>{m.shared_how()}</a>
		</div>
	</main>
	<SiteFoot />
</div>
