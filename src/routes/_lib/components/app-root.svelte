<script lang="ts">
	import { onMount } from 'svelte';
	import { setupAuth, setupConvex, useAuth } from 'convex-svelte';
	import { convexUrl } from '#lib/convex-url.js';
	import { provideAccount } from '#lib/account.svelte.js';
	import { installFocusModality } from '#lib/focus-modality.js';
	import type { Snippet } from 'svelte';
	import type { Viewer } from '#lib/viewer.js';
	import { updates } from '../updates.svelte.js';
	import { startWelcome } from '../welcome.js';
	import DesktopWindow from '../../desktop/_lib/desktop-window.svelte';
	import AppWindow from './app-window.svelte';
	import ReportDialog from './report-dialog.svelte';

	/**
	 * The app around every page of it: the live data, the account, the keys, and the window
	 * (or, signed out, the plain landing). At the desktop window's own address the window is
	 * the desktop one: the rail and a row of tabs, with a page of the app in each tab.
	 */
	let {
		data,
		desktop = false,
		children
	}: {
		data: { viewer: Viewer; invites: boolean; embedded: boolean };
		/** This is the desktop window's own page (src/routes/desktop). */
		desktop?: boolean;
		children: Snippet;
	} = $props();

	// Live data from Convex. With Kinde on, its client sends the session's ID token (/api/token);
	// in local dev it sends none and Convex acts as DEV_USER_ID (convex/lib/auth.ts).
	const client = setupConvex(convexUrl());
	// The viewer is fixed for this page load: signing in or out is a full navigation.
	// svelte-ignore state_referenced_locally
	const viewer = data.viewer;
	const account = provideAccount(viewer.kind !== 'signed-out', startWelcome);

	if (viewer.kind === 'signed-in') {
		setupAuth(() => ({
			isLoading: false,
			isAuthenticated: true,
			fetchAccessToken: async ({ forceRefreshToken }) => {
				const res = await fetch(forceRefreshToken ? '/api/token?refresh' : '/api/token');
				if (!res.ok) return null;
				return ((await res.json()) as { token: string | null }).token;
			}
		}));
		const auth = useAuth();
		// Set the account up once Convex has accepted the token.
		$effect(() => {
			if (auth.isAuthenticated && account.state.status === 'loading') void account.ensure(client);
		});
	}

	onMount(() => {
		// Focus rings for the keyboard only, also when a script moves focus.
		installFocusModality();
		if (viewer.kind === 'dev') void account.ensure(client);
		// Whether a newer version is out (a copy somebody downloaded asks, while the person lets it).
		if (viewer.kind !== 'signed-out') updates.load();
	});
</script>

{#if viewer.kind === 'signed-out'}
	<!-- Signed out: the landing (and any error page), no window around it. -->
	<div class="min-h-dvh bg-ground text-cream-ink">
		<main class="mx-auto flex w-full max-w-[46.5rem] flex-col px-6 pt-6 pb-16">
			{@render children()}
		</main>
	</div>
{:else if desktop}
	<DesktopWindow {viewer}>{@render children()}</DesktopWindow>
{:else}
	<AppWindow {viewer} invites={data.invites} embedded={data.embedded}
		>{@render children()}</AppWindow
	>
{/if}
<!-- „Report a problem“ opens over whichever of the three it was asked from (⌘K, Settings, the
     page that says something failed, which a signed-out person can meet too). -->
<ReportDialog />
