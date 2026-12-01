<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/**
	 * ToastVerb: the bold first word of a ToastMessage, what just happened („Erledigt“, „Notiert“).
	 *
	 * @example
	 * <ToastMessage><ToastVerb>Erledigt</ToastVerb> · Zahnarzt anrufen</ToastMessage>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: HTMLAttributes<HTMLElement> & { ref?: HTMLElement | null } = $props();
</script>

<b bind:this={ref} data-slot="toast-verb" class={cn('font-semibold', className)} {...restProps}>
	{@render children?.()}
</b>
