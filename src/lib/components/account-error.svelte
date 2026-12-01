<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { useAccount } from '#lib/account.svelte.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';

	let { code }: { code: string | undefined } = $props();

	const account = useAccount();
	const client = useConvexClient();
</script>

<!-- Setting the account up failed: say why, and try again in place. -->
<LoadError title={m.account_error_title()} description={errorText(code)}>
	{#snippet action()}
		<Button variant="secondary" size="sm" onclick={() => account.ensure(client)}
			>{m.action_retry()}</Button
		>
	{/snippet}
</LoadError>
