<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import { cn } from '#lib/utils.js';

	/**
	 * BreadcrumbEllipsis: the folded middle of a long trail, three dots in a 28px box. Usually it
	 * sits inside a button that opens the hidden steps; that button carries the name, and the dots
	 * stay decorative. Standing alone, give it an `aria-label` („3 weitere Ebenen“) and it is
	 * announced as an image with that name.
	 *
	 * @example
	 * <BreadcrumbItem><BreadcrumbEllipsis aria-label="2 weitere Ebenen" /></BreadcrumbItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		'aria-label': ariaLabel,
		...restProps
	}: HTMLAttributes<HTMLSpanElement> & { ref?: HTMLSpanElement | null } = $props();
</script>

<span
	bind:this={ref}
	data-slot="breadcrumb-ellipsis"
	role={ariaLabel ? 'img' : undefined}
	aria-label={ariaLabel}
	aria-hidden={ariaLabel ? undefined : 'true'}
	class={cn('grid size-7 place-items-center', className)}
	{...restProps}
>
	<DotsThree weight="bold" class="size-4.5" aria-hidden="true" />
</span>
