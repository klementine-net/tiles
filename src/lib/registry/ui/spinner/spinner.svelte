<script lang="ts" module>
	import type { SVGAttributes } from 'svelte/elements';

	/**
	 * Named or hidden, mutually exclusive: a spinner on its own says what is happening in the
	 * consumer's words; one beside words that already say it („Wird gespeichert“) is hidden.
	 */
	export type SpinnerProps = Omit<SVGAttributes<SVGSVGElement>, 'aria-label' | 'aria-hidden'> & {
		ref?: SVGSVGElement | null;
	} & ({ 'aria-label': string; 'aria-hidden'?: never } | { 'aria-label'?: never; 'aria-hidden': true | 'true' });
</script>

<script lang="ts">
	import { cn } from '#lib/utils.js';

	/**
	 * Spinner: something is under way and its length is unknown. The same drawing as the busy
	 * Button: a ring at 22% and a quarter arc in `currentColor`, one turn per 800ms, linear (a
	 * quicker spinner reads as a quicker wait). 20px by default; size it with `size-*`, colour it
	 * with the text around it. Under reduced motion it turns slowly, one turn per 6s: still the
	 * sign that work goes on, without the fast spin.
	 *
	 * Requires a name or `aria-hidden`: with `aria-label` it is a `role="status"` image of its
	 * own; beside words that already say it, hide it. For a whole region that loads, prefer a
	 * Skeleton in the shape of what comes; for a button, use Button's `loading`.
	 *
	 * @example
	 * <Spinner aria-label="Wird geladen" />
	 * <span class="flex items-center gap-2"><Spinner aria-hidden="true" class="size-4" />Wird gespeichert</span>
	 */
	let { ref = $bindable(null), class: className, ...restProps }: SpinnerProps = $props();

	const hidden = $derived(restProps['aria-hidden'] === true || restProps['aria-hidden'] === 'true');
</script>

<svg
	bind:this={ref}
	data-slot="spinner"
	viewBox="0 0 20 20"
	fill="none"
	role={hidden ? undefined : 'status'}
	class={cn('spinner size-5 shrink-0', className)}
	{...restProps}
>
	<circle cx="10" cy="10" r="7.25" stroke="currentColor" stroke-width="2" opacity="0.22" />
	<path d="M10 2.75a7.25 7.25 0 0 1 7.25 7.25" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
</svg>

<style>
	.spinner {
		animation: spinner-turn 800ms linear infinite;
	}
	@media (prefers-reduced-motion: reduce) {
		.spinner {
			animation-duration: 6s;
		}
	}
	@keyframes spinner-turn {
		to {
			rotate: 360deg;
		}
	}
</style>
