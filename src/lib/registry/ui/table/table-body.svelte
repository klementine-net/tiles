<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableBody: the records (`<tbody>`). Rows are kept apart by air, never by lines.
	 *
	 * @example
	 * <TableBody>{#each rechnungen as r (r.id)}<TableRow>…</TableRow>{/each}</TableBody>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLTableSectionElement>, HTMLTableSectionElement> = $props();
</script>

<tbody
	bind:this={ref}
	data-slot="table-body"
	class={cn(className)}
	{...restProps}
>
	{@render children?.()}
</tbody>
