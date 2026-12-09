<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { dialogVariants } from './dialog-variants.js';

	/**
	 * DialogFooter: the actions. Put the dismissing one first and the committing one last: on a
	 * narrow dialog they stack full width with the committing one on top; from 352px they share one
	 * row at the end, the committing one last. One primary (the accent fill) at most.
	 *
	 * @example
	 * <DialogFooter>
	 *   <DialogClose>{#snippet child({ props })}<Button {...props}>Abbrechen</Button>{/snippet}</DialogClose>
	 *   <Button variant="primary">Speichern</Button>
	 * </DialogFooter>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();
</script>

<div bind:this={ref} data-slot="dialog-footer" class={cn(dialogVariants().footer(), className)} {...restProps}>
	{@render children?.()}
</div>
