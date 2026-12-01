<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';
	import { getToastClock } from './context.js';

	/**
	 * ToastProgress: the toast's clock as its own background. A slightly lighter wash covers the
	 * whole toast and shrinks from the right edge toward the left over the window, linear: the
	 * toast itself is the timer, no extra line or ring (a bottom line read as a second edge; a ring
	 * in the action was busy, 2026-10-10). Put it anywhere inside a Toast; it lies under the words.
	 * It lies 1px inside the toast's edge, so the edge (its line in dark) stays the same
	 * from the first moment to the last; only the tone behind the words changes.
	 * It follows the Toast's clock, so it holds whenever the toast is paused (hover, focus, a
	 * finger on it) and never drifts from the timeout. Without a clock it stays full.
	 * Decorative (aria-hidden): the window is not announced.
	 *
	 * @example
	 * <Toast>…<ToastAction onclick={undo}>Rückgängig</ToastAction><ToastProgress /></Toast>
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & { ref?: HTMLSpanElement | null } = $props();

	const clock = getToastClock();
	let fill: HTMLElement | null = $state(null);

	$effect(() => {
		const duration = clock?.duration;
		if (!fill || !clock || !duration) return;
		const a = fill.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
			duration,
			easing: 'linear',
			fill: 'forwards'
		});
		const unfollow = clock.follow(a);
		return () => {
			unfollow();
			a.cancel();
		};
	});
</script>

<span
	bind:this={ref}
	data-slot="toast-progress"
	aria-hidden="true"
	class={cn('pointer-events-none absolute inset-px -z-0 overflow-hidden rounded-[calc(var(--radius-lg)-1px)]', className)}
	{...restProps}
>
	<span bind:this={fill} class="block size-full origin-left bg-(--toast-wash,var(--charcoal-sunk)) rtl:origin-right"></span>
</span>
