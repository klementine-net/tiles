<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/** CommandGroupHeading: the name of a CommandGroup, label type in ink 2, in line with the items' icons. */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: CommandPrimitive.GroupHeadingProps = $props();
</script>

<CommandPrimitive.GroupHeading
	bind:ref
	data-slot="command-group-heading"
	class={cn('px-3 pt-2.5 pb-1.5 text-label text-cream-ink-2', className)}
	{...restProps}
/>
