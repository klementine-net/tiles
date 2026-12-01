<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * TooltipContent: the words, as a small floating label (caption type, charcoal in light and the layer surface in dark, the
	 * float shadow) 6px from the control, above it by default. A short label stays on one line; a
	 * long one wraps, balanced, at 320px (240 at the fine density) or the viewport less 32px. Fades in quickly (140ms on settle,
	 * nothing moves) and out as a press-length fade on the exit curve, like every floating
	 * surface; reduced motion keeps the fades.
	 *
	 * It renders in a portal on `<body>` by default. Inside a subtree that forces a theme or a
	 * density (a Storybook frame, the fine desktop scale), pass `portalProps={{ disabled: true }}`
	 * so it keeps that subtree's tokens; it positions itself either way.
	 */
	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 6,
		portalProps,
		children,
		...restProps
	}: TooltipPrimitive.ContentProps & {
		portalProps?: ComponentProps<typeof TooltipPrimitive.Portal>;
	} = $props();
</script>

<TooltipPrimitive.Portal {...portalProps}>
	<TooltipPrimitive.Content
		bind:ref
		data-slot="tooltip-content"
		{sideOffset}
		class={cn(
			/* a layer, so it floats: charcoal in light; in dark the layer surface, on the strong line */
			'z-50 rounded-sm bg-[light-dark(var(--charcoal-surface),var(--layer-surface))] px-2.5 py-1.5 text-caption font-medium text-[light-dark(var(--charcoal-ink),var(--cream-ink))]',
			/* one line while it fits; a long label wraps (balanced) within 80 steps and the viewport */
			'max-w-[min(calc(var(--spacing)*80),calc(100vw-var(--spacing)*8))] text-balance wrap-anywhere',
			'shadow-float',
			'transition-opacity duration-(--dur-quick) ease-settle starting:opacity-0',
			'data-ending-style:opacity-0 data-ending-style:duration-(--dur-press) data-ending-style:ease-exit',
			className
		)}
		{...restProps}
	>
		{@render children?.()}
	</TooltipPrimitive.Content>
</TooltipPrimitive.Portal>
