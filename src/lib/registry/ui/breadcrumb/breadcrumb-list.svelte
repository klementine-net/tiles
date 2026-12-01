<script lang="ts">
	import type { HTMLOlAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * BreadcrumbList: the ordered trail, in tab type at weight 500, ink 2. Wraps onto a second line
	 * when the room is short; for a long trail fold the middle into a BreadcrumbEllipsis.
	 *
	 * @example
	 * <BreadcrumbList>…</BreadcrumbList>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: HTMLOlAttributes & { ref?: HTMLOListElement | null } = $props();
</script>

<ol
	bind:this={ref}
	data-slot="breadcrumb-list"
	class={cn(
		'flex flex-wrap items-center gap-x-1.5 gap-y-1 text-tab font-medium break-words text-cream-ink-2',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</ol>
