<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import AppRoot from './_lib/components/app-root.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<!-- At its own address the app's window is the desktop one (the rail, tabs, a page per tab). -->
<AppRoot {data} desktop={page.route.id === '/desktop'}>{@render children()}</AppRoot>
