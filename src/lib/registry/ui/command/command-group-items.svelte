<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/** CommandGroupItems: holds a CommandGroup's CommandItems (role group, named by the heading). */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: CommandPrimitive.GroupItemsProps = $props();
</script>

<CommandPrimitive.GroupItems bind:ref data-slot="command-group-items" class={cn(className)} {...restProps} />
