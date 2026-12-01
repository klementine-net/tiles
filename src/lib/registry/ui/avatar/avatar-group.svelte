<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	/*
	 * Overlap: each avatar after the first moves left by a quarter of its size.
	 * Cut-out: each avatar before the last is masked by a circle 2px larger than its right-hand
	 * neighbour, so a gap of whatever lies behind separates them, on any surface, in either
	 * theme, without knowing the surface's colour. The mask box is grown 8px on every side
	 * (no-clip) so a status ring outside the avatar survives it. In front of a ringed avatar the
	 * cut grows to 6px, so the ring keeps its own 2px gap instead of lying on the face behind.
	 */
	const OVERLAP = '[&>*:not(:first-child)]:-ml-[calc(var(--avatar-size)/4)]';
	const CUT =
		'[&>*:not(:last-child)]:[mask:radial-gradient(circle_at_calc(var(--avatar-size)*1.25+8px)_50%,transparent_calc(var(--avatar-size)/2+var(--avatar-cut)),#000_calc(var(--avatar-size)/2+var(--avatar-cut)+0.5px))_-8px_-8px/calc(100%+16px)_calc(100%+16px)_no-repeat_border-box_no-clip]';

	/**
	 * AvatarGroup: several people as one overlapping row, later ones in front, each cut out of
	 * the one behind by a 2px gap. Put Avatars of one size in it, and an AvatarGroupCount last
	 * for the rest („+3“). Not interactive itself; name it with an aria-label („Geteilt mit“).
	 *
	 * @example
	 * <AvatarGroup aria-label="Geteilt mit Lena, Mama, Jonas und 3 weiteren">
	 * 	{#each shown as name (name)}<Avatar size="sm" variant={avatarTint(name)}>…</Avatar>{/each}
	 * 	<AvatarGroupCount size="sm">+3</AvatarGroupCount>
	 * </AvatarGroup>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: HTMLAttributes<HTMLDivElement> & { ref?: HTMLDivElement | null } = $props();
</script>

<div
	bind:this={ref}
	data-slot="avatar-group"
	role="group"
	class={cn(
		'inline-flex items-center [--avatar-cut:2px] [&>*:has(+[data-ring=true])]:[--avatar-cut:6px]',
		OVERLAP,
		CUT,
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
