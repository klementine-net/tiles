<script lang="ts">
	import { untrack } from 'svelte';
	import { ToggleGroup as ToggleGroupPrimitive } from 'bits-ui';
	import type { ToggleSize, ToggleVariant } from '#lib/registry/ui/toggle/index.js';
	import { cn } from '#lib/utils.js';
	import { restoreOnReset } from '#lib/registry/ui/form-reset/index.js';
	import { setToggleGroup } from './context.js';

	/**
	 * ToggleGroup: the owner of „pick one or several of a few“ (bits-ui ToggleGroup). Short
	 * options as chips that wrap; the picked ones are the flat ink pill, the rest rest in the
	 * recess. `type="single"` (one or none; radios to assistive tech) or `type="multiple"`
	 * (several; pressed buttons). Arrow keys move between options, focus loops. `single` follows the
	 * radio pattern: the group is a `radiogroup`, Tab enters on the picked option (while none is
	 * picked: on the one last focused, else the first), and every arrow key (and Home / End) moves and picks; Space or Enter on
	 * the picked one still clears it.
	 *
	 * Which control for a choice: Tabs `mode="radio"` for 2–4 short, equal options in one
	 * segmented control (exactly one); ToggleGroup for a few short options, one or several,
	 * wrapping; RadioGroup when an option needs a sentence; Select for many.
	 *
	 * `variant` (`sunk` default, `quiet`) and `size` (`default`, `icon`) reach every item. Name the
	 * group with `aria-labelledby` (a FieldLegend) or `aria-label`.
	 *
	 * In a form: with a `name` it submits what is picked, one hidden input per value under that
	 * name (`multiple` sends one entry each; nothing picked sends nothing), none while `disabled`.
	 * `required` blocks the submit while nothing is picked: the browser's message points at the
	 * group and focus goes to its first option. `form.reset()` or a reset button puts the pick back
	 * to the one it mounted with (the bound `value` follows; `onValueChange` is not called).
	 *
	 * @example
	 * <ToggleGroup type="multiple" bind:value={zeiten} aria-labelledby="erinnerung-legend">
	 *   <ToggleGroupItem value="morgens">Morgens</ToggleGroupItem>
	 *   <ToggleGroupItem value="abends">Abends</ToggleGroupItem>
	 * </ToggleGroup>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		variant = 'sunk',
		size = 'default',
		name,
		required = false,
		children,
		...restProps
	}: ToggleGroupPrimitive.RootProps & {
		variant?: ToggleVariant;
		size?: ToggleSize;
		/** With a name it takes part in a form: one hidden input per picked value, under this name. */
		name?: string;
		/** Blocks a form's submit while nothing is picked (native constraint validation). */
		required?: boolean;
	} = $props();

	// What is picked, as the list a form submits: a single group's '' is nothing.
	const picked = $derived(
		(Array.isArray(value) ? value : value ? [value] : []).filter((v): v is string => typeof v === 'string')
	);

	// form.reset(): back to the pick it mounted with (the hidden inputs follow the value).
	let mounted: { v: typeof value } | undefined;
	$effect(() => {
		const el = ref;
		if (!el) return;
		const start = (mounted ??= untrack(() => ({ v: Array.isArray(value) ? [...value] : value })));
		return restoreOnReset(el, () => {
			value = Array.isArray(start.v) ? [...start.v] : start.v;
		});
	});

	// The required proxy is the invalid control the browser reports; focus goes on to an option.
	function toFirstOption() {
		ref?.querySelector<HTMLElement>('[data-toggle-group-item]:not([disabled])')?.focus();
	}

	// ── single: the radio pattern (WAI-ARIA radio group) ─────────────────────────────────────────
	// The items are radios, so Tab enters on the picked one and the arrow keys move and pick.
	// bits-ui starts its roving tab stop on the first item and only moves focus on arrows.
	const single = $derived(restProps.type === 'single');
	const roving = $derived(restProps.rovingFocus !== false);
	// Raw: the list is replaced wholesale on register / unregister, and an item is removed by
	// identity (a deep proxy would compare the proxy against the raw object and warn).
	let items = $state.raw<{ value: string; disabled: boolean }[]>([]);
	// With nothing picked (none yet, or the pick cleared with Space) the stop stays where focus was.
	let lastFocused = $state<string | undefined>();
	const tabStop = $derived.by(() => {
		if (!single || !roving) return undefined;
		const enabled = items.filter((i) => !i.disabled);
		return (
			enabled.find((i) => picked.includes(i.value))?.value ??
			enabled.find((i) => i.value === lastFocused)?.value
		);
	});
	function handleFocusin(e: FocusEvent, theirs?: (e: FocusEvent) => void) {
		theirs?.(e);
		const item = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-toggle-group-item]');
		if (item?.dataset.value !== undefined) lastFocused = item.dataset.value;
	}
	const NEXT = new Set(['ArrowDown', 'ArrowRight']);
	const PICK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
	function handleKeydown(e: KeyboardEvent, theirs?: (e: KeyboardEvent) => void) {
		theirs?.(e);
		if (!single || !roving || restProps.disabled || !PICK.has(e.key) || !ref) return;
		const from = e.target as HTMLElement | null;
		const options = [...ref.querySelectorAll<HTMLElement>('[data-toggle-group-item]:not([data-disabled])')];
		if (!from || !options.includes(from)) return;
		// bits-ui moves along its orientation only; a radio group takes all four arrows.
		const across = (restProps.orientation ?? 'horizontal') === 'horizontal' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
		if (!e.defaultPrevented && across.includes(e.key)) {
			e.preventDefault();
			const i = options.indexOf(from) + (NEXT.has(e.key) ? 1 : -1);
			const loop = restProps.loop !== false;
			const to = options[i < 0 ? (loop ? options.length - 1 : 0) : i >= options.length ? (loop ? 0 : options.length - 1) : i];
			to?.focus();
		}
		const active = document.activeElement;
		if (!(active instanceof HTMLElement) || active === from || !options.includes(active)) return;
		const next = active.dataset.value;
		if (next === undefined || next === value) return;
		value = next;
		// Single only (returned above otherwise): its callback takes the one value.
		(restProps.onValueChange as ((v: string) => void) | undefined)?.(next);
	}

	setToggleGroup({
		get variant() {
			return variant;
		},
		get size() {
			return size;
		},
		get tabStop() {
			return tabStop;
		},
		register(item) {
			items = [...items, item];
			return () => (items = items.filter((i) => i !== item));
		}
	});
</script>

<ToggleGroupPrimitive.Root
	bind:ref
	bind:value={value as never}
	data-slot="toggle-group"
	data-variant={variant}
	data-size={size}
	class={cn('flex flex-wrap items-center gap-2', className)}
	{...restProps}
>
	{#snippet child({ props })}
		<!-- single: a radiogroup (bits-ui says group), so the radios inside have their container. -->
		<div
			{...props}
			role={single ? 'radiogroup' : (props.role as string | undefined)}
			onkeydown={(e) => handleKeydown(e, props.onkeydown as ((e: KeyboardEvent) => void) | undefined)}
			onfocusin={(e) => handleFocusin(e, props.onfocusin as ((e: FocusEvent) => void) | undefined)}
		>
			{@render content()}
		</div>
	{/snippet}
</ToggleGroupPrimitive.Root>

{#snippet content()}
	{@render children?.()}
	{#if picked.length}
		{#if name}
			{#each picked as v (v)}
				<input type="hidden" {name} value={v} disabled={restProps.disabled || undefined} />
			{/each}
		{/if}
	{:else if required && !restProps.disabled}
		<!--
			Nothing picked: one empty, required, visually hidden input stands in for the group (a hidden
			input cannot be required). Absolute without insets, it sits at the group's start, where the
			browser's message points.
		-->
		<input
			{name}
			value=""
			required
			aria-hidden="true"
			tabindex={-1}
			class="sr-only"
			onfocus={toFirstOption}
		/>
	{/if}
{/snippet}
