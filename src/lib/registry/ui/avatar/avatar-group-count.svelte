<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';
	import { avatarSizeVariants, type AvatarSize } from './variants.js';

	/**
	 * AvatarGroupCount: the people a group does not show, as a tabular „+3“ on the cream
	 * block in ink 2: quieter than any person. Same sizes as Avatar; put it last.
	 *
	 * @example
	 * <AvatarGroupCount size="sm">+3</AvatarGroupCount>
	 */
	let {
		ref = $bindable(null),
		class: className,
		size = 'default',
		children,
		...restProps
	}: HTMLAttributes<HTMLSpanElement> & { ref?: HTMLSpanElement | null; size?: AvatarSize } = $props();
</script>

<span
	bind:this={ref}
	data-slot="avatar-group-count"
	data-size={size}
	class={cn(
		avatarSizeVariants({ size }),
		'relative inline-grid shrink-0 place-items-center rounded-full bg-cream-strong leading-none tracking-normal text-cream-ink-2 tabular-nums',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</span>
