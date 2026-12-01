<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { floatingSurface } from '#lib/registry/ui/popover/index.js';
	import { scrollFade } from '#lib/registry/ui/scroll-fade/index.js';
	import { cn } from '#lib/utils.js';
	import ScrollUpButton from './select-scroll-up-button.svelte';
	import ScrollDownButton from './select-scroll-down-button.svelte';

	/**
	 * SelectContent: the list of options, the Popover's floating surface (white on the float
	 * shadow, the only blurred one, no hairline), at least as wide as the trigger, 6px from it. Radius lg 16 with 6px
	 * padding, so the options inside are md 14 (concentric).
	 *
	 * When the options do not fit, the list scrolls between the two scroll buttons, and the edge
	 * with more options beyond it fades out over 24px (the theme's `scroll-fade-y`); the arrow keys
	 * keep the highlighted option clear of the fade.
	 *
	 * Motion: it grows out of the trigger (from 97%, origin at the trigger) and fades in, quick
	 * 140ms on settle; it leaves faster than it came, a fade in press 80ms. Reduced motion: the
	 * fade only. Opening it by keyboard plays the same, short enough not to be in the way.
	 *
	 * It renders in a portal on `<body>`. Inside a subtree that forces a theme or a density, pass
	 * `portalProps={{ disabled: true }}` so it keeps that subtree's tokens.
	 *
	 * @example
	 * <SelectContent>
	 *   <SelectItem value="mo" label="Montag" />
	 * </SelectContent>
	 */
	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 6,
		portalProps,
		children,
		...restProps
	}: SelectPrimitive.ContentProps & {
		portalProps?: ComponentProps<typeof SelectPrimitive.Portal>;
	} = $props();
</script>

<SelectPrimitive.Portal {...portalProps}>
	<SelectPrimitive.Content
		bind:ref
		data-slot="select-content"
		{sideOffset}
		class={cn(
			floatingSurface,
			'relative flex max-h-[min(var(--bits-select-content-available-height),calc(var(--spacing)*96))] min-w-(--bits-select-anchor-width) flex-col overflow-hidden',
			'origin-(--bits-select-content-transform-origin)',
			/* leaves at the quick pace, after the check has landed (see Select) */
			'data-ending-style:duration-(--dur-quick)',
			className
		)}
		{...restProps}
	>
		<ScrollUpButton />
		<SelectPrimitive.Viewport data-slot="select-viewport" class="scroll-fade-y w-full scroll-my-1.5 p-1.5" {@attach scrollFade()}>
			{@render children?.()}
		</SelectPrimitive.Viewport>
		<ScrollDownButton />
	</SelectPrimitive.Content>
</SelectPrimitive.Portal>
