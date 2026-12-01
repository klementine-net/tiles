<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';

	/**
	 * DropdownMenuTrigger: opens the menu (press, Enter, Space, ↓); the menu grows out of it.
	 * Unstyled: render your own control through `child`, e.g. a quiet icon Button with an
	 * `aria-label`, or the AvatarButton.
	 *
	 * @example
	 * <DropdownMenuTrigger>
	 *   {#snippet child({ props })}<Button size="icon" variant="quiet" aria-label="Mehr" {...props}><DotsThree /></Button>{/snippet}
	 * </DropdownMenuTrigger>
	 */
	let { ref = $bindable(null), ...restProps }: DropdownMenuPrimitive.TriggerProps = $props();
</script>

<DropdownMenuPrimitive.Trigger bind:ref data-slot="dropdown-menu-trigger" {...restProps} />
