<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/**
	 * A field is a place to put something, and it is flat: the recess fill (cream-recess) and a
	 * fine line inside it, no shadow. Depth is for a control's one moving piece (a thumb in its
	 * track) and for what floats; a field is neither. A Button may sit inside it (InputGroup
	 * variant="field").
	 *
	 * Focus: the accent, as a 1px edge inside the field plus a 3px halo around it (outline, so the
	 * quiet-focus rule can hide the halo when a script moved the focus).
	 *
	 * Invalid draws a 1.5px ring in full ink (ink 2 in dark): clear, never red. Red is kept for
	 * the recording light. Two sources, MECE by who owns the state:
	 * - the consumer passes `aria-invalid`: `"true"` rings, `"false"` never rings;
	 * - no `aria-invalid`: the browser's own validation (`required`, `type`, `pattern`) rings it via
	 *   `:user-invalid`, i.e. only once the field was left wrong or a submit was tried.
	 * Autofilled (`:autofill`): the browser's blue is replaced by the field's own ground and ink, with a
	 * quiet 1px sky ring inside as the second cue; an invalid ring wins over it.
	 *
	 * Sizes (the SelectTrigger's and NativeSelect's, so a row of them lines up):
	 *   default 44px, radius md 14, body type: a form field, the default Button's height, so a
	 *           field and a Button beside it are one row (48px until 2026-12-09);
	 *   sm      36px, radius sm 10, 12px in: a compact form (a popover, a settings row), beside a
	 *           Button `sm` (40px until 2026-12-09). It keeps body type (16px) at the touch density, where a phone
	 *           keyboard may open (iOS Safari zooms into a smaller field on focus), and steps
	 *           down to tab type only at the fine density, as NativeSelect `sm`.
	 * Callers that only borrow the surface (SelectTrigger, NativeSelect, Textarea) call it bare and
	 * set their own geometry.
	 */
	export const inputVariants = tv({
		base: [
			'w-full min-w-0 bg-cream-recess text-cream-ink shadow-[inset_0_0_0_1px_var(--line)]',
			'placeholder:text-cream-ink-3 caret-sky-ink',
			/* Focus: the accent edge inside, the halo around. */
			'focus-visible:outline-3 focus-visible:outline-offset-0 focus-visible:outline-focus-halo',
			'focus-visible:shadow-[inset_0_0_0_1px_var(--focus-ring)]',
			/* Invalid: the ring in full ink; in dark ink 2, which is clear on the dark field without shouting. */
			'aria-invalid:shadow-[inset_0_0_0_1.5px_light-dark(var(--cream-ink),var(--cream-ink2))]',
			/* Native validation, after interaction; an explicit aria-invalid="false" keeps it off. */
			'user-invalid:not-aria-[invalid=false]:shadow-[inset_0_0_0_1.5px_light-dark(var(--cream-ink),var(--cream-ink2))]',
			/*
			 * Autofill: the UA's background is !important, so the field's ground is painted over it as a
			 * 100vmax inset shadow, under a 1px sky ring (the second cue). With an
			 * invalid ring the pair below keeps the ring and the ground (higher specificity, no order bet).
			 */
			'autofill:shadow-[inset_0_0_0_1px_var(--sky-ink2),inset_0_0_0_100vmax_var(--cream-recess)]',
			'autofill:[-webkit-text-fill-color:var(--cream-ink)]',
			'aria-invalid:autofill:shadow-[inset_0_0_0_1.5px_light-dark(var(--cream-ink),var(--cream-ink2)),inset_0_0_0_100vmax_var(--cream-recess)]',
			'user-invalid:not-aria-[invalid=false]:autofill:shadow-[inset_0_0_0_1.5px_light-dark(var(--cream-ink),var(--cream-ink2)),inset_0_0_0_100vmax_var(--cream-recess)]',
			'transition-[box-shadow,outline-color,opacity] duration-(--dur-quick) ease-settle',
			'disabled:cursor-not-allowed disabled:opacity-45'
		],
		variants: {
			size: {
				default: 'h-11 rounded-md px-4 text-body',
				sm: 'h-9 rounded-sm px-3 text-body fine:text-tab'
			}
		},
		defaultVariants: { size: 'default' }
	});

	export type InputSize = VariantProps<typeof inputVariants>['size'];
</script>

<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';
	import { userInvalid } from './user-invalid.js';

	/**
	 * Input: a single-line field for forms (sheets, settings), 44px tall, the default Button's
	 * height; `size="sm"` is 36px, beside a Button `sm` (a one-field form in a popover). Flat on
	 * whatever it sits on (a fill and a fine line); `aria-invalid="true"` rings it in ink.
	 *
	 * Validation: without an `aria-invalid` of yours, the browser's own (`required`, `type="email"`,
	 * `pattern`) rings the field once it was left wrong or a submit was tried, and sets
	 * `aria-invalid` at the same moment (`userInvalid`). Pass `aria-invalid` to own the state instead.
	 *
	 * Identifiers (`type` email, url or password, or an `autocomplete` with `username`) default to
	 * `spellcheck={false}`, `autocapitalize="off"` and `autocorrect="off"`, so a phone keyboard never
	 * „corrects“ an address; pass any of the three to override.
	 *
	 * It has no label or message of its own: pair it with a `<label for>` and an `InputMessage`
	 * referenced by `aria-describedby`. For the bar where every entry starts, use `InputGroup`
	 * (it draws its own surface and has its own `size`; so does PasswordInput, which is 44px only).
	 *
	 * @example
	 * <label for="titel" class="text-label">Titel</label>
	 * <Input id="titel" bind:value placeholder="Zahnarzt anrufen" aria-describedby="titel-msg" />
	 * <InputMessage id="titel-msg">Kurz und klar reicht.</InputMessage>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		type = 'text',
		size = 'default',
		...restProps
	}: Omit<HTMLInputAttributes, 'type' | 'files' | 'size'> & {
		ref?: HTMLInputElement | null;
		/** `default` (44px) or `sm` (36px, a compact form). The HTML `size` attribute is not passed. */
		size?: InputSize;
		/** Single-line text types only; checkbox, radio and file have their own components. */
		type?: 'text' | 'email' | 'search' | 'tel' | 'url' | 'password' | 'number' | 'date' | 'time';
	} = $props();

	// An identifier (an address, a password, a user name): no spelling help, no capitals, no autocorrect.
	const identifier = $derived(
		type === 'email' ||
			type === 'url' ||
			type === 'password' ||
			/\busername\b/.test(String(restProps.autocomplete ?? ''))
	);
</script>

<input
	bind:this={ref}
	bind:value
	data-slot="input"
	data-size={size}
	{type}
	spellcheck={identifier ? false : undefined}
	autocapitalize={identifier ? 'off' : undefined}
	autocorrect={identifier ? 'off' : undefined}
	class={cn(inputVariants({ size }), className)}
	{@attach restProps['aria-invalid'] === undefined ? userInvalid : undefined}
	{...restProps}
/>
