<script lang="ts">
	import { goto } from '$app/navigation';
	import Info from 'phosphor-svelte/lib/Info';
	import ArtifactMenu from '#lib/components/artifact-menu.svelte';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { usePlace } from '../place.svelte.js';
	import { offerActions } from '../screen-actions.svelte.js';
	import { useSidePanel } from '../side-panel.svelte.js';

	/**
	 * The tile's own keys in its bar: Info (opens and closes the panel beside it) and its menu
	 * (the same one its row has). Once it is in the trash this page has nothing to show, so it
	 * leaves for where the back caret goes. Quick find (⌘K) lists both, after the kind's own keys.
	 */
	const place = usePlace();
	const panel = useSidePanel();
	// Where the back caret goes, as it was while the tile was still there: by the time the
	// trash has it, the page no longer knows its project.
	let back = '';
	$effect.pre(() => {
		if (place.filed) back = place.trail.at(-1)!.href;
	});
	offerActions({
		order: 1,
		heading: () => place.filed?.title ?? '',
		actions: () =>
			place.filed && panel
				? [{ id: 'info', label: m.panel_info(), icon: Info, run: () => panel.toggle('info') }]
				: []
	});
</script>

{#if place.filed}
	{#if panel}
		<ToolHint label={m.panel_info()}>
			{#snippet control(props)}
				<Button
					{...props}
					variant="quiet"
					size="icon-sm"
					class="aria-pressed:bg-cream-strong"
					aria-label={m.panel_info()}
					aria-pressed={panel.view === 'info'}
					aria-controls={panel.open ? 'side-panel' : undefined}
					onclick={() => panel.toggle('info')}><Info aria-hidden="true" /></Button
				>
			{/snippet}
		</ToolHint>
	{/if}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- the page builds `back` with resolve() -->
	<ArtifactMenu
		artifact={place.filed}
		workspaceId={place.filed.workspaceId}
		offered
		ontrashed={() => void goto(back || place.trail.at(-1)!.href)}
	/>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{/if}
