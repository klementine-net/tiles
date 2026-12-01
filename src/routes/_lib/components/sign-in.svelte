<script lang="ts">
	import { resolve } from '$app/paths';
	import { buttonVariants } from '#lib/registry/ui/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
</script>

<!-- Signed out: what Tiles is, in two lines, and the way in. -->
<section class="flex flex-col items-start gap-4 pt-16">
	<span class="text-tab font-medium text-cream-ink-2">{m.brand()}</span>
	<h1 class="text-display">{m.signin_title()}</h1>
	<p class="max-w-prose text-body text-cream-ink-2">{m.signin_body()}</p>
	<div class="flex flex-wrap items-center gap-3">
		<a href={resolve('/auth/login')} class={buttonVariants({ variant: 'primary' })}
			>{m.signin_action()}</a
		>
		<!-- new here: register and get a workspace (an organisation) to invite a team into -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved; only the query is added -->
		<a href={`${resolve('/auth/login')}?signup`} class={buttonVariants({ variant: 'secondary' })}
			>{m.signin_create()}</a
		>
	</div>
	<p class="text-caption text-cream-ink-3">{m.signin_hint()}</p>
</section>
