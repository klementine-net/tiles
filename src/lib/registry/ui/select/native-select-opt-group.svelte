<script lang="ts">
	import type { HTMLOptgroupAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * NativeSelectOptGroup: a named run of options (`<optgroup label>`) in a NativeSelect.
	 *
	 * @example
	 * <NativeSelectOptGroup label="Werktage">…</NativeSelectOptGroup>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLOptgroupAttributes, HTMLOptGroupElement> = $props();
</script>

<optgroup bind:this={ref} data-slot="native-select-opt-group" class={cn(className)} {...restProps}>
	{@render children?.()}
</optgroup>
