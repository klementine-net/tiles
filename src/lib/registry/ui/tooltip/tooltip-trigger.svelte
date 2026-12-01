<script lang="ts">
	import { Tooltip as TooltipPrimitive } from 'bits-ui';
	import { MediaQuery } from 'svelte/reactivity';
	import { longPress } from '#lib/registry/ui/long-press/index.js';
	import { getTooltipPress } from './context.js';

	/**
	 * TooltipTrigger: the control the tooltip names. Pass the control through `child` so the
	 * trigger's props land on it (one element, one tab stop), or let it render its own button.
	 *
	 * Touch (a coarse pointer, inside a Tooltip): a long press, 500ms within 8px (`longPress`),
	 * shows the tooltip without pressing the control; the click the lift would deliver is
	 * swallowed, and the next press anywhere hides it again. Text selection and the iOS callout
	 * are off on the control while that holds. Where the primary pointer is fine (a mouse), nothing
	 * changes: right-click keeps the browser's menu.
	 */
	let { ref = $bindable(null), ...restProps }: TooltipPrimitive.TriggerProps = $props();

	const press = getTooltipPress();
	const coarse = new MediaQuery('(pointer: coarse)');

	$effect(() => {
		const node = ref;
		if (!node || !press || !coarse.current) return;
		return longPress((detail) => {
			// A right-click or the Menu key on a touch device: not a press of a finger.
			if (detail.source === 'contextmenu' && detail.pointerType === 'mouse') return;
			if (!node.id) return;
			held = true;
			press.openFor(node.id);
		})(node);
	});

	// The finger lifting is a pointerleave, which bits-ui reads as the pointer going away. It
	// cannot be cancelled, so for a tooltip a press opened it is stopped before bits-ui sees it
	// (a capture listener on the trigger runs before the trigger's own handlers).
	let held = false;
	$effect(() => {
		if (!press?.open) held = false;
	});
	$effect(() => {
		const node = ref;
		if (!node || !press) return;
		const keep = (event: PointerEvent) => {
			if (held && event.pointerType !== 'mouse') event.stopImmediatePropagation();
		};
		node.addEventListener('pointerleave', keep, true);
		return () => node.removeEventListener('pointerleave', keep, true);
	});
</script>

<TooltipPrimitive.Trigger bind:ref data-slot="tooltip-trigger" {...restProps} />
