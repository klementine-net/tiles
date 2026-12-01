<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';

	/**
	 * DropdownMenuRadioGroup: pick one of a few DropdownMenuRadioItems („Sortieren nach“),
	 * `bind:value`. Name it with a DropdownMenuGroupHeading inside.
	 *
	 * @example
	 * <DropdownMenuRadioGroup bind:value={sort}>
	 *   <DropdownMenuGroupHeading>Sortieren nach</DropdownMenuGroupHeading>
	 *   <DropdownMenuRadioItem value="zeit">Uhrzeit</DropdownMenuRadioItem>
	 * </DropdownMenuRadioGroup>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(''),
		...restProps
	}: DropdownMenuPrimitive.RadioGroupProps = $props();
</script>

<DropdownMenuPrimitive.RadioGroup bind:ref bind:value data-slot="dropdown-menu-radio-group" {...restProps} />
