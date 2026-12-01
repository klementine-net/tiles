<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * A toast names its inks as variables, like Alert, so its parts never need to know which
	 * family it is:
	 *   --toast-accent   the action's words („Rückgängig“)
	 *   --toast-wash     the draining wash (ToastProgress) and the action's hover
	 * A toast lies on top, so it floats (shadow-float: the strong line and two soft layers).
	 */
	export const toastVariants = tv({
		base: [
			'relative isolate flex min-h-12.5 w-full items-center gap-3 overflow-hidden rounded-lg px-4.5 py-1.5 has-[[data-slot=toast-action]]:pe-1.5 shadow-float',
			/* the words and the action above the draining wash (ToastProgress) */
			'*:not-data-[slot=toast-progress]:relative *:not-data-[slot=toast-progress]:z-[1]',
			/* a leading icon (what kind of news): 20px, in the toast's ink unless it says otherwise */
			"[&>svg]:-ms-0.5 [&>svg]:shrink-0 [&>svg:not([class*='size-'])]:size-5",
			/* forced colours: the icon takes the system text colour, a red mark included (the words carry it) */
			'forced-colors:[&>svg]:text-[CanvasText]'
		],
		variants: {
			variant: {
				/**
				 * The charcoal block: what just happened, with its undo. Dark in both themes, a graphite
				 * step above the page in dark. Also the one for a failure (a WarningCircle in `text-charcoal-signal`)
				 * and a plain success (a CheckCircle in its ink).
				 */
				default: [
					'bg-charcoal-surface text-charcoal-ink',
					'[--focus-ring:var(--charcoal-accent)]',
					'[--toast-accent:var(--charcoal-accent)] [--toast-wash:var(--charcoal-sunk)]'
				],
				/** The app speaking: a notice, offline, „später gesendet“. Olive ink. */
				butter: [
					'bg-butter-surface text-butter-ink',
					'[--toast-accent:var(--butter-ink)] [--toast-wash:var(--butter-sunk)]'
				],
				/** The accent's wash: the app's own news, a tip. */
				sky: [
					'bg-sky-surface text-sky-ink',
					'[--toast-accent:var(--sky-ink)] [--toast-wash:var(--sky-sunk)]'
				]
			}
		},
		defaultVariants: { variant: 'default' }
	});

	export type ToastVariant = NonNullable<VariantProps<typeof toastVariants>['variant']>;
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, motionMs } from '#lib/utils.js';
	import { setToastClock } from './context.js';

	/**
	 * Toast: the charcoal block that says what just happened, one line, with room for one action.
	 * In dark it stays a dark block, a graphite step above the page, floating on shadow-float. Text sits 18px in; an action
	 * sits 6px from the edge, so radius 20 around it makes it concentric at 14.
	 *
	 * Variants are families, never meanings, as on Alert: `default` (charcoal), `butter` (the app
	 * speaking: a notice, offline) and `sky` (the calm highlight: news, a tip). What a toast means
	 * is its words and an optional leading icon: a failure is the default toast with a
	 * WarningCircle in `text-charcoal-signal` (red stays a mark, never a fill), a success one with
	 * a CheckCircle in its ink.
	 *
	 * It also owns the clock. `duration` (default: the `--dur-toast` token, 5000ms, read on this
	 * element so a slowed subtree slows it too) starts on mount; `paused` holds it; `onExpire`
	 * fires once when it runs out. `duration={null}` is a toast without a clock (static, or
	 * dismissed by the caller). ToastProgress draws the clock as a lighter wash that drains from right to left behind the words.
	 *
	 * Usually rendered by <Toaster> from `toast()`; compose it by hand for a custom toast.
	 *
	 * @example
	 * <Toast duration={null}>
	 *   <ToastMessage><ToastVerb>Erledigt</ToastVerb> · Zahnarzt anrufen</ToastMessage>
	 *   <ToastAction onclick={restore}>Rückgängig</ToastAction>
	 *   <ToastProgress />
	 * </Toast>
	 * <Toast>
	 *   <WarningCircle weight="fill" class="text-charcoal-signal" aria-hidden="true" />
	 *   <ToastMessage><ToastVerb>Nicht gesendet</ToastVerb> · Keine Verbindung</ToastMessage>
	 *   <ToastAction onclick={retry}>Erneut</ToastAction><ToastProgress />
	 * </Toast>
	 * <Toast variant="butter"><ToastMessage>Offline. Änderungen werden später gesendet.</ToastMessage></Toast>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		duration,
		paused = false,
		onExpire,
		children,
		...restProps
	}: HTMLAttributes<HTMLDivElement> & {
		ref?: HTMLDivElement | null;
		/** The family: `default` (charcoal), `butter`, `sky`. */
		variant?: ToastVariant;
		/** The window in ms. Default: `--dur-toast`. `null`: no clock. Read once, on mount. */
		duration?: number | null;
		/** Holds the clock (and the line with it) while true. */
		paused?: boolean;
		/** The clock ran out. Not called when the toast is removed early. */
		onExpire?: () => void;
	} = $props();

	let clock: Animation | null = null;
	let ms = $state<number | null>(null);
	const followers = new Set<Animation>();

	function apply(a: Animation) {
		if (!clock || a.playState === 'finished') return;
		a.currentTime = clock.currentTime;
		if (paused) a.pause();
		else a.play();
	}

	setToastClock({
		follow(a) {
			followers.add(a);
			apply(a);
			return () => followers.delete(a);
		},
		get duration() {
			return ms;
		}
	});

	// Start the clock once, on mount. A toast's window is set when it appears.
	$effect(() => {
		const el = ref;
		if (!el) return;
		const d = untrack(() => duration);
		if (d === null) return;
		const length = d ?? motionMs(el, '--dur-toast', 5000);
		// No keyframes: a pure timer on the document timeline.
		const a = el.animate([], { duration: length });
		clock = a;
		ms = length;
		if (untrack(() => paused)) a.pause();
		for (const f of followers) apply(f);
		a.finished.then(
			() => onExpire?.(),
			() => {} // cancelled: removed before it ran out
		);
		return () => {
			a.cancel();
			clock = null;
		};
	});

	// Hold and release the clock and everything that follows it, in the same task.
	$effect(() => {
		const hold = paused;
		if (!clock || clock.playState === 'finished') return;
		if (hold) clock.pause();
		else clock.play();
		for (const f of followers) apply(f);
	});
</script>

<div
	bind:this={ref}
	data-slot="toast"
	data-paused={paused || undefined}
	data-variant={variant}
	class={cn(toastVariants({ variant }), className)}
	{...restProps}
>
	{@render children?.()}
</div>
