<script lang="ts" module>
	import type { CardSwipeZone } from './context.js';

	/**
	 * Where each zone arms, as a fraction of the card's width (0–1). A far zone always sits at
	 * least 24px beyond the near one.
	 */
	export type CardSwipeThresholds = Partial<Record<CardSwipeZone, number>>;

	/**
	 * How a zone was reached, mutually exclusive: dragged past its threshold, flicked toward it,
	 * the arrow keys, or a call to `arm()` / `commit()` (a menu, a demo).
	 */
	export type CardSwipeVia = 'drag' | 'flick' | 'keyboard' | 'call';

	export const CARD_SWIPE_THRESHOLDS: Required<CardSwipeThresholds> = {
		right: 0.22,
		'far-right': 0.55,
		left: 0.22
	};
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import { cn, motionMs, type WithElementRef } from '#lib/utils.js';
	import {
		CARD_SWIPE_GESTURE as G,
		ClickSwallow,
		SwipeMotion,
		VelocityTracker,
		exitDuration,
		rubber
	} from '#lib/registry/ui/swipe/index.js';
	import {
		setCardSwipe,
		ZONE_RANK,
		ZONE_SIDE,
		type CardSwipeDirection,
		type CardSwipePhase
	} from './context.js';
	import { focusNextCard } from './card-focus.js';

	/**
	 * CardSwipe: makes a Card swipeable, with nothing domain-specific inside. Three zones, each
	 * turned on by placing a CardSwipeUnder for it: `right` (short swipe right), `far-right` (long
	 * swipe right), `left`. A side without an under-layer only rubber-bands.
	 *
	 * The gesture: after 8px the axis locks (vertical goes to the page, which keeps scrolling).
	 * The card then follows the finger 1:1. The first zone's label fades in with the distance.
	 * Crossing a threshold arms it: the zone's colour floods out from the label (a clip-path
	 * circle, base 220ms on settle), its icon fills, the label scales up, and `onZoneChange`
	 * fires (vibrate there, if the platform allows). Arming has 6px hysteresis so it never flickers.
	 * Released armed, or flicked (over 0.5px/ms, at least 16px out) toward a side, the card flies
	 * off along its own momentum (quick to base, ease-out) and `onCommit` fires. Released short,
	 * or flicked back toward the middle, it springs home with its release velocity. A settling
	 * card can be caught mid-flight. All timing reads the motion tokens, so a slowed subtree
	 * slows it; under reduced motion the finger still moves the card, but release jumps.
	 *
	 * Keyboard (the root is focusable): → / ← step through left · rest · right · far-right, showing
	 * the same under-layer; Enter commits the armed zone; Escape or leaving the card puts it back.
	 * The armed under-layer's text is announced politely. Describe the keys to screen readers in
	 * `aria-describedby`; for a full alternative, offer the same actions in a menu that calls
	 * `commit(zone)` through `bind:this`.
	 *
	 * After a commit the card stays off-screen (`data-leaving`); remove the entry, typically with
	 * `out:cardLeave`. If focus was inside, it moves to the next card first (see focusNextCard).
	 * Return `false` from `onCommit` to bring the card back instead.
	 *
	 * The card travels past its own edge, so give the list around it `overflow-x: clip` (not
	 * `hidden`, which would make it a scroll container), or the page scrolls sideways mid-swipe.
	 *
	 * @example
	 * <CardSwipe onCommit={(zone) => act(entry, zone)} aria-label="Pfand wegbringen" aria-describedby="swipe-hilfe">
	 *   <CardSwipeUnder zone="right" class="bg-charcoal-surface text-charcoal-ink"><Play />Jetzt</CardSwipeUnder>
	 *   <CardSwipeUnder zone="far-right" class="bg-butter-strong text-butter-ink"><Check />Erledigt</CardSwipeUnder>
	 *   <CardSwipeUnder zone="left" class="bg-cream-sunk text-cream-ink">Papierkorb<Trash /></CardSwipeUnder>
	 *   <CardSwipeContent><Card>…</Card></CardSwipeContent>
	 * </CardSwipe>
	 */
	let {
		ref = $bindable(null),
		class: className,
		thresholds,
		disabled = false,
		pointers = 'all',
		onZoneChange,
		onCommit,
		onpointerdown,
		onkeydown,
		onfocusout,
		onclickcapture,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		/** Fractions of the card's width; defaults: right 0.22, far-right 0.55, left 0.22. */
		thresholds?: CardSwipeThresholds;
		disabled?: boolean;
		/**
		 * Which pointers swipe, mutually exclusive: `all` (default) or `touch` only. Use `touch`
		 * where a mouse drag means something else (a desktop row that is dragged elsewhere); a
		 * finger still swipes there, and the keys always work.
		 */
		pointers?: 'all' | 'touch';
		/** A zone armed (or disarmed: `null`). The moment for haptics or a sound. */
		onZoneChange?: (zone: CardSwipeZone | null, detail: { via: CardSwipeVia }) => void;
		/** The card has left toward `zone`. Return `false` to bring it back. */
		onCommit?: (zone: CardSwipeZone, detail: { via: CardSwipeVia }) => boolean | void;
	} = $props();

	// The gesture's numbers (slop, hysteresis, flick, rubber band, spring) are CARD_SWIPE_GESTURE.

	let direction = $state<CardSwipeDirection>(null);
	let zone = $state<CardSwipeZone | null>(null);
	let phase = $state<CardSwipePhase>('idle');
	let announcement = $state('');
	const zones = new SvelteMap<CardSwipeZone, HTMLElement>();
	let content: HTMLElement | null = null;

	// Not reactive: written every frame, read by the gesture only.
	let x = 0;
	let width = 0;
	const motion = new SwipeMotion();
	const clicks = new ClickSwallow();
	let keyboardHeld = false;

	function lead(side: 'right' | 'left'): CardSwipeZone | null {
		if (side === 'left') return zones.has('left') ? 'left' : null;
		return zones.has('right') ? 'right' : zones.has('far-right') ? 'far-right' : null;
	}

	setCardSwipe({
		get direction() {
			return direction;
		},
		get zone() {
			return zone;
		},
		get phase() {
			return phase;
		},
		lead,
		registerZone(z, el) {
			zones.set(z, el);
			return () => {
				if (zones.get(z) === el) zones.delete(z);
			};
		},
		registerContent(el) {
			content = el;
			return () => {
				if (content === el) content = null;
			};
		}
	});

	// ── measuring ──
	function measure() {
		width = ref?.offsetWidth ?? 0;
	}
	function px(z: CardSwipeZone) {
		const t = { ...CARD_SWIPE_THRESHOLDS, ...thresholds };
		const at = t[z] * width;
		return z === 'far-right' && zones.has('right') ? Math.max(at, t.right * width + 24) : at;
	}

	// ── position ──
	function setX(next: number) {
		x = next;
		if (content) content.style.translate = next === 0 ? '' : `${next}px 0`;
		direction = next > 0.5 ? 'right' : next < -0.5 ? 'left' : null;
		const l = direction ? lead(direction) : null;
		const progress = l && width ? Math.min(1, Math.abs(next) / Math.max(1, px(l))) : 0;
		ref?.style.setProperty('--swipe-progress', progress.toFixed(3));
	}
	/** The finger's offset → the card's: 1:1 toward a side with zones, damped toward one without. */
	function shape(raw: number) {
		if ((raw > 0 && !lead('right')) || (raw < 0 && !lead('left'))) return rubber(raw, G.rubber);
		return raw;
	}
	function zoneAt(at: number): CardSwipeZone | null {
		const held = (z: CardSwipeZone) =>
			zone !== null && ZONE_SIDE[zone] === ZONE_SIDE[z] && ZONE_RANK[zone] >= ZONE_RANK[z];
		const reached = (z: CardSwipeZone) =>
			zones.has(z) && Math.abs(at) >= px(z) - (held(z) ? G.hysteresis : 0);
		if (at > 0) {
			if (reached('far-right')) return 'far-right';
			if (reached('right')) return 'right';
		}
		if (at < 0 && reached('left')) return 'left';
		return null;
	}
	function setZone(next: CardSwipeZone | null, via: CardSwipeVia) {
		if (next === zone) return;
		zone = next;
		announcement =
			via === 'keyboard' && next ? (zones.get(next)?.textContent?.trim() ?? '') : '';
		onZoneChange?.(next, { via });
	}

	// ── motion ──
	function stop() {
		motion.stop();
	}
	function tween(to: number, duration: number, done?: () => void) {
		stop();
		const from = x;
		if (duration <= 0 || from === to) {
			setX(to);
			done?.();
			return;
		}
		motion.tween(duration, cubicOut, (e) => setX(from + (to - from) * e), done);
	}
	/**
	 * Home, on a spring (stiffness 400, damping ratio 0.78: one whisper of overshoot) that starts
	 * with the release velocity. Time runs at 220 / --dur-base, so „Zeitlupe“ slows it tenfold.
	 */
	function settle(v0 = 0) {
		stop();
		keyboardHeld = false;
		if (prefersReducedMotion.current || x === 0) {
			setX(0);
			phase = 'idle';
			return;
		}
		phase = 'settling';
		const timeScale = 220 / Math.max(1, motionMs(ref, '--dur-base'));
		motion.spring(
			() => [x],
			([pos]) => setX(pos),
			[v0],
			{ ...G.spring, timeScale },
			() => {
				setX(0);
				phase = 'idle';
			}
		);
	}
	/** Off the card's own edge, carrying the release velocity: quick to base, ease-out. */
	function leave(z: CardSwipeZone, v0: number, via: CardSwipeVia) {
		stop();
		keyboardHeld = false;
		phase = 'leaving';
		const sign = ZONE_SIDE[z] === 'right' ? 1 : -1;
		const to = sign * (width + 24);
		const finish = () => {
			const keep = onCommit?.(z, { via });
			if (keep === false) {
				setZone(null, via);
				settle(0);
				return;
			}
			// Still in the DOM: Svelte applies the caller's removal on the next microtask.
			if (ref) focusNextCard(ref);
		};
		if (prefersReducedMotion.current) {
			setX(to);
			finish();
			return;
		}
		const quick = motionMs(ref, '--dur-quick');
		const base = motionMs(ref, '--dur-base');
		// Keeps the finger's speed (see exitDuration).
		tween(to, exitDuration(Math.abs(to - x), Math.abs(v0), quick, base), finish);
	}

	// ── pointer ──
	type Gesture = {
		id: number;
		downX: number;
		downY: number;
		originX: number;
		axis: 'x' | 'y' | null;
		samples: VelocityTracker;
	};
	let gesture: Gesture | null = null;

	function handlePointerDown(event: PointerEvent & { currentTarget: EventTarget & HTMLDivElement }) {
		onpointerdown?.(event);
		// One finger at a time; a second touch never takes over.
		if (disabled || gesture || phase === 'leaving' || event.defaultPrevented) return;
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		if (pointers === 'touch' && event.pointerType !== 'touch') return;
		stop(); // catch a settling card where it is
		clicks.disarm();
		gesture = {
			id: event.pointerId,
			downX: event.clientX,
			downY: event.clientY,
			originX: x,
			axis: null,
			samples: new VelocityTracker(G.window)
		};
		window.addEventListener('pointermove', handlePointerMove);
		window.addEventListener('pointerup', handlePointerUp);
		window.addEventListener('pointercancel', handlePointerUp);
	}
	function release() {
		gesture = null;
		window.removeEventListener('pointermove', handlePointerMove);
		window.removeEventListener('pointerup', handlePointerUp);
		window.removeEventListener('pointercancel', handlePointerUp);
	}
	function handlePointerMove(event: PointerEvent) {
		const g = gesture;
		if (!g || event.pointerId !== g.id) return;
		const mx = event.clientX - g.downX;
		const my = event.clientY - g.downY;
		if (!g.axis) {
			if (Math.abs(mx) < G.slop && Math.abs(my) < G.slop) return;
			if (Math.abs(mx) <= Math.abs(my)) {
				// Vertical: the page scrolls (touch-action: pan-y); a caught card goes home.
				release();
				if (x !== 0 && !keyboardHeld) settle(0);
				return;
			}
			g.axis = 'x';
			// The text stays selectable at rest; a drag drops what the press began to select.
			getSelection()?.removeAllRanges();
			measure();
			keyboardHeld = false;
			phase = 'dragging';
			try {
				ref?.setPointerCapture(event.pointerId);
			} catch {
				/* the pointer may already be gone */
			}
		}
		const next = shape(g.originX + mx);
		setX(next);
		setZone(zoneAt(next), 'drag');
		g.samples.push(event.timeStamp, next);
	}
	function handlePointerUp(event: PointerEvent) {
		const g = gesture;
		if (!g || event.pointerId !== g.id) return;
		release();
		if (g.axis !== 'x') {
			// A tap. A card caught mid-settle finishes going home.
			if (x !== 0 && !keyboardHeld) settle(0);
			return;
		}
		// The click that ends a drag must not tick the circle or open the card.
		clicks.arm();
		if (event.type === 'pointercancel') {
			setZone(null, 'drag');
			settle(0);
			return;
		}
		const v = g.samples.velocity(event.timeStamp, G.stale).x;
		let target = zone;
		let via: CardSwipeVia = 'drag';
		if (Math.abs(v) > G.flick) {
			const side = v > 0 ? 'right' : 'left';
			if (Math.sign(v) !== Math.sign(x)) target = null; // flicked back: cancel
			else if (!target && Math.abs(x) >= G.flickMin) {
				target = lead(side);
				via = 'flick';
			}
		}
		if (target) {
			setZone(target, via);
			leave(target, v, via);
		} else {
			setZone(null, 'drag');
			settle(v);
		}
	}

	// ── keyboard and calls ──
	function ladder(): (CardSwipeZone | null)[] {
		const all: (CardSwipeZone | null)[] = ['left', null, 'right', 'far-right'];
		return all.filter((z) => z === null || zones.has(z));
	}
	/**
	 * Hold the card open on `zone` (or put it back with `null`), as the arrow keys do: the card
	 * slides just past the threshold (quick 140ms) and the under-layer arms.
	 */
	export function arm(next: CardSwipeZone | null, via: CardSwipeVia = 'call') {
		if (disabled || phase === 'leaving' || phase === 'dragging') return;
		if (next && !zones.has(next)) return;
		measure();
		setZone(next, via);
		if (!next) {
			keyboardHeld = false;
			tween(0, prefersReducedMotion.current ? 0 : motionMs(ref, '--dur-quick'), () => (phase = 'idle'));
			return;
		}
		keyboardHeld = true;
		const sign = ZONE_SIDE[next] === 'right' ? 1 : -1;
		// Just past the threshold, and far enough to show the whole label (20px padding each side),
		// but never into the next zone on the same side.
		const label = zones.get(next)?.querySelector<HTMLElement>('[data-label]')?.offsetWidth ?? 0;
		let at = Math.max(px(next) + 8, label + 40);
		if (next === 'right' && zones.has('far-right')) at = Math.min(at, px('far-right') - 8);
		tween(sign * at, prefersReducedMotion.current ? 0 : motionMs(ref, '--dur-quick'), () => (phase = 'idle'));
	}
	/** Send the card off toward `zone`, exactly as a release there would. */
	export function commit(next: CardSwipeZone, via: CardSwipeVia = 'call') {
		if (disabled || phase === 'leaving' || !zones.has(next)) return;
		measure();
		setZone(next, via);
		leave(next, 0, via);
	}
	/** Back to rest at once, e.g. when the same entry is shown again after an undo. */
	export function reset() {
		stop();
		release();
		keyboardHeld = false;
		if (content) content.style.opacity = '';
		setX(0);
		setZone(null, 'call');
		phase = 'idle';
	}

	function handleKeydown(event: KeyboardEvent & { currentTarget: EventTarget & HTMLDivElement }) {
		onkeydown?.(event);
		if (event.defaultPrevented || event.target !== ref || disabled) return;
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			const steps = ladder();
			const next = steps[steps.indexOf(zone) + (event.key === 'ArrowRight' ? 1 : -1)];
			if (next === undefined) return;
			event.preventDefault();
			arm(next, 'keyboard');
		} else if (event.key === 'Enter' && zone && phase !== 'leaving') {
			event.preventDefault();
			commit(zone, 'keyboard');
		} else if (event.key === 'Escape' && zone && phase !== 'leaving') {
			event.preventDefault();
			event.stopPropagation();
			arm(null, 'keyboard');
		}
	}
	function handleFocusOut(event: FocusEvent & { currentTarget: EventTarget & HTMLDivElement }) {
		onfocusout?.(event);
		if (keyboardHeld && !ref?.contains(event.relatedTarget as Node | null)) arm(null, 'keyboard');
	}
	function handleClickCapture(event: MouseEvent & { currentTarget: EventTarget & HTMLDivElement }) {
		if (clicks.swallow(event)) return;
		onclickcapture?.(event);
	}

	onDestroy(() => {
		stop();
		release();
	});
</script>

<!--
	A focusable group: the arrow keys are its keyboard alternative to the swipe (documented above),
	so it needs a tab stop of its own even though „group“ is not an interactive role.
-->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={ref}
	data-slot="card-swipe"
	data-state={phase}
	data-direction={direction ?? undefined}
	data-zone={zone ?? undefined}
	data-leaving={phase === 'leaving' || undefined}
	data-disabled={disabled || undefined}
	role="group"
	tabindex={disabled ? undefined : 0}
	aria-disabled={disabled || undefined}
	aria-keyshortcuts={disabled ? undefined : 'ArrowRight ArrowLeft Enter Escape'}
	class={cn(
		'relative isolate touch-pan-y rounded-lg [-webkit-touch-callout:none]',
		'data-[state=dragging]:cursor-grabbing data-[state=dragging]:select-none data-leaving:pointer-events-none',
		className
	)}
	{...restProps}
	onpointerdown={handlePointerDown}
	onkeydown={handleKeydown}
	onfocusout={handleFocusOut}
	onclickcapture={handleClickCapture}
>
	{@render children?.()}
	<span class="sr-only" aria-live="polite">{announcement}</span>
</div>
