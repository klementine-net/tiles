<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { SHARE_DAYS } from '#lib/share/service.js';
	import SiteFoot from '../../components/site-foot.svelte';

	const parts = [
		{ title: m.shared_how_open_title(), body: [m.shared_how_open_1(), m.shared_how_open_2()] },
		{
			title: m.shared_how_keep_title(),
			body: [
				m.shared_how_keep_1(),
				m.shared_how_keep_2(),
				m.shared_how_keep_cookie(),
				m.shared_how_keep_3({ days: SHARE_DAYS })
			]
		},
		{
			title: m.shared_how_page_title(),
			body: [m.shared_how_page_1(), m.shared_how_page_2()]
		},
		{ title: m.shared_how_not_title(), body: [m.shared_how_not_1(), m.shared_how_not_2()] },
		{ title: m.shared_how_cost_title(), body: [m.shared_how_cost_1()] }
	];
</script>

<svelte:head>
	<title>{m.shared_how()} · {m.shared_home_title()}</title>
</svelte:head>

<div class="flex min-h-dvh flex-col">
	<main class="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-5 pt-14 pb-12">
		<div class="flex flex-col gap-3">
			<a
				class="self-start text-caption text-cream-ink-2 no-underline hover:underline"
				href={resolve('/')}>‹ {m.shared_home_title()}</a
			>
			<h1 class="text-display">{m.shared_how()}</h1>
		</div>
		{#each parts as part (part.title)}
			<section class="flex flex-col gap-2">
				<h2 class="text-title font-semibold">{part.title}</h2>
				{#each part.body as line (line)}<p class="text-body text-cream-ink-2">{line}</p>{/each}
			</section>
		{/each}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- another site -->
		<a
			class="self-start text-body text-cream-ink underline decoration-cream-edge underline-offset-4"
			href="https://klementine.net/{getLocale() === 'de' ? 'de/' : ''}privacy"
			>{m.shared_privacy()}</a
		>
	</main>
	<SiteFoot />
</div>
