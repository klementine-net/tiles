<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import { cn } from '#lib/utils.js';

	/**
	 * CommandInput: the search field at the top, the Input's recessed well (sunk, a 1px edge along
	 * its top) with a magnifier in ink 3, 6px inside the block so the well is md 14 in its lg 16
	 * (concentric). Typing filters the list. `bind:value` is the query.
	 *
	 * Focus lives here for as long as the command is open, so it draws no ring: the caret says
	 * where you are. Its name comes from the Command's `label`; the placeholder is a hint, not a
	 * name. `class` styles the field itself.
	 *
	 * @example
	 * <CommandInput placeholder="Einträge, Listen, Befehle …" bind:value={query} />
	 */
	let {
		ref = $bindable(null),
		value = $bindable(''),
		class: className,
		...restProps
	}: CommandPrimitive.InputProps = $props();
</script>

<div data-slot="command-input-wrapper" class="shrink-0 p-1.5">
	<div
		data-slot="command-input-well"
		class="flex h-12 items-center gap-2.5 rounded-md bg-cream-sunk px-3.5 shadow-well has-[input:focus-visible]:shadow-[inset_0_1px_2px_0_var(--well-inset),inset_0_0_0_1px_var(--focus-ring)]"
	>
		<MagnifyingGlass class="size-5 shrink-0 text-cream-ink-3" aria-hidden="true" />
		<CommandPrimitive.Input
			bind:ref
			bind:value
			data-slot="command-input"
			class={cn(
				'h-full min-w-0 flex-1 bg-transparent text-body text-cream-ink caret-sky-ink outline-none placeholder:text-cream-ink-3',
				'disabled:cursor-not-allowed disabled:opacity-45',
				className
			)}
			{...restProps}
		/>
	</div>
</div>
