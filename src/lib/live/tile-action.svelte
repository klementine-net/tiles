<script lang="ts">
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuTrigger
	} from '#lib/registry/ui/dropdown-menu/index.js';
	import ToolHint from '../components/tool-hint.svelte';
	import { usePlace } from '../place.svelte.js';
	import { offerActions } from '../screen-actions.svelte.js';
	import type { ActionIcon, ActionWay } from '../screen-actions.ts';

	/**
	 * One thing a tile's screen does with the tile beyond the tile menu (sharing it by link, in
	 * the bar; a kind's own key): its key, and, for as long as that key is on the screen, the
	 * same action in Quick find (⌘K). A kind with no row of tools of its own puts its own keys
	 * into the frame's `actions`, a row at the top. With `ways` the key opens a menu of them.
	 *
	 * The key is its glyph alone, at every width. Its name is the hint under it and what a
	 * screen reader says; the glyph also stands before the action in Quick find.
	 *
	 * @example
	 * <TileAction id="share" label={m.share()} icon={ShareNetwork}
	 *   onselect={() => (open = true)} takesFocus />
	 */
	let {
		ref = $bindable(null),
		id,
		label,
		icon: Icon,
		weight,
		onselect,
		ways,
		disabled = false,
		takesFocus = false,
		side = 'bottom'
	}: {
		/** The key (to hand the focus back to it). */
		ref?: HTMLButtonElement | null;
		/** Stable among the tile's actions. */
		id: string;
		label: string;
		icon: ActionIcon;
		/** The glyph's weight on the key, where it shows (a filled Play). */
		weight?: 'regular' | 'fill';
		/** Does it; left out with `ways`. */
		onselect?: () => void;
		ways?: ActionWay[];
		disabled?: boolean;
		/** It opens something that takes the focus itself (the show, an editor). */
		takesFocus?: boolean;
		/** Where its hint and its menu open: under a row at the top, over the bar at the foot. */
		side?: 'top' | 'bottom';
	} = $props();

	const place = usePlace();
	offerActions({
		heading: () => place.filed?.title ?? '',
		actions: () => [{ id, label, icon: Icon, run: onselect, ways, disabled, takesFocus }]
	});
</script>

{#if ways}
	<DropdownMenu>
		<!-- one key, two jobs: the hint names it, a press opens its menu -->
		<ToolHint {label} {side}>
			{#snippet control(hint)}
				<DropdownMenuTrigger {...hint}>
					{#snippet child({ props })}
						<Button
							{...props}
							bind:ref
							size="icon-sm"
							variant="quiet"
							aria-label={label}
							{disabled}
						>
							<Icon aria-hidden="true" {weight} />
						</Button>
					{/snippet}
				</DropdownMenuTrigger>
			{/snippet}
		</ToolHint>
		<DropdownMenuContent {side} align="start">
			{#each ways as way (way.id)}
				<DropdownMenuItem onSelect={way.run} disabled={way.disabled}>
					{#if way.icon}<way.icon aria-hidden="true" />{/if}{way.label}
				</DropdownMenuItem>
			{/each}
		</DropdownMenuContent>
	</DropdownMenu>
{:else}
	<ToolHint {label} {side}>
		{#snippet control(hint)}
			<Button
				{...hint}
				bind:ref
				size="icon-sm"
				variant="quiet"
				aria-label={label}
				{disabled}
				onclick={onselect}
			>
				<Icon aria-hidden="true" {weight} />
			</Button>
		{/snippet}
	</ToolHint>
{/if}
