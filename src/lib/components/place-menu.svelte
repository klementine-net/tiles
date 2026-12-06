<script lang="ts">
	import { goto } from '$app/navigation';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import Info from 'phosphor-svelte/lib/Info';
	import ArtifactMenu from '#lib/components/artifact-menu.svelte';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { usePlace } from '../place.svelte.js';
	import { offerActions } from '../screen-actions.svelte.js';
	import { useSidePanel } from '../side-panel.svelte.js';

	/**
	 * The tile's own keys in its bar: Comments and Info (each opens and closes the panel beside
	 * it; Comments says how many are open) and its menu (the same one its row has). Once it is in the trash this page has nothing to show, so it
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
	// How many threads wait: the tile's own count, kept by every write of a comment. It comes
	// with the tile's place, which does not change while someone writes in the tile.
	const open = $derived(place.filed?.openNotes ?? 0);
	const commentsLabel = $derived(
		open === 0
			? m.notes_label()
			: `${m.notes_label()}: ${open === 1 ? m.notes_open_one() : m.notes_open_other({ count: open })}`
	);
	offerActions({
		order: 1,
		heading: () => place.filed?.title ?? '',
		actions: () =>
			place.filed && panel
				? [
						{
							id: 'comments',
							label: m.notes_label(),
							icon: ChatCircleText,
							run: () => panel.toggle('comments')
						},
						{ id: 'info', label: m.panel_info(), icon: Info, run: () => panel.toggle('info') }
					]
				: []
	});
</script>

{#if place.filed}
	{#if panel}
		<ToolHint label={m.notes_label()} side="top">
			{#snippet control(props)}
				<Button
					{...props}
					variant="quiet"
					size={open > 0 ? 'xs' : 'icon-sm'}
					class="aria-pressed:bg-cream-strong"
					aria-label={commentsLabel}
					aria-pressed={panel.view === 'comments'}
					aria-controls={panel.open ? 'side-panel' : undefined}
					onclick={() => panel.toggle('comments')}
				>
					<ChatCircleText aria-hidden="true" />{#if open > 0}<span class="tabular-nums">{open}</span
						>{/if}
				</Button>
			{/snippet}
		</ToolHint>
		<ToolHint label={m.panel_info()} side="top">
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
