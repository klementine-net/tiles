<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * ToastAction: the toast's one action („Rückgängig“), the quiet Button in the toast's accent
	 * (the charcoal accent; on butter and sky the family's ink),
	 * without its underline: 36px drawn, 44px to touch, concentric with the block (radius 14 in 20).
	 * Hover lays the block's sunk tone under it. A real button, so Tab reaches it and Enter or Space
	 * runs it.
	 *
	 * @example
	 * <ToastAction onclick={restore}>Rückgängig</ToastAction>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: Omit<ComponentProps<typeof Button>, 'variant' | 'size'> = $props();
</script>

<Button
	bind:ref
	data-slot="toast-action"
	variant="quiet"
	size="sm"
	class={cn(
		'text-(--toast-accent,var(--charcoal-accent)) rounded-md px-3 font-semibold no-underline enabled:hover:bg-(--toast-wash,var(--charcoal-sunk))',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</Button>
