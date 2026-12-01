<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';

	/**
	 * DropdownMenuCheckboxGroup: several DropdownMenuCheckboxItems that share one `bind:value`
	 * (the values of the checked ones). Name it with a DropdownMenuGroupHeading inside.
	 */
	let {
		ref = $bindable(null),
		value = $bindable([]),
		...restProps
	}: DropdownMenuPrimitive.CheckboxGroupProps = $props();
</script>

<DropdownMenuPrimitive.CheckboxGroup
	bind:ref
	bind:value
	data-slot="dropdown-menu-checkbox-group"
	{...restProps}
/>
