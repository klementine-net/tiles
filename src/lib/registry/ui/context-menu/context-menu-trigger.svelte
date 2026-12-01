<script lang="ts">
	import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';

	/**
	 * ContextMenuTrigger: the area a right-click or a long press opens the menu on (an entry's
	 * card, a list row). Unstyled: pass your element through `child` so the trigger is that
	 * element, or let it render a `div` around your content. While its menu is open it carries
	 * `data-state="open"`, if the thing should look held.
	 *
	 * Long press: a finger or pen held 700ms opens it, and may drift up to 8px meanwhile (the same
	 * slop as `longPress`); moving further is a scroll or a swipe and cancels it.
	 *
	 * @example
	 * <ContextMenuTrigger>{#snippet child({ props })}<Card {...props}>…</Card>{/snippet}</ContextMenuTrigger>
	 */
	let {
		ref = $bindable(null),
		onpointerdown,
		onpointermove,
		onpointerup,
		onpointercancel,
		...restProps
	}: ContextMenuPrimitive.TriggerProps = $props();

	const SLOP = 8; // px a resting finger may drift (as longPress)

	/*
	 * bits-ui cancels its long-press timer on any touch pointermove, so a real finger (it always
	 * drifts a little) rarely opened the menu. Within the slop the move is marked handled
	 * (preventDefault), which keeps bits-ui's handler from running; past it, it runs and cancels.
	 */
	type Press = PointerEvent & { currentTarget: EventTarget & HTMLDivElement };
	let press: { id: number; x: number; y: number; far: boolean } | null = null;

	function handlePointerDown(event: Press) {
		onpointerdown?.(event);
		press =
			event.pointerType === 'touch' || event.pointerType === 'pen'
				? { id: event.pointerId, x: event.clientX, y: event.clientY, far: false }
				: null;
	}
	function handlePointerMove(event: Press) {
		onpointermove?.(event);
		if (event.defaultPrevented || !press || event.pointerId !== press.id || press.far) return;
		if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= SLOP) event.preventDefault();
		else press.far = true;
	}
	function handlePointerUp(event: Press) {
		onpointerup?.(event);
		if (press?.id === event.pointerId) press = null;
	}
	function handlePointerCancel(event: Press) {
		onpointercancel?.(event);
		if (press?.id === event.pointerId) press = null;
	}
</script>

<ContextMenuPrimitive.Trigger
	bind:ref
	data-slot="context-menu-trigger"
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerCancel}
	{...restProps}
/>
