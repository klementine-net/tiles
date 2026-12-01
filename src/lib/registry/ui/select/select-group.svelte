<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectGroup: a run of related options under a SelectGroupHeading.
	 *
	 * @example
	 * <SelectGroup><SelectGroupHeading>Werktage</SelectGroupHeading>…</SelectGroup>
	 */
	let { ref = $bindable(null), class: className, ...restProps }: SelectPrimitive.GroupProps = $props();
</script>

<SelectPrimitive.Group bind:ref data-slot="select-group" class={cn('flex flex-col', className)} {...restProps} />
