<script lang="ts">
	import { Avatar as AvatarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { getAvatar } from './context.svelte.js';

	/**
	 * AvatarImage: the person's photo. bits-ui loads it off-screen first; it is shown only once
	 * it has loaded, then fades in over the tinted block (calm 320ms, settle) in the same box,
	 * so nothing shifts. If the initials were already showing, it waits for them to fade out
	 * (quick 140ms) first. A failed or missing `src` leaves the initials.
	 *
	 * Clipped round on the image itself, not by the parent, so the edge stays crisp with no
	 * tinted halo. Give it `alt=""` when the name is written next to it, the name otherwise.
	 *
	 * @example
	 * <AvatarImage src={photo} alt="Lena" />
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: AvatarPrimitive.ImageProps = $props();

	const avatar = getAvatar('AvatarImage');
	avatar.hasImage = true;
	$effect(() => () => {
		avatar.hasImage = false;
	});
</script>

<AvatarPrimitive.Image
	bind:ref
	data-slot="avatar-image"
	draggable="false"
	data-after-initials={avatar.initialsShown || undefined}
	class={cn(
		'absolute inset-0 z-1 size-full rounded-full object-cover',
		'transition-opacity duration-(--dur-calm) ease-settle starting:opacity-0',
		'data-after-initials:delay-(--dur-quick)',
		className
	)}
	{...restProps}
/>
