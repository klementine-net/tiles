<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { commandItemClasses } from './command-item.svelte';

	/**
	 * CommandLinkItem: a CommandItem that is a link (`href`): Enter or a press goes there.
	 *
	 * @example
	 * <CommandLinkItem href="/einstellungen"><GearSix aria-hidden="true" />Einstellungen</CommandLinkItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: CommandPrimitive.LinkItemProps = $props();
</script>

<CommandPrimitive.LinkItem
	bind:ref
	data-slot="command-link-item"
	class={cn(commandItemClasses, className)}
	{...restProps}
/>
