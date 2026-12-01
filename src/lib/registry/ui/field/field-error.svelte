<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { InputMessage } from '#lib/registry/ui/input/index.js';

	/**
	 * FieldError: what to fix, in full ink with a warning glyph, never red: the Input's error
	 * line (InputMessage `error`), arriving with a 4px rise and a fade. Render it in the
	 * FieldDescription's place and name it in the control's `aria-describedby`; put `aria-invalid`
	 * on the control. It is read with the control (its description), so it is not a live region by
	 * default: an inline error that were also `role="alert"` would be spoken twice, once when it
	 * appears and again when the user returns to the field. Pass `role="alert"` for a message that
	 * no control describes, e.g. the summary a submit shows at the top of the form.
	 *
	 * @example
	 * <FieldError id="email-msg">Bitte gib eine gültige E-Mail-Adresse ein.</FieldError>
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: Omit<ComponentProps<typeof InputMessage>, 'variant'> = $props();
</script>

<InputMessage bind:ref data-slot="field-error" variant="error" {...restProps} />
