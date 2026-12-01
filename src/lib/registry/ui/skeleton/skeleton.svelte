<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * Skeleton: one placeholder bar while something loads. Size it like what replaces it (a title
	 * line, a 26px numeral, a 28px circle with `rounded-full`), so nothing jumps when the data
	 * lands. Simplified on purpose: bars only, no text, no tints.
	 *
	 * Its tone is the surface's own ink at 8% (`currentColor`), so the same bar sits quietly on a
	 * card, the ground, a sky card and in dark, with no variant to pick. A calm sheen
	 * crosses it every 1.8s (a translated gradient, transform only). Stagger a list with
	 * `--skeleton-delay` (`style="--skeleton-delay: {i * 140}ms"`). Under reduced motion it stands
	 * still.
	 *
	 * Decorative and hidden from assistive tech: the region that loads says it once, with
	 * `role="status"` and the consumer's words („Einträge werden geladen“).
	 *
	 * @example
	 * <div role="status" class="flex flex-col gap-2">
	 *   <span class="sr-only">Einträge werden geladen</span>
	 *   <Skeleton class="h-3.5 w-3/5" />
	 * </div>
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithElementRef<Omit<HTMLAttributes<HTMLDivElement>, 'children'>, HTMLDivElement> = $props();
</script>

<div
	bind:this={ref}
	data-slot="skeleton"
	aria-hidden="true"
	class={cn('skeleton relative block h-4 overflow-hidden rounded-xs', className)}
	{...restProps}
></div>

<style>
	.skeleton {
		background: color-mix(in oklab, currentColor 8%, transparent);
	}
	/*
	 * The sheen: a soft band of the surface's own light, crossing the bar left to right, then a
	 * pause, so the eye reads „still working“ without being pulled along. Light in light (the
	 * paper's white), a whisper of ink in dark, where white would glare.
	 */
	.skeleton::after {
		content: '';
		position: absolute;
		inset: 0;
		translate: -100% 0;
		background: linear-gradient(
			90deg,
			transparent,
			light-dark(
					color-mix(in oklab, var(--surface) 55%, transparent),
					color-mix(in oklab, currentColor 6%, transparent)
				)
				50%,
			transparent
		);
	}
	@media (prefers-reduced-motion: no-preference) {
		.skeleton::after {
			animation: skeleton-sheen 1800ms var(--ease-slide) infinite;
			animation-delay: var(--skeleton-delay, 0ms);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.skeleton::after {
			display: none;
		}
	}
	@keyframes skeleton-sheen {
		0% {
			translate: -100% 0;
		}
		60%,
		100% {
			translate: 100% 0;
		}
	}
</style>
