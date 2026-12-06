<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Tooltip, TooltipContent, TooltipTrigger } from '#lib/registry/ui/tooltip/index.js';

	/**
	 * A name that may be cut off (a tab, a row of the rail), whole in a hint while the pointer
	 * rests on it, as the design system's Tooltip. Only when it is cut off: a hint that repeats
	 * what can be read is noise. The element that shows the words carries `data-name`; the
	 * control is `children`, with the hint's props to spread on it. Needs a TooltipProvider
	 * above.
	 *
	 * @example
	 * <FullNameHint name={tab.title}>
	 *   {#snippet children(props)}<button {...props}><span data-name>{tab.title}</span></button>{/snippet}
	 * </FullNameHint>
	 */
	let {
		name,
		side = 'bottom',
		children
	}: {
		name: string;
		side?: 'top' | 'right' | 'bottom' | 'left';
		children: Snippet<[Record<string, unknown>]>;
	} = $props();

	let trigger = $state<HTMLElement | null>(null);
	let open = $state(false);

	// Cut off: its words are wider than the room they have.
	function cut() {
		const words = trigger?.querySelector<HTMLElement>('[data-name]') ?? trigger;
		return !!words && words.scrollWidth > words.clientWidth + 1;
	}
</script>

<Tooltip bind:open={() => open, (next) => (open = next && cut())}>
	<TooltipTrigger bind:ref={trigger}>
		{#snippet child({ props })}{@render children(props)}{/snippet}
	</TooltipTrigger>
	<TooltipContent {side}>{name}</TooltipContent>
</Tooltip>
