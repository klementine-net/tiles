<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import { motionMs } from '#lib/utils.js';

	/**
	 * Select: one choice (or several, `type="multiple"`) from a list (bits-ui Select). Holds the
	 * value and the open state; renders nothing itself. Arrow keys move, Enter / Space choose,
	 * Escape closes, typing jumps to a matching option.
	 *
	 * Pass `items` (`{ value, label }[]`) whenever the list is known: the trigger can then show the
	 * chosen label before the list has ever been opened (the options mount only while it is open).
	 *
	 * Which control for a choice (one owner each): Tabs `mode="radio"` for 2–4 short, equal
	 * options seen at once (a segmented setting); ToggleGroup for a few short options as chips,
	 * one or several; RadioGroup for options that each need a sentence; Select for many options,
	 * or where room is short. NativeSelect is the platform's own picker in the same clothes.
	 *
	 * @example
	 * <Select type="single" {items} bind:value={wochenstart}>
	 *   <SelectTrigger id="wochenstart"><SelectValue placeholder="Tag wählen" /></SelectTrigger>
	 *   <SelectContent>
	 *     <SelectItem value="mo" label="Montag" />
	 *     <SelectItem value="so" label="Sonntag" />
	 *   </SelectContent>
	 * </Select>
	 */
	let {
		open = $bindable(false),
		value = $bindable(),
		...restProps
	}: SelectPrimitive.RootProps = $props();

	// Choose first, then close: bits-ui closes in the same tick as it picks, so the check and the
	// leaving list blurred into one. When a pick closes the list, the close waits until the check
	// has landed (quick 140ms + a beat); Escape, a click outside or the trigger close at once.
	// „This close comes from a pick“ is synchronous: bits-ui sets the value and closes in one call
	// stack, so the flag is set by the value change and cleared in a microtask (a multiple pick or a
	// re-pick that does not close must not delay a later Escape).
	let picked = false;
	let closing: ReturnType<typeof setTimeout> | undefined;
	function setOpen(next: boolean) {
		clearTimeout(closing);
		if (!next && picked) {
			const ms = motionMs(document.documentElement, '--dur-quick', 140) + 60;
			closing = setTimeout(() => (open = false), ms);
			return;
		}
		open = next;
	}
	function setValue(next: unknown) {
		value = next as typeof value;
		picked = true;
		queueMicrotask(() => (picked = false));
	}
	$effect(() => () => clearTimeout(closing));
</script>

<SelectPrimitive.Root bind:open={() => open, setOpen} bind:value={() => value as never, setValue as never} {...restProps} />
