<script lang="ts">
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import ClockCounterClockwise from 'phosphor-svelte/lib/ClockCounterClockwise';
	import Info from 'phosphor-svelte/lib/Info';
	import ToolHint from '#lib/components/tool-hint.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import type { ActionIcon } from '#lib/screen-actions.ts';
	import { usePlace } from '../place.svelte.js';
	import { offerActions } from '../screen-actions.svelte.js';
	import { useSidePanel, type PanelView } from '../side-panel.svelte.js';

	/**
	 * The tile's keys in its bar, the only ones there: Comments, History and Info. Each opens the
	 * panel beside the tile with that view, and closes it when it shows it already. Everything
	 * else one does with the tile as a whole is in the tile menu (a right-click on its name,
	 * its row or its tab). Quick find (⌘K) lists the three too, after the kind's own keys.
	 */
	const place = usePlace();
	const panel = useSidePanel();
	// How many threads wait: the tile's own count, kept by every write of a comment. The key is
	// a glyph like the other two; the count is in its name, for whoever hears it.
	const open = $derived(place.filed?.openNotes ?? 0);
	const commentsLabel = $derived(
		open === 0
			? m.notes_label()
			: `${m.notes_label()}: ${open === 1 ? m.notes_open_one() : m.notes_open_other({ count: open })}`
	);
	const keys = $derived<{ view: PanelView; label: string; hint: string; icon: ActionIcon }[]>([
		{ view: 'comments', label: commentsLabel, hint: m.notes_label(), icon: ChatCircleText },
		{
			view: 'history',
			label: m.history_title(),
			hint: m.history_title(),
			icon: ClockCounterClockwise
		},
		{ view: 'info', label: m.panel_info(), hint: m.panel_info(), icon: Info }
	]);
	offerActions({
		order: 1,
		heading: () => place.filed?.title ?? '',
		actions: () =>
			place.filed && panel
				? keys.map((key) => ({
						id: key.view,
						label: key.hint,
						icon: key.icon,
						run: () => panel.toggle(key.view)
					}))
				: []
	});
</script>

{#if place.filed && panel}
	{#each keys as key (key.view)}
		<ToolHint label={key.hint} side="top">
			{#snippet control(props)}
				<Button
					{...props}
					variant="quiet"
					size="icon-sm"
					class="aria-pressed:bg-cream-strong"
					aria-label={key.label}
					aria-pressed={panel.view === key.view}
					aria-controls={panel.open ? 'side-panel' : undefined}
					onclick={() => panel.toggle(key.view)}
				>
					<key.icon aria-hidden="true" />
				</Button>
			{/snippet}
		</ToolHint>
	{/each}
{/if}
