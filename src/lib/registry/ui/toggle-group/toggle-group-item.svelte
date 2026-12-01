<script lang="ts">
	import { untrack } from 'svelte';
	import { ToggleGroup as ToggleGroupPrimitive } from 'bits-ui';
	import { toggleVariants } from '#lib/registry/ui/toggle/index.js';
	import { cn } from '#lib/utils.js';
	import { getToggleGroup } from './context.js';

	/**
	 * ToggleGroupItem: one option of a ToggleGroup, a Toggle in look (the group's variant and
	 * size): recessed while not picked, the flat ink pill once picked. Never colour alone: the fill
	 * turns solid and the text flips to the surface colour. A disabled group fades through its items.
	 *
	 * @example
	 * <ToggleGroupItem value="morgens">Morgens</ToggleGroupItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: ToggleGroupPrimitive.ItemProps = $props();

	const group = getToggleGroup('ToggleGroupItem');

	// Registered, so the group knows whether its picked value is an option that can take focus.
	$effect(() => {
		const item = { value: restProps.value, disabled: !!restProps.disabled };
		return untrack(() => group.register(item));
	});
</script>

<ToggleGroupPrimitive.Item
	bind:ref
	data-slot="toggle-group-item"
	data-variant={group.variant}
	data-size={group.size}
	class={cn(toggleVariants({ variant: group.variant, size: group.size }), className)}
	{...restProps}
>
	{#snippet child({ props, pressed })}
		<!-- single with a pick: the picked option is the tab stop (bits-ui would keep the first). -->
		<button
			{...props}
			tabindex={group.tabStop === undefined ? (props.tabindex as number) : group.tabStop === restProps.value ? 0 : -1}
		>
			{@render children?.({ pressed })}
		</button>
	{/snippet}
</ToggleGroupPrimitive.Item>
