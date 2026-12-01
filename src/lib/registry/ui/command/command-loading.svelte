<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.js';

	/**
	 * CommandLoading: results are on their way (a search that asks a server). Render it instead of
	 * the items while loading; centred, body type in ink 2. A progress bar for assistive tech:
	 * `aria-label` is required („Suche läuft“) and `progress` (0–100) when known.
	 *
	 * @example
	 * {#if loading}<CommandLoading aria-label="Suche läuft">Suche läuft …</CommandLoading>{/if}
	 */
	let {
		ref = $bindable(null),
		class: className,
		'aria-label': ariaLabel,
		children,
		...restProps
	}: Omit<WithoutChild<CommandPrimitive.LoadingProps>, 'aria-label'> & {
		/** The accessible name of the progress bar, e.g. „Suche läuft“. */
		'aria-label': string;
	} = $props();
</script>

<CommandPrimitive.Loading bind:ref {...restProps}>
	{#snippet child({ props })}
		<div
			{...props}
			aria-label={ariaLabel}
			data-slot="command-loading"
			class={cn('px-3 py-8 text-center text-body text-cream-ink-2', className)}
		>
			{@render children?.()}
		</div>
	{/snippet}
</CommandPrimitive.Loading>
