<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * CommandGroup: results that belong together, a CommandGroupHeading over CommandGroupItems
	 * (bits-ui's structure: the heading labels the items). The whole group hides when none of its
	 * items match.
	 *
	 * @example
	 * <CommandGroup>
	 *   <CommandGroupHeading>Einträge</CommandGroupHeading>
	 *   <CommandGroupItems>…</CommandGroupItems>
	 * </CommandGroup>
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: CommandPrimitive.GroupProps = $props();
</script>

<CommandPrimitive.Group bind:ref data-slot="command-group" class={cn(className)} {...restProps} />
