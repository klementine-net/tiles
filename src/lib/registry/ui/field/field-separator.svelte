<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { Separator } from '#lib/registry/ui/separator/index.js';

	/**
	 * FieldSeparator: a pause between two groups of a form: the Separator (one owner of the look),
	 * a 1px rule in the cream edge, or with children a short word centred on it („oder“).
	 * Decorative: it carries no semantics.
	 *
	 * @example
	 * <FieldSeparator />
	 * <FieldSeparator>oder</FieldSeparator>
	 */
	let { ref = $bindable(null), ...restProps }: ComponentProps<typeof Separator> = $props();
</script>

<Separator bind:ref data-slot="field-separator" {...restProps} />
