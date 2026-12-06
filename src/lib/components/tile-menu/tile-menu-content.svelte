<script lang="ts">
	import { Portal } from 'bits-ui';
	import * as ContextParts from '#lib/registry/ui/context-menu/index.js';
	import * as DropdownParts from '#lib/registry/ui/dropdown-menu/index.js';
	import type { ScreenAction } from '#lib/screen-actions.ts';
	import type { TileActions } from './tile-actions.svelte.js';

	/**
	 * The tile menu's rows (tile-actions.svelte.ts), as the ⋯ key's menu or as the right-click
	 * menu: the same list on the same parts, which mirror each other. A row that opens something
	 * taking the focus (Rename's dialog) runs once the menu has closed, so the two never fight
	 * over the focus.
	 */
	let {
		tile,
		parts,
		side = 'bottom',
		align = 'end'
	}: {
		tile: TileActions;
		parts: 'dropdown' | 'context';
		/** Where the ⋯ key's menu opens (a right-click menu opens at the pointer). */
		side?: 'top' | 'bottom';
		align?: 'start' | 'end';
	} = $props();

	// The two menus' parts have the same names and the same props (registry, bits-ui).
	const P = $derived((parts === 'context' ? ContextParts : DropdownParts) as typeof DropdownParts);
	/** Chosen in the menu, to run once the menu has closed. */
	let next: ScreenAction | null = null;

	function choose(action: ScreenAction) {
		if (action.takesFocus) next = action;
		else action.run?.();
	}

	const actions = $derived(tile.actions);
	const safe = $derived(actions.filter((a) => !a.destructive));
	const destructive = $derived(actions.filter((a) => a.destructive));
</script>

<P.Content
	{...parts === 'dropdown' ? { side, align } : {}}
	onCloseAutoFocus={(event: Event) => {
		if (!next) return;
		event.preventDefault();
		const action = next;
		next = null;
		action.run?.();
	}}
>
	{#each safe as action (action.id)}
		{#if action.ways}
			<P.Sub>
				<P.SubTrigger disabled={action.disabled}>
					<action.icon aria-hidden="true" />{action.label}
				</P.SubTrigger>
				<!-- In the page's own layer: left inside the menu, the menu's surface (it clips, for
				     its fading edges) cuts the sub-menu off, and nothing of it shows. -->
				<Portal>
					<P.SubContent>
						{#if action.ways.some((way) => way.current !== undefined)}
							<!-- one of them holds now (the project it is filed in) -->
							<P.RadioGroup
								value={action.ways.find((way) => way.current)?.id ?? ''}
								onValueChange={(id: string) => action.ways?.find((way) => way.id === id)?.run()}
							>
								{#each action.ways as way (way.id)}
									<P.RadioItem value={way.id} disabled={way.disabled}>{way.label}</P.RadioItem>
								{/each}
							</P.RadioGroup>
						{:else}
							{#each action.ways as way (way.id)}
								<P.Item disabled={way.disabled} onSelect={way.run}>{way.label}</P.Item>
							{/each}
						{/if}
					</P.SubContent>
				</Portal>
			</P.Sub>
		{:else}
			<P.Item disabled={action.disabled} onSelect={() => choose(action)}>
				<action.icon aria-hidden="true" />{action.label}
			</P.Item>
		{/if}
	{/each}
	{#if destructive.length > 0}
		{#if safe.length > 0}<P.Separator />{/if}
		{#each destructive as action (action.id)}
			<P.Item variant="destructive" disabled={action.disabled} onSelect={() => choose(action)}>
				<action.icon aria-hidden="true" />{action.label}
			</P.Item>
		{/each}
	{/if}
</P.Content>
