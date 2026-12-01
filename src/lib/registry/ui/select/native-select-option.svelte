<script lang="ts">
	import type { HTMLOptionAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * NativeSelectOption: one `<option>` of a NativeSelect. The platform draws the list.
	 *
	 * @example
	 * <NativeSelectOption value="mo">Montag</NativeSelectOption>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLOptionAttributes, HTMLOptionElement> = $props();
</script>

<option bind:this={ref} data-slot="native-select-option" class={cn(className)} {...restProps}>
	{@render children?.()}
</option>
