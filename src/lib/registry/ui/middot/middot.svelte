<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * Middot: the separator between two pieces of meta („Morgen · 09:00“, „Erledigt · Waschen“).
	 *
	 * A drawn dot, not the „·“ character: the typed version sits between two font spaces, and
	 * Instrument Sans' spaces are narrow (about 3px at 17px), so the dot hugged the words and looked
	 * off-centre next to round letters or a dashed frame. Here both sides get exactly the same
	 * space (0.4em), and in running text the dot sits on the middle of the lowercase letters
	 * (vertical-align: middle). Inside a flex row with a gap, pass `class="mx-0"` and let the gap
	 * space it.
	 *
	 * The dot is drawn, but the element still carries „ · “ as visually hidden text, so screen
	 * readers and copy-paste keep the separation („Morgen · Mo 5. Okt.“, not „MorgenMo 5. Okt.“).
	 *
	 * @example
	 * <p class="text-title">Morgen<Middot /><BadgeButton>09:00</BadgeButton></p>
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: HTMLAttributes<HTMLSpanElement> & { ref?: HTMLSpanElement | null } = $props();
</script>

<span
	bind:this={ref}
	data-slot="middot"
	class={cn('mx-[0.4em] inline-block size-[0.2em] shrink-0 self-center rounded-full bg-current align-middle opacity-80', className)}
	{...restProps}
><span class="sr-only">{' · '}</span></span>
