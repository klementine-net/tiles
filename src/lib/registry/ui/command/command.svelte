<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * Command: search and act from the keyboard, the Quick Find primitive (bits-ui Command): a
	 * CommandInput over a CommandList of CommandGroups and CommandItems that filter as you type.
	 * ↑ / ↓ move the highlight (it follows the pointer too), Enter chooses, Home / End jump.
	 * A white block (radius lg 16) with no shadow of its own: set `shadow-line` where it sits
	 * on the ground by itself; in a Popover or a CommandDialog the surface around it carries the
	 * shadow.
	 *
	 * States, MECE: CommandLoading (results are on their way), CommandEmpty (nothing matches the
	 * query), the items. Words come from the caller: `label` names the search for assistive tech
	 * (rendered as a hidden label), CommandEmpty and CommandLoading carry your own copy.
	 * `bind:value` is the highlighted item's value.
	 *
	 * @example
	 * <Command label="Schnellsuche" class="shadow-line">
	 *   <CommandInput placeholder="Suchen …" />
	 *   <CommandList>
	 *     <CommandEmpty>Keine Treffer</CommandEmpty>
	 *     <CommandGroup>
	 *       <CommandGroupHeading>Einträge</CommandGroupHeading>
	 *       <CommandGroupItems>
	 *         <CommandItem onSelect={open}>Zahnarzt anrufen</CommandItem>
	 *       </CommandGroupItems>
	 *     </CommandGroup>
	 *   </CommandList>
	 * </Command>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(''),
		class: className,
		...restProps
	}: CommandPrimitive.RootProps = $props();
</script>

<CommandPrimitive.Root
	bind:ref
	bind:value
	data-slot="command"
	class={cn('flex w-full flex-col overflow-hidden rounded-lg bg-card text-cream-ink', className)}
	{...restProps}
/>
