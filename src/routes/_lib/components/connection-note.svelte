<script lang="ts">
	import { onMount } from 'svelte';
	import { useConvexClient } from 'convex-svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { toast, toaster } from '#lib/registry/ui/toast/index.js';

	/**
	 * Says when the connection to the server is lost, as a toast that stays until it is back
	 * (the app speaking: butter), and that it is back once it is. Exactly one of:
	 * - connected, or still connecting for the first time: nothing;
	 * - lost for more than a moment after having been connected: „No connection“, saying that
	 *   what changes meanwhile goes out once it is back;
	 * - never connected after a while: „Can't reach Tiles“.
	 * Renders nothing itself: the Toaster shows it.
	 */
	const client = useConvexClient();
	/** How long a loss may last before it is said: a blink of the network is not news. */
	const GRACE_MS = 2500;
	/** How long the first connection may take before it is said that it does not come. */
	const FIRST_MS = 10_000;

	onMount(() => {
		let shown: number | undefined;
		let wait: ReturnType<typeof setTimeout> | undefined;

		const say = (title: string) => {
			if (shown !== undefined) toaster.dismiss(shown);
			shown = toast({ title, variant: 'butter', duration: null });
		};
		const settle = (connected: boolean, everConnected: boolean) => {
			clearTimeout(wait);
			if (connected) {
				if (shown !== undefined) {
					toaster.dismiss(shown);
					shown = undefined;
					toast({ title: m.connection_back(), variant: 'sky' });
				}
				return;
			}
			wait = setTimeout(
				() => say(everConnected ? m.connection_lost() : m.connection_never()),
				everConnected ? GRACE_MS : FIRST_MS
			);
		};

		const first = client.connectionState();
		settle(first.isWebSocketConnected, first.hasEverConnected);
		let last = first.isWebSocketConnected;
		const stop = client.subscribeToConnectionState((state) => {
			if (state.isWebSocketConnected === last) return;
			last = state.isWebSocketConnected;
			settle(state.isWebSocketConnected, state.hasEverConnected);
		});
		return () => {
			stop();
			clearTimeout(wait);
			if (shown !== undefined) toaster.dismiss(shown);
		};
	});
</script>
