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
	 * One thing a kind lets a person do with a tile as a whole (Download, Share, Edit HTML):
	 * its key in the tile's bar, and, for as long as that key is on the screen, the same action
	 * in Quick find (⌘K). A kind puts these into the frame's `actions`. With `ways` the key
	 * opens a menu of them (a sheet's Download: its file, or CSV).
	 *
	 * In the bar the key is its glyph alone, at every width, as the keys beside it are
	 * (Comments, Info, the menu). Its name is the hint over it and what a screen reader says;
	 * the glyph also stands before the action in Quick find.
	 *
	 * @example
	 * <TileAction id="download" label={m.action_download()} icon={DownloadSimple}
	 *   onselect={download} disabled={!live.loaded} />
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
		takesFocus = false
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
		<ToolHint {label} side="top">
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
		<DropdownMenuContent side="top" align="end">
			{#each ways as way (way.id)}
				<DropdownMenuItem onSelect={way.run} disabled={way.disabled}>
					{#if way.icon}<way.icon aria-hidden="true" />{/if}{way.label}
				</DropdownMenuItem>
			{/each}
		</DropdownMenuContent>
	</DropdownMenu>
{:else}
	<ToolHint {label} side="top">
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
