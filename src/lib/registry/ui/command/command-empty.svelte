<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * CommandEmpty: shown only when the query matches nothing („Keine Treffer“). Centred, body type
	 * in ink 2, with room around it; add a quieter second line of your own for a hint.
	 *
	 * @example
	 * <CommandEmpty>Keine Treffer für „Steuer“</CommandEmpty>
	 */
	let { ref = $bindable(null), class: className, ...restProps }: CommandPrimitive.EmptyProps = $props();
</script>

<CommandPrimitive.Empty
	bind:ref
	data-slot="command-empty"
	class={cn('px-3 py-8 text-center text-body text-cream-ink-2', className)}
	{...restProps}
/>
