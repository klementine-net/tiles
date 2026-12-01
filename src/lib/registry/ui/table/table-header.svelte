<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * TableHeader: the column heads (`<thead>`). Each head stands on one quiet 1px rule in the
	 * cream edge, the only line the table draws across its body.
	 *
	 * @example
	 * <TableHeader><TableRow><TableHead>Monat</TableHead><TableHead class="text-right">Betrag</TableHead></TableRow></TableHeader>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLTableSectionElement>, HTMLTableSectionElement> = $props();
</script>

<thead
	bind:this={ref}
	data-slot="table-header"
	class={cn('[&>tr>th]:shadow-[inset_0_-1px_0_0_var(--cream-edge)]', className)}
	{...restProps}
>
	{@render children?.()}
</thead>
